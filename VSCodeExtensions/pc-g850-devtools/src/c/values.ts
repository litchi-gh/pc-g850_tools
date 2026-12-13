// The values of C variables in the machine's memory, as the debugger shows them: int, char, long, pointers,
// arrays and structs from the types the map's CDB records give; and the C expressions of watches and hovers
// (name, a[i], s.x, p->x, *p, &x). docs/design/09_DEBUGGER.md.
import { CDebugInfo, CFunction, CType, CVariable, typeName } from "./debugInfo";
import { L } from "../l10n";

export type Read = (address: number, length: number) => Promise<Uint8Array>;

/** A value in memory, or one that cannot be read (in a register, or with no frame). */
export type CValue =
  | { readonly kind: "memory"; readonly address: number; readonly type?: CType }
  | { readonly kind: "number"; readonly value: number; readonly type?: CType }
  | { readonly kind: "none"; readonly why: string; readonly type?: CType };

/** A frame of the call stack that is a C function: where its variables are counted from (undefined: not known), and its locals seen where it is (CDebugInfo.localsAt). */
export interface CFrame { readonly func: CFunction; readonly base?: number; readonly locals: readonly CVariable[] }

const hex = (n: number, width = 4): string => "0x" + (n >>> 0).toString(16).toUpperCase().padStart(width, "0");

export function noValueText(why: string): string {
  return why === "register" ? L("見られない（レジスタに置かれている）", "not available (kept in a register)")
    : why === "frame" ? L("見られない（関数のフレームが分からない）", "not available (the function's frame is not known)")
      : why === "type" ? L("見られない（型が分からない。-debug でビルドしてください）", "not available (no type: build with -debug)")
        : why === "spill" ? L("見られない（sdcc が記録した位置と、実際の位置がずれていることがある）", "not available (where sdcc wrote it is may not be where it is)")
        : L("見られない", "not available");
}

/** A variable of a function (with its frame) or of the program. */
export function valueOf(variable: CVariable, frame?: CFrame): CValue {
  const p = variable.place;
  if (p.kind === "memory") return { kind: "memory", address: p.address, type: variable.type };
  if (p.kind === "frame") return frame?.base === undefined ? { kind: "none", why: "frame", type: variable.type } : { kind: "memory", address: (frame.base + p.offset) & 0xffff, type: variable.type };
  if (p.kind === "register") return { kind: "none", why: "register", type: variable.type };
  return { kind: "none", why: p.why, type: variable.type };
}

function littleEndian(bytes: Uint8Array): number {
  let n = 0;
  for (let i = bytes.length - 1; i >= 0; i--) n = n * 256 + bytes[i];
  return n;
}

function signed(n: number, size: number, unsigned: boolean): number {
  const bits = size * 8;
  return !unsigned && n >= 2 ** (bits - 1) ? n - 2 ** bits : n;
}

function charText(code: number): string {
  if (code >= 0x20 && code < 0x7f) return code === 0x27 ? "'\\''" : code === 0x5c ? "'\\\\'" : `'${String.fromCharCode(code)}'`;
  return { 0: "'\\0'", 10: "'\\n'", 13: "'\\r'", 9: "'\\t'" }[code] ?? `'\\x${code.toString(16).padStart(2, "0")}'`;
}

/** Text in a char array or behind a char pointer, up to its NUL (at most `limit` characters). */
function stringText(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) {
    if (b === 0) return `"${s}"`;
    s += b >= 0x20 && b < 0x7f && b !== 0x22 && b !== 0x5c ? String.fromCharCode(b) : b === 10 ? "\\n" : `\\x${b.toString(16).padStart(2, "0")}`;
  }
  return `"${s}…"`;
}

const isChar = (t: CType | undefined): boolean => t?.kind === "int" && t.size === 1;

/** Whether bytes look like text: printable characters up to a NUL (or the end), at least one. */
function isText(bytes: Uint8Array): boolean {
  const end = bytes.indexOf(0);
  const text = end < 0 ? bytes : bytes.subarray(0, end);
  return text.length > 0 && text.every(b => b >= 0x20 && b < 0x7f);
}

/** A number held in a scalar's bytes. */
export function scalarNumber(type: CType, bytes: Uint8Array): number | undefined {
  if (type.kind === "int") return signed(littleEndian(bytes), type.size, type.unsigned);
  if (type.kind === "pointer") return littleEndian(bytes.subarray(0, 2));
  return undefined;
}

/** The value shown for a scalar's bytes. */
export function scalarText(type: CType, bytes: Uint8Array): string {
  if (type.kind === "int") {
    const n = scalarNumber(type, bytes)!;
    return type.size === 1 ? `${n} ${charText(n & 0xff)}` : String(n);
  }
  if (type.kind === "pointer") return hex(littleEndian(bytes.subarray(0, 2)));
  return [...bytes].map(b => b.toString(16).toUpperCase().padStart(2, "0")).join(" ");
}

/** What is under a value: elements, members, or what a pointer points to (empty for scalars). */
export interface Child { readonly name: string; readonly value: CValue }

export class CValues {
  constructor(private readonly info: CDebugInfo, private readonly read: Read) {}

  sizeOf(type: CType | undefined): number { return this.info.sizeOf(type); }

  /** Whether it has something under it to open. */
  hasChildren(value: CValue): boolean {
    const t = value.type;
    if (value.kind !== "memory" || !t) return value.kind === "number" && t?.kind === "pointer" && this.pointsToSomething(t);
    return t.kind === "array" || t.kind === "struct" || (t.kind === "pointer" && this.pointsToSomething(t));
  }

  private pointsToSomething(t: CType): boolean {
    return t.kind === "pointer" && !["void", "function", "unknown"].includes(t.to.kind) && this.sizeOf(t.to) > 0;
  }

  async children(value: CValue): Promise<Child[]> {
    const t = value.type;
    if (!t) return [];
    if (t.kind === "pointer") {
      const at = value.kind === "number" ? value.value : value.kind === "memory" ? littleEndian(await this.read(value.address, 2)) : undefined;
      return at === undefined ? [] : [{ name: "*", value: { kind: "memory", address: at & 0xffff, type: t.to } }];
    }
    if (value.kind !== "memory") return [];
    if (t.kind === "array") {
      const size = this.sizeOf(t.of);
      return Array.from({ length: Math.min(t.length, 256) }, (_, i) => ({ name: `[${i}]`, value: { kind: "memory" as const, address: (value.address + i * size) & 0xffff, type: t.of } }));
    }
    if (t.kind === "struct") return (this.info.structs.get(t.name) ?? []).map(m => ({ name: m.name, value: { kind: "memory" as const, address: (value.address + m.offset) & 0xffff, type: m.type } }));
    return [];
  }

  /** The value as one line of text. */
  async text(value: CValue, depth = 0): Promise<string> {
    if (value.kind === "none") return noValueText(value.why);
    const t = value.type;
    if (value.kind === "number") return t ? scalarText(t, Uint8Array.from([value.value & 0xff, (value.value >> 8) & 0xff, (value.value >> 16) & 0xff, (value.value >>> 24) & 0xff]).subarray(0, Math.max(1, this.sizeOf(t)))) : String(value.value);
    if (!t) {
      // No type (no -debug): the first bytes.
      const bytes = await this.read(value.address, 4);
      return `${hex(value.address)}: ${[...bytes].map(b => b.toString(16).toUpperCase().padStart(2, "0")).join(" ")}`;
    }
    if (t.kind === "array") {
      if (isChar(t.of)) {
        const bytes = await this.read(value.address, Math.min(t.length, 64));
        if (isText(bytes)) return stringText(bytes);
      }
      if (depth > 0) return `${typeName(t)}`;
      const items = await this.children(value);
      const shown = await Promise.all(items.slice(0, 10).map(c => this.text(c.value, depth + 1)));
      return `[${shown.join(", ")}${items.length > 10 ? ", …" : ""}]`;
    }
    if (t.kind === "struct") {
      if (depth > 0) return `{…}`;
      const members = await this.children(value);
      const shown = await Promise.all(members.slice(0, 8).map(async m => `${m.name}: ${await this.text(m.value, depth + 1)}`));
      return `{${shown.join(", ")}${members.length > 8 ? ", …" : ""}}`;
    }
    const size = this.sizeOf(t);
    const bytes = await this.read(value.address, Math.max(1, size));
    if (t.kind === "pointer" && isChar(t.to)) {
      const at = littleEndian(bytes.subarray(0, 2));
      if (at === 0) return "NULL";
      const text = await this.read(at, 32);
      return isText(text) ? `${hex(at)} ${stringText(text)}` : hex(at);
    }
    return scalarText(t, bytes);
  }

  /** Writes a number (or 'c') into a scalar; the bytes written. */
  async encode(value: CValue, typed: string): Promise<{ address: number; bytes: Uint8Array }> {
    const t = value.type;
    if (value.kind !== "memory" || !t || !(t.kind === "int" || t.kind === "pointer")) throw new Error(L("この変数は書き換えられません（数と文字とポインタだけ）。", "This variable cannot be changed (only numbers, characters and pointers)."));
    const s = typed.trim();
    const ch = /^'(.)'$/.exec(s);
    const n = ch ? ch[1].charCodeAt(0) : /^-?0x[0-9a-f]+$/i.test(s) ? parseInt(s, 16) : /^-?\d+$/.test(s) ? Number(s) : NaN;
    if (!Number.isFinite(n)) throw new Error(L(`数ではありません: ${typed}`, `Not a number: ${typed}`));
    const size = this.sizeOf(t);
    const bytes = new Uint8Array(size);
    let v = BigInt.asUintN(size * 8, BigInt(Math.trunc(n)));
    for (let i = 0; i < size; i++) { bytes[i] = Number(v & 0xffn); v >>= 8n; }
    return { address: value.address, bytes };
  }

  /**
   * A C expression: a name (a variable of the frame's function, else of the program), then [index], .member,
   * ->member; * and & in front. Undefined when it is not one (it may be the assembler's: a register, [address]).
   */
  async evaluate(expression: string, frame?: CFrame): Promise<CValue | undefined> {
    const tokens = expression.trim().match(/->|[A-Za-z_]\w*|0x[0-9A-Fa-f]+|\d+|[[\].*&()]|\S/g) ?? [];
    let i = 0;
    const peek = (): string | undefined => tokens[i];
    const take = (): string | undefined => tokens[i++];
    const fail = (): never => { throw new NotC(); };
    const unary = async (): Promise<CValue> => {
      const t = peek();
      if (t === "*") { take(); return this.deref(await unary()); }
      if (t === "&") {
        take();
        const v = await unary();
        if (v.kind !== "memory") throw new Error(L("番地のない値です。", "It has no address."));
        return { kind: "number", value: v.address, type: v.type ? { kind: "pointer", to: v.type } : undefined };
      }
      return postfix();
    };
    const postfix = async (): Promise<CValue> => {
      let v = await primary();
      for (;;) {
        const t = peek();
        if (t === "[") {
          take();
          const index = Number(take() ?? fail());
          if (!Number.isInteger(index) || take() !== "]") fail();
          v = await this.index(v, index);
        } else if (t === "." || t === "->") {
          take();
          if (t === "->") v = await this.deref(v);
          const name = take() ?? fail();
          v = this.member(v, name);
        } else return v;
      }
    };
    const primary = async (): Promise<CValue> => {
      const t = take() ?? fail();
      if (t === "(") { const v = await unary(); if (take() !== ")") fail(); return v; }
      if (!/^[A-Za-z_]\w*$/.test(t)) fail();
      const local = frame?.locals.find(v => v.name === t);
      if (local) return valueOf(local, frame);
      const global = this.info.global(t);
      if (global) return valueOf(global);
      fail();
      return undefined as never;
    };
    try {
      const v = await unary();
      if (i < tokens.length) return undefined;
      return v;
    } catch (e) {
      if (e instanceof NotC) return undefined;
      throw e;
    }
  }

  private async deref(v: CValue): Promise<CValue> {
    const t = v.type;
    if (t?.kind === "array") return v.kind === "memory" ? { kind: "memory", address: v.address, type: t.of } : { kind: "none", why: v.kind === "none" ? v.why : "type", type: t.of };
    if (t?.kind !== "pointer") throw new Error(L("ポインタではありません。", "Not a pointer."));
    const at = v.kind === "number" ? v.value : v.kind === "memory" ? littleEndian(await this.read(v.address, 2)) : undefined;
    if (at === undefined) return { kind: "none", why: (v as { why: string }).why, type: t.to };
    return { kind: "memory", address: at & 0xffff, type: t.to };
  }

  private async index(v: CValue, n: number): Promise<CValue> {
    const t = v.type;
    if (t?.kind === "array") {
      if (v.kind !== "memory") return { kind: "none", why: v.kind === "none" ? v.why : "type", type: t.of };
      return { kind: "memory", address: (v.address + n * this.sizeOf(t.of)) & 0xffff, type: t.of };
    }
    if (t?.kind === "pointer") {
      const base = await this.deref(v);
      return base.kind === "memory" ? { kind: "memory", address: (base.address + n * this.sizeOf(t.to)) & 0xffff, type: t.to } : base;
    }
    throw new Error(L("配列でもポインタでもありません。", "Neither an array nor a pointer."));
  }

  private member(v: CValue, name: string): CValue {
    const t = v.type;
    if (t?.kind !== "struct") throw new Error(L("構造体ではありません。", "Not a struct."));
    const m = (this.info.structs.get(t.name) ?? []).find(x => x.name === name);
    if (!m) throw new Error(L(`struct ${t.name} に ${name} はありません。`, `struct ${t.name} has no ${name}.`));
    if (v.kind !== "memory") return { kind: "none", why: v.kind === "none" ? v.why : "type", type: m.type };
    return { kind: "memory", address: (v.address + m.offset) & 0xffff, type: m.type };
  }
}

class NotC extends Error {}

/**
 * The frames of the call stack that are C functions, with the base their variables are counted from.
 * `addresses` is where the CPU is, then each call site going outwards. A frame's base holds the base of the
 * frame of the C function that called it, and the return address is above it: sdcc keeps the base in IX
 * (PUSH IX / LD IX,0 / ADD IX,SP), sccz80 -debug in __debug_framepointer (CALL l_debug_push_frame). Before
 * a function has made its frame (stopped on its first line), the base is SP - 2.
 * `entries`: for each of `addresses`, the SP of the call that went into its function (where the return address
 * is; g850dbg's callstack), when known.
 */
export async function cFrames(info: CDebugInfo, addresses: readonly number[], registers: { readonly SP: number; readonly IX: number }, read: Read, entries: readonly (number | undefined)[] = []): Promise<Array<CFrame | undefined>> {
  const word = async (at: number): Promise<number> => littleEndian(await read(at & 0xffff, 2));
  const out: Array<CFrame | undefined> = [];
  let next: number | undefined, started = false;
  for (const [i, address] of addresses.entries()) {
    const f = info.functionAt(address);
    if (!f) { out.push(undefined); continue; }
    // A function with no frame of its own (sdcc, when it needs none): its arguments are above the return
    // address, at the SP its call left (the SP now may be lower, by what the function has pushed: the arguments
    // of a call it makes); with no call known, the SP where the CPU is in it.
    if (f.frame === "none") {
      const entry = entries[i];
      out.push({ func: f, base: entry !== undefined ? (entry - 2) & 0xffff : i === 0 ? (registers.SP - 2) & 0xffff : undefined, locals: info.localsAt(f, address) });
      continue;
    }
    let base: number | undefined;
    if (!started) {
      started = true;
      const now = f.frame === "ix" ? registers.IX : info.framePointer !== undefined ? await word(info.framePointer) : undefined;
      if (i === 0 && address < f.start + f.prologue) {
        base = f.frame === "ix" && address > f.start ? registers.SP : (registers.SP - 2) & 0xffff;
        next = now;
      } else {
        base = now;
        next = base === undefined ? undefined : await word(base);
      }
    } else {
      base = next;
      next = base === undefined ? undefined : await word(base);
    }
    out.push({ func: f, base, locals: info.localsAt(f, address) });
  }
  return out;
}
