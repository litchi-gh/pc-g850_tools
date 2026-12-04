// What z88dk's map (zcc -m) tells of a C program: where its functions and variables are and, built with -debug,
// which address each line of C starts at (the __C_LINE_ symbols) and the types of the variables (SDCC's CDB
// records, written as __CDBINFO__ symbols). docs/design/09_DEBUGGER.md, docs/tools/31_C_DEBUG.md.
import * as fs from "node:fs";
import * as path from "node:path";

/** A line of the map: "NAME = $ADDR ; kind, scope, def, module, section, where". */
export interface MapSymbol {
  readonly name: string;
  readonly address: number;
  /** "addr" or "const". */
  readonly kind: string;
  /** "public" or "local". */
  readonly scope: string;
  readonly module: string;
  /** code_compiler, data_compiler, bss_compiler, code_clib ... */
  readonly section: string;
  /** Where it was made: "prog.c::main::1::3:15" (file, function, level, block, line) or "prog.c:6". */
  readonly where: string;
}

const MAP_LINE = /^(\S+)\s*=\s*\$([0-9A-Fa-f]+)\s*;\s*([^,]*),\s*([^,]*),\s*([^,]*),\s*([^,]*),\s*([^,]*),\s*(.*)$/;

export function readMap(text: string): MapSymbol[] {
  const out: MapSymbol[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = MAP_LINE.exec(line.trim());
    if (m) out.push({ name: m[1], address: parseInt(m[2], 16) & 0xffff, kind: m[3].trim(), scope: m[4].trim(), module: m[6].trim(), section: m[7].trim(), where: m[8].trim() });
  }
  return out;
}

/** The names of __CDBINFO__ symbols write every character that is not a letter or a digit as _ and two hex digits. */
export function unescapeName(text: string): string {
  return text.replace(/_([0-9a-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}

/** A symbol's "where": the file, the function (sdcc writes "x"), the line. */
export function whereOf(text: string): { file: string; func?: string; line: number } | undefined {
  const m = /^(.*?)(?:::([^:]*)::\d+::\d+)?:(\d+)$/.exec(text.trim());
  return m && m[1] ? { file: m[1], func: m[2], line: Number(m[3]) } : undefined;
}

// ---- Types ----

export type CType =
  | { readonly kind: "int"; readonly size: number; readonly unsigned: boolean; readonly name: string }
  | { readonly kind: "float"; readonly size: number }
  | { readonly kind: "void" }
  | { readonly kind: "pointer"; readonly to: CType }
  | { readonly kind: "array"; readonly length: number; readonly of: CType }
  | { readonly kind: "struct"; readonly name: string }
  | { readonly kind: "function" }
  | { readonly kind: "unknown"; readonly size: number; readonly text: string };

export interface CMember { readonly name: string; readonly offset: number; readonly type: CType }

/** Where a variable's value is. "frame": from the frame base of its function (IX, or sccz80's __debug_framepointer). */
export type CPlace =
  | { readonly kind: "memory"; readonly address: number }
  | { readonly kind: "frame"; readonly offset: number }
  | { readonly kind: "register"; readonly registers: readonly string[] }
  | { readonly kind: "none"; readonly why: string };

export interface CVariable { readonly name: string; readonly type?: CType; readonly place: CPlace }

export interface CFunction {
  readonly name: string;
  readonly start: number;
  readonly end: number;
  /** How it keeps its frame: "fp" (sccz80 -debug: CALL l_debug_push_frame), "ix" (sdcc: PUSH IX / LD IX,0 / ADD IX,SP), none. */
  readonly frame: "fp" | "ix" | "none";
  /** The bytes of that start (3 or 8). */
  readonly prologue: number;
  readonly locals: readonly CVariable[];
}

/** A line of C (1-based) and where its code starts; length up to the next line's code. */
export interface CLine { readonly file: string; readonly line: number; readonly address: number; readonly length: number; readonly func: string }

const sameFile = (a: string, b: string): boolean =>
  process.platform === "win32" ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);

/** "{6}DA3x,SI:S": six bytes, an array of 3 signed int. */
export function parseType(record: string): CType | undefined {
  const m = /^\{(\d+)\}(.*):([SU])$/.exec(record);
  if (!m) return undefined;
  return chain(m[2].split(","), m[3] === "U", Number(m[1]));
}

function chain(items: readonly string[], unsigned: boolean, size: number): CType {
  const [first = "", ...rest] = items;
  let m: RegExpExecArray | null;
  if ((m = /^DA(\d+)/.exec(first))) {
    const n = Number(m[1]);
    return { kind: "array", length: n, of: chain(rest, unsigned, n > 0 ? size / n : 0) };
  }
  if (first === "DF") return { kind: "function" };
  if (/^D[GCXDIP]$/.test(first)) return { kind: "pointer", to: chain(rest, unsigned, 0) };
  const int = (bytes: number, name: string): CType => ({ kind: "int", size: bytes, unsigned, name: (unsigned ? "unsigned " : "") + name });
  switch (first) {
    case "SC": return int(1, "char");
    case "SS": return int(2, "short");
    case "SI": return int(2, "int");
    case "SL": return int(4, "long");
    case "SF": return { kind: "float", size: size || 4 };
    case "SV": return { kind: "void" };
  }
  if ((m = /^ST(.+)$/.exec(first))) return { kind: "struct", name: m[1] };
  return { kind: "unknown", size, text: items.join(",") };
}

export function typeName(type: CType | undefined): string {
  if (!type) return "?";
  switch (type.kind) {
    case "int": return type.name;
    case "float": return "float";
    case "void": return "void";
    case "pointer": return typeName(type.to) + " *";
    case "array": return `${typeName(type.of)}[${type.length}]`;
    case "struct": return `struct ${type.name}`;
    case "function": return "function";
    case "unknown": return type.text;
  }
}

// ---- The program ----

export interface DebugInfoOptions {
  /** The C file built; lines and variables of other files (headers of z88dk) are left out. */
  readonly source: string;
  /** Whether a file named in the map is one of the program's own (beside the default: the source, and files of its folder that are there). */
  readonly isOwn?: (file: string) => boolean;
  /** The bytes put out (to tell how each function keeps its frame). */
  readonly origin: number;
  readonly binary: Uint8Array;
}

export class CDebugInfo {
  private readonly byStart: CFunction[];
  private readonly lineList: CLine[];

  constructor(
    readonly functions: readonly CFunction[],
    lines: readonly CLine[],
    readonly globals: readonly CVariable[],
    readonly structs: ReadonlyMap<string, readonly CMember[]>,
    /** Where sccz80 -debug keeps the frame pointer (__debug_framepointer). */
    readonly framePointer: number | undefined,
    /** Whether the map has the lines and types of -debug. */
    readonly hasLines: boolean,
    readonly hasTypes: boolean
  ) {
    this.byStart = [...functions].sort((a, b) => a.start - b.start);
    this.lineList = [...lines].sort((a, b) => a.address - b.address);
  }

  get lines(): readonly CLine[] { return this.lineList; }

  functionAt(address: number): CFunction | undefined {
    for (const f of this.byStart) if (address >= f.start && address < f.end) return f;
    return undefined;
  }
  functionNamed(name: string): CFunction | undefined { return this.functions.find(f => f.name === name); }

  /** The line whose code holds the address. */
  lineAt(address: number): CLine | undefined {
    let lo = 0, hi = this.lineList.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1, l = this.lineList[mid];
      if (address < l.address) hi = mid - 1;
      else if (address >= l.address + l.length) lo = mid + 1;
      else return l;
    }
    return undefined;
  }

  /** Where every line starts, of the functions named (all, when none are). */
  lineAddresses(functions?: ReadonlySet<string>): number[] {
    return [...new Set(this.lineList.filter(l => !functions || functions.has(l.func)).map(l => l.address))];
  }

  /** The first line's code of a function (where it starts). */
  firstLine(name: string): number | undefined {
    const f = this.functionNamed(name);
    return f ? this.lineList.find(l => l.func === name && l.address === f.start)?.address ?? f.start : undefined;
  }

  sizeOf(type: CType | undefined): number {
    if (!type) return 0;
    switch (type.kind) {
      case "int": case "float": return type.size;
      case "pointer": return 2;
      case "array": return type.length * this.sizeOf(type.of);
      case "struct": return Math.max(0, ...(this.structs.get(type.name) ?? []).map(m => m.offset + this.sizeOf(m.type)));
      case "unknown": return type.size;
      default: return 1;
    }
  }

  global(name: string): CVariable | undefined { return this.globals.find(g => g.name === name); }
}

/** Reads the map of a C program; with no -debug, only the functions and the variables' addresses. */
export function readDebugInfo(mapText: string, options: DebugInfoOptions): CDebugInfo {
  const symbols = readMap(mapText);
  const folder = path.dirname(path.resolve(options.source));
  const known = new Map<string, string | undefined>();
  const own = (file: string): string | undefined => {
    if (known.has(file)) return known.get(file);
    const full = path.resolve(folder, file);
    const result = /\.i$/i.test(full) ? undefined : sameFile(full, options.source) ? path.resolve(options.source)
      : (options.isOwn ? options.isOwn(full) : fs.existsSync(full) && !path.relative(folder, full).startsWith("..") && !path.isAbsolute(path.relative(folder, full))) ? full : undefined;
    known.set(file, result);
    return result;
  };
  // The modules made of the program's own files (prog_c).
  const modules = new Set(symbols.filter(s => !s.name.startsWith("__C_LINE_") && !s.name.startsWith("__CDBINFO__")).filter(s => { const w = whereOf(s.where); return w && own(w.file); }).map(s => s.module));
  const ownCode = (s: MapSymbol): boolean => s.kind === "addr" && modules.has(s.module) && /^code/.test(s.section);
  const end = options.origin + options.binary.length;

  // CDB records.
  const records = symbols.filter(s => s.name.startsWith("__CDBINFO__")).map(s => unescapeName(s.name.slice("__CDBINFO__".length)));
  const structs = new Map<string, CMember[]>();
  for (const r of records) {
    const m = /^T:F[^$]*\$([^[]+)\[(.*)\]$/.exec(r);
    if (!m) continue;
    const members: CMember[] = [];
    for (const x of m[2].matchAll(/\(\{(\d+)\}S:S\$([^$]+)\$\d+_\d+\$\d+\((\{\d+\}[^)]*)\),[A-Z],\d+,-?\d+\)/g)) members.push({ name: x[2], offset: Number(x[1]), type: parseType(x[3]) ?? { kind: "unknown", size: 0, text: x[3] } });
    structs.set(m[1], members);
  }
  interface Record { scope: string; name: string; type?: CType; space: string; onStack: boolean; offset: number; registers: string[] }
  const variables: Record[] = [];
  for (const r of records) {
    const m = /^S:(G|F[^$]*|L[^$]*)\$([^$]+)\$\d+_\d+\$\d+\((\{\d+\}[^)]*)\),([A-Z]),(\d+),(-?\d+)(?:,\[(.*)\])?$/.exec(r);
    if (!m) continue;
    const type = parseType(m[3]);
    if (type?.kind === "function") continue;
    variables.push({ scope: m[1], name: m[2], type, space: m[4], onStack: m[5] === "1", offset: Number(m[6]), registers: (m[7] ?? "").split(",").map(x => x.trim()).filter(x => x) });
  }
  const placeOf = (v: Record): CPlace => {
    if (v.space === "R") return { kind: "register", registers: v.registers };
    if (v.onStack || v.space === "B") return { kind: "frame", offset: v.offset };
    const at = symbols.find(s => s.name === "_" + v.name && s.kind === "addr" && (v.scope === "G" || modules.has(s.module)));
    return at ? { kind: "memory", address: at.address } : { kind: "none", why: "address" };
  };

  // Functions: the _names in the program's code, up to the next function or the code of another module
  // (the labels inside a function, i_10 or l_main_00102, are of its own module).
  const starts = symbols.filter(x => ownCode(x) && /^_[A-Za-z]/.test(x.name)).map(s => s.address);
  const codeStarts = [...new Set([...starts, ...symbols.filter(s => s.kind === "addr" && /^code/.test(s.section) && !modules.has(s.module)).map(s => s.address)])].sort((a, b) => a - b);
  const pushFrame = symbols.find(s => s.name === "l_debug_push_frame")?.address;
  const byte = (at: number): number => options.binary[at - options.origin] ?? -1;
  const functions: CFunction[] = [];
  for (const s of symbols.filter(x => ownCode(x) && /^_[A-Za-z]/.test(x.name))) {
    if (functions.some(f => f.start === s.address)) continue;
    const name = s.name.slice(1);
    const next = codeStarts.find(a => a > s.address) ?? end;
    const at = s.address;
    const ix = [0xdd, 0xe5, 0xdd, 0x21, 0x00, 0x00, 0xdd, 0x39].every((b, i) => byte(at + i) === b);
    const fp = pushFrame !== undefined && byte(at) === 0xcd && byte(at + 1) === (pushFrame & 0xff) && byte(at + 2) === pushFrame >> 8;
    const locals = variables.filter(v => v.scope.startsWith("L") && v.scope.slice(v.scope.lastIndexOf(".") + 1) === name && !/^sloc\d+$/.test(v.name))
      .map(v => ({ name: v.name, type: v.type, place: placeOf(v) }));
    functions.push({ name, start: at, end: Math.min(next, end), frame: ix ? "ix" : fp ? "fp" : "none", prologue: ix ? 8 : fp ? 3 : 0, locals: unique(locals) });
  }
  functions.sort((a, b) => a.start - b.start);
  // A function ends where the next one starts, at the latest.
  for (let i = 0; i + 1 < functions.length; i++) if (functions[i].end > functions[i + 1].start) functions[i] = { ...functions[i], end: functions[i + 1].start };
  const functionAt = (address: number): CFunction | undefined => functions.find(f => address >= f.start && address < f.end);

  // Lines: in a function of the program's own files. A line put down at the start of the next function
  // (sccz80 names it after the one before) is left out; of lines at one address, the last is the one run.
  const atAddress = new Map<number, { file: string; line: number; func: string }>();
  for (const s of symbols.filter(x => x.name.startsWith("__C_LINE_"))) {
    const w = whereOf(s.where);
    if (!w || w.line <= 0 || !/^code/.test(s.section)) continue;
    const file = own(w.file);
    const f = functionAt(s.address);
    if (!file || !f) continue;
    if (w.func && w.func !== "x" && w.func !== f.name) continue;
    const before = atAddress.get(s.address);
    if (!before || w.line > before.line) atAddress.set(s.address, { file, line: w.line, func: f.name });
  }
  const sorted = [...atAddress].sort((a, b) => a[0] - b[0]);
  const lines: CLine[] = sorted.map(([address, l], i) => {
    const f = functionAt(address)!;
    const next = sorted[i + 1]?.[0];
    return { ...l, address, length: (next !== undefined && next < f.end ? next : f.end) - address };
  });

  // Globals: the program's own variables, with their types when -debug gave them.
  const globals: CVariable[] = [];
  // sdcc's string constants (__str_0 ...) are not the program's variables.
  for (const v of variables.filter(x => (x.scope === "G" || x.scope.startsWith("F")) && !/^__str_\d+$/.test(x.name))) {
    const place = placeOf(v);
    if (place.kind === "none") continue;
    globals.push({ name: v.name, type: v.type, place });
  }
  for (const s of symbols.filter(x => x.kind === "addr" && modules.has(x.module) && /^(data|bss|rodata)/.test(x.section) && /^_[A-Za-z]/.test(x.name))) {
    if (!globals.some(g => g.name === s.name.slice(1))) globals.push({ name: s.name.slice(1), place: { kind: "memory", address: s.address } });
  }
  globals.sort((a, b) => a.name.localeCompare(b.name));
  return new CDebugInfo(functions, lines, globals, structs, symbols.find(s => s.name === "__debug_framepointer")?.address, lines.length > 0, records.length > 0);
}

/** Of variables of one name (blocks inside a function), the first. */
function unique(list: CVariable[]): CVariable[] {
  const seen = new Set<string>();
  return list.filter(v => !seen.has(v.name) && seen.add(v.name));
}
