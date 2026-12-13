// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/emu/program.ts (2026-12-01) and made over for the PC-G850 (Z80).
// A program assembled for running in the emulator: its bytes, where they go, and
// which source line every address came from (breakpoints, the call stack).
import * as path from "node:path";
import { AsmHost, AsmLine, AsmResult, assemble } from "../asm/assembler";
import { readImage, Segment } from "../asm/disassembler";
import { evaluate } from "../asm/expression";
import { L } from "../l10n";
import type { CDebugInfo } from "../c/debugInfo";

/** Machine code that is not assembled here: an Intel HEX, as other tools write it (z88dk's zcc writes .ihx). */
export const HEX_FILE = /\.(?:hex|ihx)$/i;

/** What a C program's Intel HEX has beside its bytes: the lines of C, the symbols of the map, the variables. */
export interface HexDebug {
  readonly lines: readonly AsmLine[];
  /** Labels as they are written (main, printf ...). */
  readonly labels: ReadonlyMap<string, number>;
  /** By their names in capitals. */
  readonly symbols: ReadonlyMap<string, bigint>;
  readonly inputFiles?: readonly string[];
  readonly c?: CDebugInfo;
}

export interface BuildOptions {
  readonly includeDirectories?: readonly string[];
  readonly defines?: Readonly<Record<string, number>>;
  readonly host: AsmHost;
  /** "auto" (judged from the source), "builtin" (the built-in assembler's) or "g850asm" (src/asm/builtinSyntax.ts). */
  readonly syntax?: string;
}

/** Where the machine-code area of the monitor's USER starts. */
export const MACHINE_CODE_BOTTOM = 0x0100;
/** The end of RAM the monitor's USER can give (the ROM keeps 7700h and up for itself). */
export const MACHINE_CODE_TOP = 0x7700;

const sameFile = (a: string, b: string): boolean =>
  process.platform === "win32" ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);

export class Program {
  readonly lines: readonly AsmLine[];
  private readonly byAddress: AsmLine[];
  private readonly labelList: Array<[string, number]>;

  private constructor(readonly file: string, readonly result: AsmResult, private readonly parts?: readonly Segment[], readonly c?: CDebugInfo, readonly source?: string) {
    this.lines = result.lines;
    this.byAddress = [...result.lines].sort((a, b) => a.address - b.address);
    this.labelList = [...result.labels].sort((a, b) => a[1] - b[1]);
  }

  /** Assembles a file (in the syntax `options.syntax` gives, judged from the source by default); errors are in `program.errors`. */
  static build(file: string, source: string, options: BuildOptions): Program {
    const result = assemble(source, { filePath: file, host: options.host, includeDirectories: options.includeDirectories, defines: options.defines, syntax: options.syntax ?? "auto" });
    return new Program(path.resolve(file), result, undefined, undefined, source);
  }

  /**
   * Machine code from an Intel HEX (.hex, .ihx): its bytes where the records put them, run at the start address
   * record if there is one, else at its first byte. It has no source lines and no labels, unless `debug` gives
   * them (a C program: the lines of C and the map's symbols, src/c/zcc.ts). Errors are in `program.errors`.
   */
  static fromHex(file: string, text: string, debug?: HexDebug): Program {
    let segments: readonly Segment[] = [], start: number | undefined, problem: string | undefined;
    try { ({ segments, start } = readImage(Buffer.from(text, "latin1"), "hex")); } catch (e) { problem = e instanceof Error ? e.message : String(e); }
    const origin = segments.length > 0 ? segments[0].origin : 0;
    const end = segments.reduce((top, s) => Math.max(top, s.origin + s.data.length), origin);
    const binary = new Uint8Array(end - origin);
    for (const s of segments) binary.set(s.data, s.origin - origin);
    const result: AsmResult = {
      issues: problem ? [{ code: "HEX", message: problem, severity: "error", range: { line: 0, start: 0, end: 0 } }] : [],
      origin, binary, symbols: debug?.symbols ?? new Map(), lines: debug?.lines ?? [], labels: debug?.labels ?? new Map(), listing: [], names: new Map(), inputFiles: debug?.inputFiles ?? [path.resolve(file)], run: start
    };
    return new Program(path.resolve(file), result, segments, debug?.c);
  }

  /** The blocks to write: an Intel HEX's records apart stay apart (the bytes between are not written). */
  get segments(): readonly Segment[] { return this.parts ?? [{ origin: this.origin, data: this.binary }]; }

  get errors(): string[] {
    return this.result.issues.filter(i => i.severity === "error").map(i => `${path.basename(this.file)}(${i.range.line + 1}): ${i.message}`);
  }
  /** Every file the program is made of: the source, INCLUDE and INCBIN. */
  get inputFiles(): readonly string[] { return this.result.inputFiles; }
  /** Whether it is written for the built-in assembler (and was assembled as it assembles). */
  get builtinSyntax(): boolean { return this.result.syntax === "builtin"; }
  get origin(): number { return this.result.origin; }
  get binary(): Uint8Array { return this.result.binary; }
  get end(): number { return this.result.origin + this.result.binary.length; }

  /**
   * An address from text: a label or symbol of the program, or a number
   * (123, &H100, $100, 0x100, 100h) or any assembler expression.
   */
  resolve(text: string): number {
    // BASIC's &H7B is the assembler's $7B.
    const value = evaluate(text.trim().replace(/&H(?=[0-9A-F])/gi, "$"), name => {
      // C tells score from Score: a C program's own variable or function of that very name first.
      const g = this.c?.global(name)?.place, f = this.c?.functionNamed(name);
      if (g?.kind === "memory") return BigInt(g.address);
      if (f) return BigInt(f.start);
      const v = this.result.symbols.get(name.toUpperCase());
      if (v === undefined) throw new Error(L(`シンボル ${name} はプログラムにありません。`, `The program has no symbol ${name}.`));
      return v;
    }, this.origin);
    return Number(BigInt.asUintN(16, value));
  }

  /** The address to run from END address, or undefined. */
  get run(): number | undefined { return this.result.run; }
  /** The entry point: `entry` if given, else the address of END address, else the label START or MAIN, else the first byte. */
  entry(given?: string): number {
    if (given !== undefined && given.trim() !== "") return this.resolve(given);
    if (this.result.run !== undefined) return this.result.run;
    for (const name of ["START", "MAIN"]) {
      const at = this.result.labels.get(name);
      if (at !== undefined) return at;
    }
    return this.origin;
  }

  /** The source line whose bytes contain `address`. */
  lineAt(address: number): AsmLine | undefined {
    let lo = 0, hi = this.byAddress.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const l = this.byAddress[mid];
      if (address < l.address) hi = mid - 1;
      else if (address >= l.address + l.length) lo = mid + 1;
      else return l;
    }
    return undefined;
  }

  /** The first instruction at or after `line` (0-based) in `file`, where a breakpoint on that line goes: one for each time the file is included. */
  codeAtOrAfter(file: string, line: number): AsmLine[] {
    let best: AsmLine | undefined;
    for (const l of this.lines) {
      if (!l.code || l.line < line || !sameFile(l.file, file)) continue;
      if (best === undefined || l.line < best.line) best = l;
    }
    return best ? this.lines.filter(l => l.code && l.line === best.line && sameFile(l.file, file)) : [];
  }

  /** Whether the program has lines from this file. */
  hasFile(file: string): boolean {
    return this.lines.some(l => sameFile(l.file, file));
  }

  /** The label at or before `address` within the program, as "LABEL" or "LABEL+3h". */
  symbolFor(address: number): string | undefined {
    if (address < this.origin || address >= this.end) return undefined;
    let found: [string, number] | undefined;
    for (const entry of this.labelList) {
      if (entry[1] > address) break;
      found = entry;
    }
    if (!found) return undefined;
    return address === found[1] ? found[0] : `${found[0]}+${(address - found[1]).toString(16).toUpperCase()}h`;
  }

  get labels(): ReadonlyArray<[string, number]> { return this.labelList; }
  get symbols(): ReadonlyMap<string, bigint> { return this.result.symbols; }

  /**
   * The machine-code area this program needs: from 0100h up to its last byte, when it lies
   * in the area the monitor's USER gives (undefined otherwise: it goes where it is).
   */
  areaSize(): number | undefined {
    if (this.binary.length === 0 || this.origin < MACHINE_CODE_BOTTOM || this.end > MACHINE_CODE_TOP) return undefined;
    return this.end - MACHINE_CODE_BOTTOM;
  }
}

/** Formats an address as four hex digits. */
export function hex4(address: number): string {
  return (address & 0xffff).toString(16).toUpperCase().padStart(4, "0");
}

/** Parses a number written the PC-G850 or assembler way: 123, &H7B, $7B, 0x7B, 7Bh. */
export function parseNumber(text: string): number | undefined {
  const s = text.trim();
  let m: RegExpExecArray | null;
  if ((m = /^&H([0-9A-F]+)$/i.exec(s)) || (m = /^\$([0-9A-F]+)$/i.exec(s)) || (m = /^0x([0-9A-F]+)$/i.exec(s)) || (m = /^([0-9][0-9A-F]*)H$/i.exec(s))) return parseInt(m[1], 16);
  if (/^-?[0-9]+$/.test(s)) return parseInt(s, 10);
  return undefined;
}
