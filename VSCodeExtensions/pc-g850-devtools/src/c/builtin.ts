// C programs for the C compiler built into the PC-G850 (the C menu, SHIFT TEXT): which compiler a .c file is for,
// the source as the machine's characters, the files it #includes, the TEXT area and the RAM disk as the ROM keeps
// them, and what the C menu shows. Nothing here talks to the emulator: src/emu/builtinC.ts does that.
// docs/tools/32_BUILTIN_C.md; the RAM's layout: docs/analysis/20_FILES.md, 10_WORK_AREA.md.
//
// What was tried on the PC-G850V ROM (in the emulator) and is relied on here:
// - TEXT and the files are lines of: the number (2 bytes, high first), the length of the rest, the text, 0Dh.
// - SIO without line numbers (page 3, C812h-C8A6h) leaves out empty lines, keeps a TAB, takes up to 254
//   characters a line and numbers the lines [78E3h], 2 x [78E3h] ... (78E3h is 10 unless changed).
// - #include "name" reads a program file (FBh) of the RAM disk whose 8 + 3 characters are the same, small
//   and capital letters apart; with no period the extension is blank. #include <...> is "illegal include".
// - A mistake is shown under the C menu as "(line) message"; one in a file #included is shown at the line of
//   the #include in TEXT (the same for an error while running). A run ends with "*EXIT (line)", an error
//   while running with "*MESSAGE (line)".
import * as fs from "node:fs";
import * as path from "node:path";
import { charCode } from "../emu/basic";
import { L } from "../l10n";

export const C_SOURCE = /\.c$/i;

// ---- Which compiler ----

export type CCompiler = "builtin" | "z88dk";
export type CCompilerSetting = "auto" | CCompiler;

export interface CompilerChoice {
  readonly compiler: CCompiler;
  /** Why: the setting, or what in the source told it. */
  readonly reason: string;
}

/** The library functions of the built-in C, as the ROM's table of names has them (and docs/manual/07_C_LANGUAGE.md). */
export const BUILTIN_FUNCTIONS: readonly string[] = [
  "abort", "abs", "acos", "acosh", "angle", "asin", "asinh", "atan", "atanh", "beep", "breakpt", "call", "calloc", "circle",
  "clearerr", "clrscr", "cos", "cosh", "exit", "exp", "fclose", "feof", "fflush", "fgetc", "fgets", "flof", "fopen", "fprintf",
  "fputc", "fputs", "free", "fscanf", "gcursor", "getc", "getch", "getchar", "gets", "gotoxy", "gprint", "hdcopy", "inport",
  "isalnum", "isalpha", "iscntrl", "isdigit", "isgraph", "islower", "isprint", "ispunct", "isspace", "isupper", "isxdigit",
  "kbhit", "line", "log", "log10", "malloc", "miniget", "miniput", "outport", "paint", "peek", "pioget", "pioput", "pioset",
  "point", "poke", "pow", "preset", "printf", "pset", "putc", "putchar", "puts", "scanf", "sin", "sinh", "sprintf", "sqrt",
  "sscanf", "strcat", "strchr", "strcmp", "strcpy", "strlen", "tan", "tanh", "tolower", "toupper"
];

/** What only z88dk takes: a standard header, #pragma, inline assembly, z88dk's own keywords. */
const Z88DK_ONLY = /^\s*#\s*(?:include\s*<|pragma\b|asm\b|endasm\b)|\b__(?:asm|endasm|z88dk\w*|naked|critical|at|sfr|smallc|sdcccall|preserves_regs|banked|far)\b/m;
/** Functions of the built-in C that z88dk has only with a header: called with no #include <...>, they tell the built-in C. */
const MACHINE_ONLY = new RegExp(`\\b(?:${["gotoxy", "gcursor", "gprint", "clrscr", "beep", "breakpt", "angle", "pset", "preset", "point", "line", "circle", "paint", "miniget", "miniput", "pioget", "pioput", "pioset", "inport", "outport", "peek", "poke", "call", "flof", "hdcopy", "getch", "kbhit", "printf", "puts", "putchar"].join("|")})\\s*\\(`);

/**
 * Which compiler a C source is for when the setting is "auto" (docs/tools/32_BUILTIN_C.md):
 * 1. every line that is not empty starts with a line number: the built-in C (as the TEXT editor shows it);
 * 2. #include <...>, #pragma, #asm, __asm, __z88dk... and the like: z88dk (the built-in C does not take them);
 * 3. #include "..." or a call of the built-in C's functions (printf, getch, gotoxy ...): the built-in C;
 * 4. otherwise z88dk.
 */
export function guessCCompiler(source: string): CompilerChoice {
  const code = withoutComments(source);
  const lines = source.replace(/\r\n?/g, "\n").split("\n").filter(l => l.trim() !== "");
  if (lines.length > 0 && numberedLines(lines) !== undefined) return { compiler: "builtin", reason: L("行番号の付いたソース", "the lines have line numbers") };
  const z = Z88DK_ONLY.exec(code);
  if (z) return { compiler: "z88dk", reason: L(`z88dk の書き方（${z[0].trim()}）`, `written for z88dk (${z[0].trim()})`) };
  if (/^\s*#\s*include\s*"/m.test(code)) return { compiler: "builtin", reason: L("#include \"…\" だけを使う", "only #include \"...\"") };
  const f = MACHINE_ONLY.exec(code);
  if (f) return { compiler: "builtin", reason: L(`#include <…> なしで ${f[0].replace(/\s*\($/, "")} を使う`, `${f[0].replace(/\s*\($/, "")} with no #include <...>`) };
  return { compiler: "z88dk", reason: L("本体の C と決める手掛かりがない", "nothing tells the built-in C") };
}

/** The compiler for a source: the setting when it names one, else guessCCompiler. */
export function chooseCCompiler(source: string, setting?: string): CompilerChoice {
  if (setting === "builtin" || setting === "z88dk") return { compiler: setting, reason: L(`設定（${setting}）`, `the setting (${setting})`) };
  return guessCCompiler(source);
}

/** The text with its comments blanked (strings and lines stay where they are). */
function withoutComments(source: string): string {
  return source.replace(/\r\n?/g, "\n").replace(/\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?/g,
    m => m.startsWith("/") ? m.replace(/[^\n]/g, " ") : m);
}

// ---- The source as the machine's characters ----

/** How a file's bytes were read. */
export type SourceEncoding = "utf8" | "shift_jis";

/** A character as the machine's byte: ASCII, ¥, half-width kana, TAB (kept as SIO keeps it); undefined for the rest. */
export function machineByte(c: string): number | undefined {
  if (c === "\t") return 0x09;
  if (c === "‾") return 0x7e; // JIS X 0201's overline, where Shift_JIS has 7Eh
  return charCode(c);
}

let shiftJis: TextDecoder | undefined | null;
/** A Shift_JIS decoder, when this Node has one (the full ICU). */
function sjisDecoder(): TextDecoder | undefined {
  if (shiftJis === undefined) { try { shiftJis = new TextDecoder("shift_jis"); } catch { shiftJis = null; } }
  return shiftJis ?? undefined;
}

/** Shift_JIS as text: one byte for ASCII and half-width kana; a pair for the others (U+FFFD without a decoder). */
export function decodeShiftJis(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b < 0x80) out += String.fromCharCode(b);
    else if (b >= 0xa1 && b <= 0xdf) out += String.fromCharCode(0xff61 + b - 0xa1);
    else if (((b >= 0x81 && b <= 0x9f) || (b >= 0xe0 && b <= 0xfc)) && i + 1 < bytes.length) {
      let c = "�";
      try { c = sjisDecoder()?.decode(bytes.subarray(i, i + 2)) ?? c; } catch { /* left as U+FFFD */ }
      out += c;
      i++;
    } else out += "�";
  }
  return out;
}

const onMachine = (text: string): boolean => [...text.replace(/[\r\n\u001a﻿]/g, "")].every(c => machineByte(c) !== undefined);

/**
 * A file's bytes as text: UTF-8 when they are UTF-8 and every character is on the machine; else Shift_JIS when every
 * character is then on the machine (sources for the machine are often Shift_JIS, with half-width kana); else UTF-8
 * if they are UTF-8 (the characters the machine lacks are told later), else Shift_JIS.
 */
export function decodeSource(bytes: Uint8Array): { text: string; encoding: SourceEncoding } {
  let utf8: string | undefined;
  try { utf8 = new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, ""); } catch { utf8 = undefined; }
  if (utf8 !== undefined && onMachine(utf8)) return { text: utf8, encoding: "utf8" };
  const sjis = decodeShiftJis(bytes);
  if (utf8 === undefined || onMachine(sjis)) return { text: sjis, encoding: "shift_jis" };
  return { text: utf8, encoding: "utf8" };
}

// ---- Files ----

/** A mistake found before the machine is asked: file, 1-based line and column. */
export interface BuiltinIssue {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly message: string;
  readonly severity: "error" | "warning";
}

/** A line of a source as it goes into TEXT or a file of the RAM disk. */
export interface SourceLine {
  /** 0-based line of the source file. */
  readonly index: number;
  /** The line number it was written with, in a source with line numbers. */
  readonly number?: number;
  /** The text, as the machine's characters. */
  readonly bytes: Uint8Array;
  /** The name a #include on this line reads (as written). */
  readonly include?: string;
}

export interface SourceFile {
  readonly file: string;
  /** Its name on the RAM disk, as #include wrote it (the main file has none: it goes into TEXT). */
  readonly name?: string;
  readonly lines: readonly SourceLine[];
  /** Whether the source has its own line numbers (kept as they are). */
  readonly numbered: boolean;
  readonly encoding: SourceEncoding;
}

export interface BuiltinProgram {
  readonly main: SourceFile;
  /** The files #included (also from files #included), each once, in the order they were first named. */
  readonly includes: readonly SourceFile[];
}

/** Lines of a TEXT area or a file, and the source line of each line number. */
export interface TextImage {
  /** The lines, without the FFh marks around a TEXT area. */
  readonly bytes: Uint8Array;
  readonly lines: number;
  readonly first: number;
  readonly last: number;
  /** Line number → file and 0-based line. */
  readonly map: ReadonlyMap<number, { readonly file: string; readonly index: number; readonly include?: string }>;
}

/** The highest line number: a line whose number starts with FFh would be taken for the end mark. */
export const MAX_LINE_NUMBER = 65279;
/** The most characters a line takes (SIO's line buffer; the length byte counts 0Dh too). */
export const MAX_LINE_LENGTH = 254;

/** The line numbers of a source written with them ("10 main(){"), or undefined when not every line has one, rising. */
function numberedLines(lines: readonly string[]): Array<{ number: number; width: number }> | undefined {
  const numbers: Array<{ number: number; width: number }> = [];
  for (const l of lines) {
    const m = /^(\d{1,5})(?=[ \t]|$)/.exec(l);
    if (!m) return undefined;
    const n = Number(m[1]);
    if (n < 1 || n > MAX_LINE_NUMBER || (numbers.length > 0 && n <= numbers[numbers.length - 1].number)) return undefined;
    numbers.push({ number: n, width: m[1].length });
  }
  return numbers;
}

/** Characters a file name of the machine may have (page 4, C008h): A-Z a-z 0-9 # $ % & ' ( ) - @ ^ _ { } and half-width kana. */
const NAME_CHARACTER = /^[A-Za-z0-9#$%&'()\-@^_{}｡-ﾟ]$/;

/** A name as the RAM disk keeps it: 8 characters and 3 of extension (blank-filled); undefined when it cannot be one. */
export function ramDiskName(name: string): Uint8Array | undefined {
  const dot = name.lastIndexOf(".");
  const stem = dot < 0 ? name : name.slice(0, dot), ext = dot < 0 ? "" : name.slice(dot + 1);
  if (stem.length < 1 || stem.length > 8 || ext.length > 3) return undefined;
  if (![...stem, ...ext].every(c => NAME_CHARACTER.test(c))) return undefined;
  const out = new Uint8Array(11).fill(0x20);
  [...stem].forEach((c, i) => { out[i] = machineByte(c)!; });
  [...ext].forEach((c, i) => { out[8 + i] = machineByte(c)!; });
  return out;
}

/** The 11 bytes of a name as text ("extlib  h  " → "extlib.h"). */
export function nameText(name: Uint8Array): string {
  const s = (b: Uint8Array): string => [...b].map(c => c >= 0xa1 && c <= 0xdf ? String.fromCharCode(0xff61 + c - 0xa1) : String.fromCharCode(c)).join("").replace(/ +$/, "");
  const ext = s(name.subarray(8, 11));
  return s(name.subarray(0, 8)) + (ext ? "." + ext : "");
}

/**
 * A source split into lines as the machine's characters. A source whose every line has a line number keeps them;
 * the others are numbered when they go in (textImage). Lines that are empty are left out, as SIO does.
 */
export function readSourceFile(file: string, text: string, encoding: SourceEncoding, name?: string): { source: SourceFile; issues: BuiltinIssue[] } {
  const issues: BuiltinIssue[] = [];
  const all = text.replace(/^﻿/, "").replace(/\u001a[\s\u001a]*$/, "").replace(/\r\n?/g, "\n").split("\n");
  if (all.length > 0 && all[all.length - 1] === "") all.pop();
  const present = all.map((t, index) => ({ t, index })).filter(l => l.t !== "");
  const numbers = present.length > 0 ? numberedLines(present.map(l => l.t)) : undefined;
  const lines: SourceLine[] = [];
  let comment = false;
  for (const [k, { t, index }] of present.entries()) {
    const width = numbers ? numbers[k].width : 0, body = t.slice(width);
    const bytes: number[] = [];
    let bad = "";
    [...body].forEach((c, i) => {
      const b = machineByte(c);
      if (b !== undefined) { bytes.push(b); return; }
      if (!bad.includes(c)) {
        bad += c;
        const column = width + [...body].slice(0, i).join("").length + 1;
        issues.push({ file, line: index + 1, column, severity: "error", message: c === "�"
          ? L("文字が化けています（Shift_JIS のファイルを UTF-8 として読んだなど）。本体にない文字です。", "A garbled character (a Shift_JIS file read as UTF-8?): not a character of the machine.")
          : L(`本体にない文字「${c}」（U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}）があります。`, `"${c}" (U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}) is not a character of the machine.`) });
      }
    });
    if (bytes.length > MAX_LINE_LENGTH) issues.push({ file, line: index + 1, column: 1, severity: "error", message: L(`行が長すぎます（${bytes.length} 文字。本体の TEXT は 1 行 ${MAX_LINE_LENGTH} 文字まで）。`, `The line is too long (${bytes.length} characters; a line of TEXT holds ${MAX_LINE_LENGTH}).`) });
    // #include "name", outside a comment.
    const plain = stripComment(body, comment);
    comment = plain.open;
    const m = /^\s*#\s*include\s*"([^"]*)"/.exec(plain.text);
    lines.push({ index, number: numbers?.[k].number, bytes: Uint8Array.from(bytes), ...(m ? { include: m[1] } : {}) });
  }
  return { source: { file, name, lines, numbered: numbers !== undefined, encoding }, issues };
}

/** A line with its comments blanked, and whether a comment is still open at its end. */
function stripComment(line: string, open: boolean): { text: string; open: boolean } {
  let out = "", i = 0, inComment = open, quote = "";
  while (i < line.length) {
    if (inComment) { const end = line.indexOf("*/", i); if (end < 0) return { text: out, open: true }; out += " ".repeat(end + 2 - i); i = end + 2; inComment = false; continue; }
    const c = line[i];
    if (quote) { out += c; if (c === "\\" && i + 1 < line.length) { out += line[i + 1]; i += 2; continue; } if (c === quote) quote = ""; i++; continue; }
    if (c === "\"" || c === "'") { quote = c; out += c; i++; continue; }
    if (line.startsWith("/*", i)) { inComment = true; out += "  "; i += 2; continue; }
    out += c; i++;
  }
  return { text: out, open: inComment };
}

/** How a program's files are read: the text (and how its bytes were read), or undefined when there is no such file. */
export type SourceReader = (file: string) => { text: string; encoding: SourceEncoding } | undefined;

/** A file as it is on the disk (decodeSource). */
export const readFromDisk: SourceReader = file => {
  try { return fs.statSync(file).isFile() ? decodeSource(fs.readFileSync(file)) : undefined; } catch { return undefined; }
};

/**
 * The main file and every file it #includes (also from those): each goes on the RAM disk under the name #include
 * wrote, looked for beside the file that names it, then beside the main file. A name that is not there is left
 * for the machine to tell ("can't find include file"); a name the machine cannot have is a mistake.
 */
export function buildBuiltinProgram(mainFile: string, read: SourceReader): { program?: BuiltinProgram; issues: BuiltinIssue[] } {
  const issues: BuiltinIssue[] = [];
  const main = path.resolve(mainFile);
  const got = read(main);
  if (!got) return { issues: [{ file: main, line: 1, column: 1, severity: "error", message: L(`ファイルを読めません: ${main}`, `Cannot read the file: ${main}`) }] };
  const first = readSourceFile(main, got.text, got.encoding);
  issues.push(...first.issues);
  const includes: SourceFile[] = [];
  const byName = new Map<string, string>();
  const walk = (source: SourceFile, depth: number): void => {
    for (const line of source.lines) {
      if (line.include === undefined) continue;
      const where = { file: source.file, line: line.index + 1, column: 1 };
      const name = line.include;
      if (!ramDiskName(name)) {
        issues.push({ ...where, severity: "error", message: L(`本体のファイル名にできません: "${name}"（名前は 8 文字まで、拡張子は 3 文字まで。使える文字は英数字、# $ % & ' ( ) - @ ^ _ { } と半角カナ。フォルダは書けません）。`, `Not a file name of the machine: "${name}" (up to 8 characters, a period and up to 3; letters, digits, # $ % & ' ( ) - @ ^ _ { } and half-width kana; no folders).`) });
        continue;
      }
      const candidates = [path.resolve(path.dirname(source.file), name), path.resolve(path.dirname(main), name)];
      const known = byName.get(name);
      if (known !== undefined) {
        if (!candidates.some(c => samePath(c, known))) issues.push({ ...where, severity: "error", message: L(`"${name}" という名前の別のファイルが既にあります（${known}）。本体の RAM ディスクには同じ名前のファイルを 1 つしか置けません。`, `Another file named "${name}" is there already (${known}): the RAM disk holds one file of a name.`) });
        continue;
      }
      const found = candidates.map(c => ({ c, r: read(c) })).find(x => x.r !== undefined);
      if (!found) {
        issues.push({ ...where, severity: "warning", message: L(`#include "${name}" のファイルが見つかりません（${candidates[0]}）。RAM ディスクに置かずに進めます。`, `The file of #include "${name}" was not found (${candidates[0]}). Going on without it on the RAM disk.`) });
        continue;
      }
      byName.set(name, found.c);
      if (depth > 16) { issues.push({ ...where, severity: "error", message: L("#include の入れ子が深すぎます。", "#include is nested too deep.") }); continue; }
      const read2 = readSourceFile(found.c, found.r!.text, found.r!.encoding, name);
      issues.push(...read2.issues);
      includes.push(read2.source);
      walk(read2.source, depth + 1);
    }
  };
  walk(first.source, 0);
  return { program: issues.some(i => i.severity === "error") ? undefined : { main: first.source, includes }, issues };
}

const samePath = (a: string, b: string): boolean =>
  process.platform === "win32" || process.platform === "darwin" ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);

/** Lines of the machine's TEXT format: number (high first), length, text, 0Dh. */
function linesImage(lines: ReadonlyArray<{ number: number; bytes: Uint8Array }>): Uint8Array {
  const out: number[] = [];
  for (const l of lines) out.push(l.number >> 8, l.number & 0xff, l.bytes.length + 1, ...l.bytes, 0x0d);
  return Uint8Array.from(out);
}

function tooMany(file: string, count: number, step: number): Error {
  return new Error(L(`${path.basename(file)} の行が多すぎます（${count} 行。行番号の増分 ${step} では ${MAX_LINE_NUMBER} を超えます）。`, `${path.basename(file)} has too many lines (${count}: with a step of ${step} the numbers pass ${MAX_LINE_NUMBER}).`));
}

/**
 * A file as lines of TEXT: its own line numbers, or step, 2 x step ... as SIO numbers lines without them.
 * `include` marks where a line is a #include (the machine tells a mistake in the file at that line).
 */
export function textImage(source: SourceFile, step: number): TextImage {
  const map = new Map<number, { file: string; index: number; include?: string }>();
  const lines = source.lines.map((l, k) => ({ number: source.numbered ? l.number! : (k + 1) * step, bytes: l.bytes, l }));
  if (lines.length > 0 && lines[lines.length - 1].number > MAX_LINE_NUMBER) throw tooMany(source.file, lines.length, step);
  for (const { number, l } of lines) map.set(number, { file: source.file, index: l.index, ...(l.include !== undefined ? { include: l.include } : {}) });
  return { bytes: linesImage(lines), lines: lines.length, first: lines[0]?.number ?? 0, last: lines[lines.length - 1]?.number ?? 0, map };
}

/**
 * The main file with each #include replaced by the lines of its file (and theirs), numbered step, 2 x step ...:
 * compiled in TEXT, a mistake in a file #included shows at its own line.
 */
export function flatImage(program: BuiltinProgram, step: number): TextImage {
  const byName = new Map(program.includes.map(f => [f.name!, f]));
  const lines: Array<{ number: number; bytes: Uint8Array }> = [];
  const map = new Map<number, { file: string; index: number }>();
  const add = (source: SourceFile, depth: number): void => {
    for (const l of source.lines) {
      const inner = l.include !== undefined && depth < 16 ? byName.get(l.include) : undefined;
      if (inner) { add(inner, depth + 1); continue; }
      const number = (lines.length + 1) * step;
      lines.push({ number, bytes: l.bytes });
      map.set(number, { file: source.file, index: l.index });
    }
  };
  add(program.main, 0);
  if (lines.length > 0 && lines[lines.length - 1].number > MAX_LINE_NUMBER) throw tooMany(program.main.file, lines.length, step);
  return { bytes: linesImage(lines), lines: lines.length, first: lines[0]?.number ?? 0, last: lines[lines.length - 1]?.number ?? 0, map };
}

// ---- The RAM disk and TEXT in RAM ----

type Read = (address: number, length: number) => Promise<Uint8Array>;
type Write = (address: number, data: Uint8Array) => Promise<void>;

/** The pointers of the files, TEXT and BASIC (docs/analysis/20_FILES.md §20.1): MEMINS and MEMDEL keep these right. */
export const FILETOP = 0x7ffe, DATTOP = 0x77b9, TXTTOP = 0x7973, TXTEND = 0x7975, BASSTART = 0x79e1, BASEND = 0x79e3, VARBTM = 0x79fc;
/** The step of TEXT's line numbers (10 unless changed). */
export const TXSTEP = 0x78e3;
const MOVED = [FILETOP, DATTOP, TXTTOP, TXTEND, BASSTART, BASEND];
/** A program file of the RAM disk (BASIC's SAVE, TEXT's File Save). */
export const PROGRAM_FILE = 0xfb;
const HEADER = 34;

const word = (b: Uint8Array, i = 0): number => b[i] | b[i + 1] << 8;
const hex = (n: number): string => n.toString(16).toUpperCase().padStart(4, "0") + "h";

export interface RamLayout { fileTop: number; dataTop: number; textTop: number; textEnd: number; basicStart: number; basicEnd: number; variables: number }

export async function ramLayout(read: Read): Promise<RamLayout> {
  const at = async (a: number): Promise<number> => word(await read(a, 2));
  return { fileTop: await at(FILETOP), dataTop: await at(DATTOP), textTop: await at(TXTTOP), textEnd: await at(TXTEND), basicStart: await at(BASSTART), basicEnd: await at(BASEND), variables: await at(VARBTM) };
}

/** Whether the pointers are those of RAM that has been set up (in order, inside RAM). */
function sane(r: RamLayout): boolean {
  return r.fileTop >= 0x100 && r.fileTop < r.dataTop && r.dataTop <= r.textTop && r.textTop < r.textEnd && r.textEnd < r.basicStart && r.basicStart < r.basicEnd && r.basicEnd < r.variables && r.variables <= 0x7800;
}

/** Free bytes, as FRE counts them: [79FCh] − [79E3h] − 1. */
export const freeBytes = (r: RamLayout): number => r.variables - r.basicEnd - 1;

export interface RamFile { readonly address: number; readonly name: Uint8Array; readonly kind: number; readonly length: number }

/** The program files of the RAM disk, from [7FFEh] + [[7FFEh] + 12h], each [+11h] long, to the first that is not FBh. */
export async function programFiles(read: Read): Promise<RamFile[]> {
  const r = await ramLayout(read);
  const files: RamFile[] = [];
  let at = r.fileTop + word(await read(r.fileTop + 0x12, 2));
  while (at < r.dataTop && files.length < 255) {
    const head = await read(at, 0x13);
    const length = word(head, 0x11);
    if (head[0] !== PROGRAM_FILE || length < HEADER) break;
    files.push({ address: at, name: head.subarray(1, 12), kind: head[0], length });
    at += length;
  }
  return files;
}

/**
 * Makes `delta` bytes of room at `at` (a negative delta takes them away from there), moving everything up to the
 * end of BASIC and the pointers at or after it, as MEMINS and MEMDEL do (page 4, C1A8h and C233h).
 */
async function shift(read: Read, write: Write, at: number, delta: number): Promise<void> {
  if (delta === 0) return;
  const r = await ramLayout(read);
  const from = delta > 0 ? at : at - delta;
  if (delta > 0 && r.basicEnd + delta >= r.variables) throw new Error(L(`空きが足りません（${delta} バイト必要、空き ${freeBytes(r)} バイト）。`, `Not enough free memory (${delta} bytes needed, ${freeBytes(r)} free).`));
  const moving = await read(from, r.basicEnd - from + 1);
  await write(from + delta, moving);
  for (const p of MOVED) {
    const v = word(await read(p, 2));
    const now = delta > 0 ? (v >= at ? v + delta : v) : (v >= from ? v + delta : v >= at ? at : v);
    if (now !== v) await write(p, Uint8Array.of(now & 0xff, now >> 8));
  }
}

/** Puts a program file on the RAM disk in place of the one of that name, or after the others: header and lines. */
export async function putFile(read: Read, write: Write, name: Uint8Array, lines: Uint8Array): Promise<{ address: number; replaced: boolean }> {
  const length = HEADER + lines.length;
  if (length > 0xffff) throw new Error(L(`ファイルが大きすぎます: ${nameText(name)}`, `The file is too large: ${nameText(name)}`));
  const old = (await programFiles(read)).find(f => f.name.every((b, i) => b === name[i]));
  let address: number;
  if (old) {
    address = old.address;
    // Room made at the old end, or the old file's tail taken away (what follows it stays).
    await shift(read, write, address + Math.min(old.length, length), length - old.length);
  } else {
    address = (await ramLayout(read)).dataTop;
    await shift(read, write, address, length);
  }
  const head = new Uint8Array(HEADER);
  head[0] = PROGRAM_FILE;
  head.set(name, 1);
  head[0x11] = length & 0xff;
  head[0x12] = length >> 8;
  await write(address, head);
  if (lines.length > 0) await write(address + HEADER, lines);
  return { address, replaced: !!old };
}

/** Puts lines into the TEXT area in place of what is there (between its two FFh marks). */
export async function putText(read: Read, write: Write, lines: Uint8Array): Promise<{ start: number; end: number }> {
  const r = await ramLayout(read);
  const start = r.textTop + 1, old = r.textEnd - start;
  await shift(read, write, start + Math.min(old, lines.length), lines.length - old);
  if (lines.length > 0) await write(start, lines);
  return { start, end: start + lines.length };
}

/** What the files and TEXT will take beyond what is there now; an Error when RAM has not been set up. */
export async function growth(read: Read, files: ReadonlyArray<{ name: Uint8Array; size: number }>, textSize: number): Promise<{ need: number; free: number }> {
  const r = await ramLayout(read);
  if (!sane(r)) throw new Error(L("RAM の中の TEXT や RAM ディスクの場所が分かりません（RAM が初期化されていないようです）。", "The TEXT area and the RAM disk were not found (RAM does not seem to be set up)."));
  const there = await programFiles(read);
  let need = textSize - (r.textEnd - r.textTop - 1);
  for (const f of files) {
    const old = there.find(t => t.name.every((b, i) => b === f.name[i]));
    need += HEADER + f.size - (old?.length ?? 0);
  }
  return { need, free: freeBytes(r) };
}

/** RAM's layout in a line, for the log. */
export function layoutText(r: RamLayout): string {
  return `FILE ${hex(r.fileTop)} DATA ${hex(r.dataTop)} TEXT ${hex(r.textTop)}-${hex(r.textEnd)} BASIC ${hex(r.basicStart)}-${hex(r.basicEnd)}, ${L(`空き ${freeBytes(r)} バイト`, `${freeBytes(r)} bytes free`)}`;
}

// ---- What the C menu shows ----

export type CScreenState = "menu" | "compiling" | "compiled" | "compileError" | "running" | "ended" | "runtimeError";

export interface CScreen {
  readonly state: CScreenState;
  /** The line number shown: the mistake's, or where the program ended. */
  readonly line?: number;
  /** The mistake's message ("syntax error"), or the end ("*EXIT (50)", "*DIVISION BY 0 (30)"). */
  readonly message?: string;
}

/** Lines of 24 characters that run on: joined, with the space the wrap took back when the line was short of 24. */
function joinWrapped(lines: readonly string[]): string {
  let out = "";
  for (const [i, l] of lines.entries()) out += i === 0 ? l : (lines[i - 1].length >= 24 ? "" : " ") + l;
  return out;
}

/**
 * What the screen of the built-in C shows (the text g850dbg reads off the LCD): the C menu, "compiling",
 * "complete !", a mistake "(line) message" under the menu, the end of a run "*EXIT (line)" or an error
 * while running "*MESSAGE (line)" on the last line; anything else is a program running.
 */
export function readCScreen(text: string): CScreen {
  const lines = text.split("\n").map(l => l.replace(/\s+$/, ""));
  if (lines.some(l => l.trim() === "*** C ***")) {
    const at = lines.findIndex(l => /^\(\d+\)/.test(l));
    if (at >= 0) {
      const joined = joinWrapped(lines.slice(at).filter(l => l !== ""));
      const m = /^\((\d+)\)\s*(.*)$/.exec(joined)!;
      return { state: "compileError", line: Number(m[1]), message: m[2].trim() };
    }
    if (lines.some(l => l.trim() === "compiling")) return { state: "compiling" };
    if (lines.some(l => /^complete ?!$/.test(l.trim()))) return { state: "compiled" };
    return { state: "menu" };
  }
  const shown = lines.filter(l => l.trim() !== "");
  for (const n of [1, 2]) {
    if (shown.length < n) break;
    const end = joinWrapped(shown.slice(-n)).trim();
    const m = /^\*([A-Z][A-Z0-9 /]*?) \((\d+)\)$/.exec(end);
    if (m && (n === 1 || !shown[shown.length - 1].startsWith("*"))) return { state: m[1] === "EXIT" ? "ended" : "runtimeError", line: Number(m[2]), message: end };
  }
  return { state: "running" };
}
