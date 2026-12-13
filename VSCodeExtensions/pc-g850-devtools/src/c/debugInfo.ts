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
export function whereOf(text: string): { file: string; func?: string; line: number; level?: number; block?: number } | undefined {
  const m = /^(.*?)(?:::([^:]*)::(\d+)::(\d+))?:(\d+)$/.exec(text.trim());
  return m && m[1] ? { file: m[1], func: m[2], line: Number(m[5]), level: m[3] === undefined ? undefined : Number(m[3]), block: m[4] === undefined ? undefined : Number(m[4]) } : undefined;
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

export interface CVariable {
  readonly name: string;
  readonly type?: CType;
  readonly place: CPlace;
  /** A local's block: its nesting level and the block's number in the function (CDB "$level_0$block"). */
  readonly level?: number;
  readonly block?: number;
}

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
export interface CLine {
  readonly file: string;
  readonly line: number;
  readonly address: number;
  readonly length: number;
  readonly func: string;
  /** The block the line is in (sccz80's "file::function::level::block:line"), when the map tells it. */
  readonly level?: number;
  readonly block?: number;
}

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

  /**
   * The locals of a function seen where the CPU is. A variable of an inner block (level 2 and deeper) is seen only
   * where the lines of its block (and of the blocks in it) are; of a name seen in more than one block, the deepest.
   * When that cannot be told, none of them (rather than another block's place, which a write would spoil).
   */
  localsAt(func: CFunction, address: number): CVariable[] {
    const ranges = this.blockRanges(func);
    const state = (v: CVariable): "in" | "out" | "unknown" => {
      if (v.level === undefined || v.block === undefined) return "unknown";
      if (v.level <= 1) return "in";
      const r = ranges.get(v.block);
      return !r ? "unknown" : address >= r.from && address < r.to ? "in" : "out";
    };
    const out: CVariable[] = [];
    for (const v of func.locals) {
      if (out.some(x => x.name === v.name)) continue;
      const same = func.locals.filter(x => x.name === v.name);
      if (same.length === 1) { if (state(v) !== "out") out.push(v); continue; }
      const states = same.map(state);
      if (states.includes("unknown")) continue;
      const seen = same.filter((_, i) => states[i] === "in");
      const deepest = Math.max(...seen.map(x => x.level!));
      const pick = seen.filter(x => x.level === deepest);
      if (pick.length === 1) out.push(pick[0]);
    }
    return out;
  }

  private readonly ranges = new Map<CFunction, Map<number, { from: number; to: number }>>();

  /**
   * Where each block of a function is: from the first to the end of the last line of it and of the blocks in it
   * (blocks are numbered in the order they begin, so those in it are the ones after it up to one as shallow). A block
   * with no line of its own (the one of a for's variable) also has the line before when that is of a block around it
   * (the line of the for, which sccz80 puts in the outer block). Blocks with no lines have none.
   */
  private blockRanges(func: CFunction): Map<number, { from: number; to: number }> {
    const known = this.ranges.get(func);
    if (known) return known;
    const ranges = new Map<number, { from: number; to: number }>();
    this.ranges.set(func, ranges);
    const lines = this.lineList.filter(l => l.func === func.name && l.block !== undefined);
    const level = new Map<number, number>();
    // The first line of a block may be written one level deeper (sdcc); the variables' levels are right.
    for (const l of lines) if (l.level !== undefined) level.set(l.block!, Math.min(level.get(l.block!) ?? l.level, l.level));
    for (const v of func.locals) if (v.block !== undefined && v.level !== undefined) level.set(v.block, v.level);
    const blocks = [...level.keys()].sort((a, b) => a - b);
    const around = (block: number): Set<number> => {
      const out = new Set<number>();
      let deep = level.get(block)!;
      for (let i = blocks.indexOf(block) - 1; i >= 0; i--) if (level.get(blocks[i])! < deep) { out.add(blocks[i]); deep = level.get(blocks[i])!; }
      return out;
    };
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i], inside = new Set([b]);
      for (let j = i + 1; j < blocks.length && level.get(blocks[j])! > level.get(b)!; j++) inside.add(blocks[j]);
      const own = lines.filter(l => inside.has(l.block!));
      if (own.length === 0) continue;
      let from = Math.min(...own.map(l => l.address));
      const to = Math.max(...own.map(l => l.address + l.length));
      const k = lines.findIndex(l => l.address === from);
      const before = lines[k - 1];
      if (!own.some(l => l.block === b) && before && before.address + before.length === from && around(b).has(before.block!)) from = before.address;
      ranges.set(b, { from, to });
    }
    return ranges;
  }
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
  interface Record { scope: string; name: string; level: number; sub: number; block: number; type?: CType; space: string; onStack: boolean; offset: number; registers: string[] }
  const variables: Record[] = [];
  for (const r of records) {
    const m = /^S:(G|F[^$]*|L[^$]*)\$([^$]+)\$(\d+)_(\d+)\$(\d+)\((\{\d+\}[^)]*)\),([A-Z]),(\d+),(-?\d+)(?:,\[(.*)\])?$/.exec(r);
    if (!m) continue;
    const type = parseType(m[6]);
    if (type?.kind === "function") continue;
    variables.push({ scope: m[1], name: m[2], level: Number(m[3]), sub: Number(m[4]), block: Number(m[5]), type, space: m[7], onStack: m[8] === "1", offset: Number(m[9]), registers: (m[10] ?? "").split(",").map(x => x.trim()).filter(x => x) });
  }
  const funcOf = (v: Record): string => v.scope.slice(v.scope.lastIndexOf(".") + 1);
  // sdcc writes the places of a function's variables before it gives room to its spill locations (sloc): where
  // a function has them, the records of the variables of its inner blocks are off (seen with z88dk v2.5's sdcc).
  const spilt = new Set(variables.filter(v => v.scope.startsWith("L") && /^sloc\d+$/.test(v.name) && (v.onStack || v.space === "B")).map(funcOf));
  const placeOf = (v: Record): CPlace => {
    if (v.space === "R") return { kind: "register", registers: v.registers };
    if (v.onStack || v.space === "B") return v.level >= 2 && v.scope.startsWith("L") && spilt.has(funcOf(v)) ? { kind: "none", why: "spill" } : { kind: "frame", offset: v.offset };
    // A static local of sdcc is _function_name_{level*10000+sub}_block (not the global _name, which may be another
    // variable); the one of that block, or else the only one of that name.
    let at: MapSymbol | undefined;
    const ok = (s: MapSymbol): boolean => s.kind === "addr" && (v.scope === "G" || modules.has(s.module));
    if (v.scope.startsWith("L")) {
      const head = `_${funcOf(v).replace(/\W/g, "")}_${v.name.replace(/\W/g, "")}_`;
      at = symbols.find(s => s.name === `${head}${v.level * 10000 + v.sub}_${v.block}` && ok(s));
      if (!at) {
        const like = new RegExp(`^${head}\\d+_\\d+$`);
        const all = symbols.filter(s => like.test(s.name) && ok(s));
        at = all.length === 1 ? all[0] : undefined;
      }
    } else at = symbols.find(s => s.name === "_" + v.name && ok(s));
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
      .map(v => ({ name: v.name, type: v.type, place: placeOf(v), level: v.level, block: v.block }));
    // Every block's variables: CDebugInfo.localsAt picks those of the block the CPU is in.
    functions.push({ name, start: at, end: Math.min(next, end), frame: ix ? "ix" : fp ? "fp" : "none", prologue: ix ? 8 : fp ? 3 : 0, locals: uniquePlaces(locals) });
  }
  functions.sort((a, b) => a.start - b.start);
  // A function ends where the next one starts, at the latest.
  for (let i = 0; i + 1 < functions.length; i++) if (functions[i].end > functions[i + 1].start) functions[i] = { ...functions[i], end: functions[i + 1].start };
  const functionAt = (address: number): CFunction | undefined => functions.find(f => address >= f.start && address < f.end);

  // Lines: in a function of the program's own files. A line put down at the start of the next function
  // (sccz80 names it after the one before) is left out; of lines at one address, the last is the one run.
  const atAddress = new Map<number, { file: string; line: number; func: string; level?: number; block?: number }>();
  for (const s of symbols.filter(x => x.name.startsWith("__C_LINE_"))) {
    const w = whereOf(s.where);
    if (!w || w.line <= 0 || !/^code/.test(s.section)) continue;
    const file = own(w.file);
    const f = functionAt(s.address);
    if (!file || !f) continue;
    if (w.func && w.func !== "x" && w.func !== f.name) continue;
    const before = atAddress.get(s.address);
    // sdcc writes the level times 10000 (prog.c::x::20000::10:9).
    const level = w.level !== undefined && w.level >= 10000 ? Math.floor(w.level / 10000) : w.level;
    if (!before || w.line > before.line) atAddress.set(s.address, { file, line: w.line, func: f.name, level, block: w.block });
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

/** Of records of one name and one block (written more than once), the first. */
function uniquePlaces(list: CVariable[]): CVariable[] {
  const seen = new Set<string>();
  return list.filter(v => { const key = `${v.name}$${v.level}$${v.block}`; return !seen.has(key) && seen.add(key); });
}
