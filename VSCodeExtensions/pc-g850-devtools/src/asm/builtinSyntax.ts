// Port of Assembler/src/G850Assembler.Core/BuiltinAssembler.cs: sources for the assembler built into the PC-G850
// (2ndF BASIC, then A), read and assembled as its ROM does, into the same bytes; issues are collected for the editor.
// docs/tools/33_BUILTIN_ASM.md. What was tried on the PC-G850V ROM (in the emulator) and is relied on here:
// - A line is a line number (or none, when no line of the file has one: TEXT's Load numbers them), then a label right
//   after it with ':' (or a name and EQU, without ':'), or blanks and an instruction. ';' starts a comment.
// - Two passes: the first gives each label its address and works out EQU, and ORG and DS to move on, with a name not
//   yet defined taken as 0; the second makes the bytes, from 0100H when there is no ORG. ORG cannot go back. END has no
//   address: the program starts at its first byte.
// - + - * / from left to right, no parentheses, 16-bit values that wrap (/ divides them as signed numbers), 123 0BCH
//   1010B (up to 65535), 'A' and 'AB' (4142H); a string alone in DB is its characters ('' is a quote, up to 32).
// - A label is up to 6 characters of A-Z 0-9 @ ? [ ] _, not a register or condition; only the documented Z80
//   instructions, and ORG EQU DB DEFB DM DEFM DW DEFW DS DEFS END.
import * as path from "node:path";
import { LintIssue, SourceRange } from "../core";
import { L } from "../l10n";
import type { AsmLine, AsmOptions, AsmResult, ListedLine } from "./assembler";
import { InstructionEncoder, MNEMONICS } from "./encoder";
import { AssemblyError, isAfQuote } from "./expression";

export type AsmSyntax = "builtin" | "g850asm" | "sdas";
export type AsmSyntaxSetting = "auto" | AsmSyntax;

export interface SyntaxChoice {
  readonly syntax: AsmSyntax;
  /** Why: the setting, or what in the source told it. */
  readonly reason: string;
}

/** Where the built-in assembler puts the bytes when there is no ORG. */
export const BUILTIN_ORIGIN = 0x0100;
export const MAX_LINE_NUMBER = 65279;
export const BUILTIN_DIRECTIVES: ReadonlySet<string> = new Set(["ORG", "EQU", "DB", "DEFB", "DM", "DEFM", "DW", "DEFW", "DS", "DEFS", "END"]);
const RESERVED = new Set(["A", "B", "C", "D", "E", "H", "L", "I", "R", "AF", "BC", "DE", "HL", "IX", "IY", "SP", "NZ", "Z", "NC", "PO", "PE", "P", "M"]);
const MARKER = /^\s*\d*\s*;\s*syntax\s*[:=]\s*(builtin|g850asm|sdas)\b/i;
/**
 * What only SDCC's sdasz80 has (src/asm/sdasSyntax.ts): its directives that g850asm does not take (.area, .module,
 * .globl, .ascii ...), a label with "::" or a reusable one ("1$:"), or an index register with the displacement in
 * front ("2(ix)").
 */
const SDAS_DIRECTIVE = /^\s*(?:(?:[A-Za-z_.$][\w.$]*::?|\d+\$:)\s*)*\.(?:area|module|globl|ascii|asciz|ascis|str|strz|strs|blkb|blkw|fcb|fdb|rmb|rmw|bndry|even|odd|allow_undocumented|macro|rept|irp|irpc|if|ifdef|ifndef|ifeq|ifne|ifgt|iflt|ifge|ifle|iif|title|sbttl|list|nlist|page|local|gblequ|lclequ|radix|z80|hd64|optsdcc|nval|setdp|msg|error|enabl|dsabl|bank|define|undefine|3byte|4byte|quad)\b(?!\s*:)/i;
const SDAS_LABEL = /^\s*(?:[A-Za-z_.$][\w.$]*::|\d+\$:)/;
// Not an instruction before "(IX)": JP (IX), LD (IX),A and INC (IY) are g850asm's too.
const SDAS_INDEX = /[\s,][-+~<>]?(?!(?:jp|ld|inc|dec|add|adc|sub|sbc|and|or|xor|cp|rl|rlc|rr|rrc|sla|sra|sll|srl)\s*\()[\w$.]+\s*\(\s*i[xy]\s*\)/i;
/** Whether a line (its comment taken off) is written the sdasz80 way. */
export function sdasLine(line: string): boolean {
  const code = line.replace(/;.*$/, "");
  return SDAS_DIRECTIVE.test(code) || SDAS_LABEL.test(code) || SDAS_INDEX.test(code);
}

const splitLines = (text: string): string[] => {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
};
const blank = (line: string): boolean => line.replace(/[ \t\u001a]/g, "") === "";
const machine = (text: string): string => L(`（本体: ${text}）`, ` (the machine: ${text})`);

/**
 * Which syntax a source is in when the setting is "auto" (docs/tools/33_BUILTIN_ASM.md, 34_SDAS.md): a comment
 * "; syntax: builtin" (or "g850asm", "sdas") says it; otherwise a source whose every line that is not blank starts with
 * a line number is for the built-in assembler; a file named *.s, or one with a line only sdasz80 takes (sdasLine), is for
 * sdasz80; else g850asm's.
 */
export function detectSyntax(text: string, file?: string): SyntaxChoice {
  let any = false, numbered = true, sdas: string | undefined;
  for (const line of splitLines(text)) {
    const m = MARKER.exec(line);
    if (m) return { syntax: m[1].toLowerCase() as AsmSyntax, reason: L(`コメント「; syntax: ${m[1].toLowerCase()}」`, `the comment "; syntax: ${m[1].toLowerCase()}"`) };
    if (blank(line)) continue;
    any = true;
    if (!/^[0-9]/.test(line)) numbered = false;
    if (sdas === undefined && sdasLine(line)) sdas = line.trim().replace(/\s+/g, " ");
  }
  if (!(any && numbered) && file !== undefined && /\.s$/i.test(file)) return { syntax: "sdas", reason: L("拡張子が .s", "the file is named *.s") };
  if (!(any && numbered) && sdas !== undefined) return { syntax: "sdas", reason: L(`sdasz80 の書き方の行がある（${sdas}）`, `a line is written the sdasz80 way (${sdas})`) };
  return any && numbered ? { syntax: "builtin", reason: L("どの行も行番号で始まる", "every line starts with a line number") } : { syntax: "g850asm", reason: L("内蔵アセンブラと決める手掛かりがない", "nothing tells the built-in assembler") };
}

/** The syntax of a source: the setting when it names one, else detectSyntax (with the file's name when it is known). */
export function chooseSyntax(text: string, setting?: string, file?: string): SyntaxChoice {
  if (setting === "builtin" || setting === "g850asm" || setting === "sdas") return { syntax: setting, reason: L(`設定（${setting}）`, `the setting (${setting})`) };
  return detectSyntax(text, file);
}

/** A line of a source for the built-in assembler: 0-based line, its line number if written, and the text after it. */
export interface BuiltinLine {
  readonly index: number;
  readonly number?: number;
  /** The text after the line number (the whole line without one). */
  readonly body: string;
  /** Where the body starts in the line. */
  readonly column: number;
}

/**
 * The lines that are not blank, with their line numbers taken off when every one of them has one (`numbered`).
 * Mistakes in the numbers (not 1 to 65279, not rising) are in `issues`.
 */
export function builtinLines(text: string): { lines: BuiltinLine[]; numbered: boolean; issues: LintIssue[] } {
  const all = splitLines(text).map(l => l.replace(/\u001a+$/, ""));
  const present = all.map((t, index) => ({ t, index })).filter(l => !blank(l.t));
  const numbered = present.length > 0 && present.every(l => /^[0-9]/.test(l.t));
  const issues: LintIssue[] = [];
  let last = 0;
  const lines = present.map(({ t, index }): BuiltinLine => {
    if (!numbered) return { index, body: t, column: 0 };
    const digits = /^[0-9]+/.exec(t)![0];
    const number = Number(digits);
    const range: SourceRange = { line: index, start: 0, end: digits.length };
    if (digits.length > 5 || number < 1 || number > MAX_LINE_NUMBER) issues.push({ code: "ASM082", severity: "error", range, message: L(`行番号は 1〜${MAX_LINE_NUMBER} です。`, `A line number is 1 to ${MAX_LINE_NUMBER}.`) + machine("LINE NO. ERROR") });
    else if (number <= last) issues.push({ code: "ASM082", severity: "error", range, message: L(`行番号は増えていかなければなりません（${last} の次に ${number}）。`, `The line numbers must rise: ${number} comes after ${last}.`) });
    else last = number;
    return { index, number, body: t.slice(digits.length), column: digits.length };
  });
  return { lines, numbered, issues };
}

// ---- Expressions ----

const nameStart = (c: string): boolean => /^[A-Za-z@?[\]_]$/.test(c);
const namePart = (c: string): boolean => /^[A-Za-z0-9@?[\]_]$/.test(c);
export const BUILTIN_NAME = /^[A-Za-z@?[\]_][A-Za-z0-9@?[\]_]*$/;

/** A string 'AB' at s[at] ('' is a quote), as the machine's character codes, and where it ends. */
export function readString(s: string, at: number): { text: string; end: number } {
  let text = "";
  for (let i = at + 1; i < s.length; i++) {
    const c = s[i];
    if (c === "'") {
      if (s[i + 1] === "'") { text += "'"; i++; continue; }
      return { text, end: i + 1 };
    }
    const code = c.charCodeAt(0);
    if (code <= 0x7f) text += c;
    else if (code >= 0xff61 && code <= 0xff9f) text += String.fromCharCode(code - 0xff61 + 0xa1);
    else throw new AssemblyError(L(`'${c}' は PC-G850 の文字ではありません。`, `'${c}' is not a character of the PC-G850.`), "ASM040");
  }
  throw new AssemblyError(L("文字列が ' で閉じていません。", "The string is not closed with '.") + machine("FORMAT ERROR (6)"), "ASM010");
}

/** An expression of the built-in assembler: left to right, 16 bits. `symbol` gets names in capitals. */
export function evaluateBuiltin(text: string, symbol: (name: string) => number): number {
  let pos = 0;
  const space = (): void => { while (pos < text.length && (text[pos] === " " || text[pos] === "\t")) pos++; };
  const term = (): number => {
    space();
    if (pos >= text.length) throw new AssemblyError(L("値がありません。", "Value expected.") + machine("QUESTIONABLE OPERAND (6)"), "ASM010");
    const c = text[pos];
    if (c === "+" || c === "-") { pos++; const v = term(); return c === "-" ? -v & 0xffff : v; }
    if (c === "'") {
      const s = readString(text, pos);
      pos = s.end;
      if (s.text.length > 2) throw new AssemblyError(L("値にする文字は 2 文字までです。文字列は DB に 1 つだけ書きます。", "A value is up to 2 characters: write a string alone in DB.") + machine("QUESTIONABLE OPERAND (4)"), "ASM040");
      return s.text.length === 0 ? 0 : s.text.length === 1 ? s.text.charCodeAt(0) : s.text.charCodeAt(0) << 8 | s.text.charCodeAt(1);
    }
    if (/[0-9]/.test(c)) {
      const start = pos;
      while (pos < text.length && /[A-Za-z0-9]/.test(text[pos])) pos++;
      const raw = text.slice(start, pos), u = raw.toUpperCase();
      let digits: string | undefined, radix = 10;
      if (/^[0-9A-F]+H$/.test(u)) { digits = u.slice(0, -1); radix = 16; }
      else if (/^[01]+B$/.test(u)) { digits = u.slice(0, -1); radix = 2; }
      else if (/^[0-9]+$/.test(u)) digits = u;
      if (digits === undefined) throw new AssemblyError(L(`内蔵アセンブラの数ではありません: ${raw}（123、0BCH、1010B の形）`, `Not a number of the built-in assembler: ${raw} (123, 0BCH or 1010B)`) + machine("QUESTIONABLE OPERAND (6)"), "ASM010");
      const n = parseInt(digits, radix);
      if (n > 0xffff) throw new AssemblyError(L(`65535 を超える数です: ${raw}`, `A number above 65535: ${raw}`) + machine("QUESTIONABLE OPERAND (6)"), "ASM040");
      return n;
    }
    if (nameStart(c)) {
      const start = pos;
      while (pos < text.length && namePart(text[pos])) pos++;
      return symbol(text.slice(start, pos).toUpperCase()) & 0xffff;
    }
    throw new AssemblyError(L(`内蔵アセンブラの値ではありません: ${text.slice(pos)}（$、&H、0x、"…"、#、括弧は使えません）`, `Not a value of the built-in assembler: ${text.slice(pos)} (no $, &H, 0x, "...", # or parentheses)`) + machine("QUESTIONABLE OPERAND (6)"), "ASM010");
  };
  let value = term();
  for (;;) {
    space();
    if (pos >= text.length) return value;
    const op = text[pos];
    if (!"+-*/".includes(op)) throw new AssemblyError(L(`内蔵アセンブラの演算子ではありません: ${text.slice(pos)}（+ - * / だけ）`, `Not an operator of the built-in assembler: ${text.slice(pos)} (it has + - * / only)`) + machine("FORMAT ERROR (1)"), "ASM010");
    pos++;
    const right = term();
    if (op === "+") value = value + right;
    else if (op === "-") value = value - right;
    else if (op === "*") value = Math.imul(value, right);
    else {
      const a = value << 16 >> 16, b = right << 16 >> 16;
      if (b === 0) throw new AssemblyError(L("0 で割っています。", "Division by zero.") + machine("QUESTIONABLE OPERAND (5)"), "ASM040");
      value = Math.trunc(a / b);
    }
    value &= 0xffff;
  }
}

// ---- Statements ----

interface Place { readonly line: number; readonly start: number; readonly end: number }
interface Statement {
  readonly index: number;
  readonly text: string;
  readonly label?: string;
  /** The label as written. */
  readonly written?: string;
  readonly op: string;
  readonly args: readonly string[];
  /** Where each operand starts in the line. */
  readonly argColumns: readonly number[];
  readonly whole: Place;
  readonly labelAt: Place;
  readonly opAt: Place;
  readonly argsAt: Place;
}

/** The part before a ';' comment (not one in a string; the quote of AF' opens none). */
function code(s: string): string {
  for (let i = 0; i < s.length; i++) {
    if (s[i] === ";") return s.slice(0, i);
    if (s[i] === "'" && !isAfQuote(s, i)) i = readString(s, i).end - 1;
  }
  return s;
}

/** The operands, split at the commas outside strings, with where each starts. */
function split(s: string, column: number): { args: string[]; columns: number[] } {
  if (s.trim() === "") return { args: [], columns: [] };
  const args: string[] = [], columns: number[] = [];
  let start = 0;
  const push = (end: number): void => {
    const raw = s.slice(start, end), lead = raw.length - raw.trimStart().length;
    args.push(raw.trim());
    columns.push(column + start + lead);
  };
  for (let i = 0; i < s.length; i++) {
    if (s[i] === ",") { push(i); start = i + 1; }
    else if (s[i] === "'" && !isAfQuote(s, i)) i = readString(s, i).end - 1;
  }
  push(s.length);
  if (args.some(a => a === "")) throw new AssemblyError(L("オペランドが抜けています。", "An operand is missing.") + machine("FORMAT ERROR (1)"), "ASM010");
  return { args, columns };
}

/** Why a name cannot be a label of the built-in assembler, or undefined. */
export function labelProblem(name: string): string | undefined {
  if (!BUILTIN_NAME.test(name)) return L(`内蔵アセンブラのラベルにできません: ${name}（A〜Z、0〜9、@ ? [ ] _。数字で始めない）`, `Not a label of the built-in assembler: ${name} (A-Z, 0-9, @ ? [ ] _, not starting with a digit)`) + machine("FORMAT ERROR (4)");
  if (name.length > 6) return L(`内蔵アセンブラのラベルは 6 文字までです: ${name}`, `A label of the built-in assembler is up to 6 characters: ${name}`) + machine("FORMAT ERROR (5)");
  if (RESERVED.has(name.toUpperCase())) return L(`レジスタや条件の名前はラベルにできません: ${name}`, `The name of a register or condition is not a label: ${name}`) + machine("FORMAT ERROR (4)");
  return undefined;
}

class LineError extends AssemblyError {
  constructor(message: string, readonly at: Place, code = "ASM080") { super(message, code); }
}

function parse(l: BuiltinLine, raw: string): { statement?: Statement; error?: LineError } {
  const at = (start: number, end: number): Place => ({ line: l.index, start: l.column + start, end: l.column + Math.max(end, start + 1) });
  let body: string;
  try { body = code(l.body).replace(/[ \t]+$/, ""); } catch (e) { return { error: new LineError((e as Error).message, at(0, l.body.length), "ASM010") }; }
  if (body.trim() === "") return {};
  let label: string | undefined, written: string | undefined, colon = false, rest = body, restColumn = 0, labelAt = at(0, 0);
  if (body[0] !== " " && body[0] !== "\t") {
    let j = 0;
    while (j < body.length && !" \t:".includes(body[j])) j++;
    const name = body.slice(0, j);
    let k = j;
    while (k < body.length && (body[k] === " " || body[k] === "\t")) k++;
    labelAt = at(0, j);
    if (body[k] === ":") { colon = true; rest = body.slice(k + 1); restColumn = k + 1; }
    else {
      rest = body.slice(k); restColumn = k;
      if (!/^EQU(?:[ \t]|$)/i.test(rest)) return { error: new LineError(L(`ラベルの後ろには ':' が、命令の前には空白が要ります: ${name}`, `A label needs ':' after it, and an instruction a blank before it: ${name}`) + machine("FORMAT ERROR (4)"), labelAt) };
    }
    const problem = labelProblem(name);
    if (problem) return { error: new LineError(problem, labelAt) };
    label = name.toUpperCase();
    written = name;
  }
  const lead = rest.length - rest.replace(/^[ \t]+/, "").length;
  rest = rest.slice(lead);
  restColumn += lead;
  rest = rest.replace(/[ \t]+$/, "");
  const whole = at(0, body.length);
  const base = { index: l.index, text: raw, label, written, whole, labelAt };
  if (rest === "") return { statement: { ...base, op: "", args: [], argColumns: [], opAt: at(restColumn, restColumn), argsAt: at(restColumn, restColumn) } };
  let end = 0;
  while (end < rest.length && rest[end] !== " " && rest[end] !== "\t") end++;
  const op = rest.slice(0, end).toUpperCase();
  const opAt = at(restColumn, restColumn + end);
  const argsAt = at(restColumn + end + (rest.slice(end).length - rest.slice(end).trimStart().length), body.length);
  const keepLabel = (error: LineError): { statement?: Statement; error: LineError } =>
    ({ error, ...(label !== undefined ? { statement: { ...base, op: "", args: [], argColumns: [], opAt, argsAt } } : {}) });
  let args: string[], columns: number[];
  try { ({ args, columns } = split(rest.slice(end), l.column + restColumn + end)); } catch (e) { return keepLabel(new LineError((e as Error).message, argsAt, "ASM010")); }
  if (!BUILTIN_DIRECTIVES.has(op) && (!MNEMONICS.has(op) || op === "SLL" || op === "SL1"))
    return keepLabel(new LineError(L(`内蔵アセンブラの命令や疑似命令ではありません: ${op}`, `Not an instruction or directive of the built-in assembler: ${op}`) + machine("OPECODE ERROR"), opAt, "ASM020"));
  if (op === "EQU" && (label === undefined || colon)) return { error: new LineError(L("EQU の前には ':' なしで名前を書きます。", "EQU needs a name in front, without ':'.") + machine("FORMAT ERROR (4)"), label === undefined ? opAt : labelAt) };
  if ((op === "ORG" || op === "END") && label !== undefined) return { error: new LineError(L(`${op} にはラベルを付けられません。`, `${op} cannot have a label.`) + machine("FORMAT ERROR (4)"), labelAt) };
  if (["EQU", "ORG", "DS", "DEFS"].includes(op) && args.length !== 1) return keepLabel(new LineError(L(`${op} のオペランドは 1 つです。`, `${op} takes one operand.`) + machine(`FORMAT ERROR (${args.length === 0 ? 3 : 1})`), args.length === 0 ? opAt : argsAt));
  if (op === "END" && args.length !== 0) return { error: new LineError(L("内蔵アセンブラの END には番地を書けません。プログラムは最初のバイトから動きます。", "END takes no address in the built-in assembler: the program starts at its first byte.") + machine("FORMAT ERROR (3)"), argsAt) };
  if (["DB", "DEFB", "DM", "DEFM", "DW", "DEFW"].includes(op) && args.length === 0) return keepLabel(new LineError(L(`${op} にはデータが要ります。`, `${op} needs data.`) + machine("FORMAT ERROR (3)"), opAt));
  return { statement: { ...base, op, args, argColumns: columns, opAt, argsAt } };
}

const loneString = (arg: string): boolean => /^'(?:[^']|'')+'$/.test(arg);

/** The bytes of DB, DW or an instruction at pc (strict: with the names' final values, and its checks). */
function bytesOf(s: Statement, pc: number, symbol: (name: string) => number, strict: boolean): Uint8Array {
  const value = (e: string): number => evaluateBuiltin(e, symbol);
  switch (s.op) {
    case "DB": case "DEFB": case "DM": case "DEFM": {
      const out: number[] = [];
      for (const arg of s.args) {
        if (loneString(arg)) {
          const text = readString(arg, 0).text;
          if (text.length > 32) throw new AssemblyError(L("文字列は 32 文字までです。", "A string is up to 32 characters.") + machine("QUESTIONABLE OPERAND (4)"), "ASM040");
          for (const c of text) out.push(c.charCodeAt(0));
        } else out.push(value(arg) & 0xff);
      }
      return Uint8Array.from(out);
    }
    case "DW": case "DEFW":
      return Uint8Array.from(s.args.flatMap(a => { const v = value(a); return [v & 0xff, v >> 8 & 0xff]; }));
    default:
      return Uint8Array.from(new InstructionEncoder(e => BigInt(value(e)), pc, strict, true).encode(s.op, s.args));
  }
}

/** Assembles a source written for the built-in assembler (assemble() comes here for the syntax "builtin"). */
export function assembleBuiltin(source: string, options: AsmOptions = {}): AsmResult {
  const file = options.filePath ? path.resolve(options.filePath) : "<input>";
  const { lines, issues } = builtinLines(source);
  const raw = splitLines(source);
  const statements: Statement[] = [];
  const range = (p: Place): SourceRange => ({ line: p.line, start: p.start, end: Math.max(p.start + 1, p.end) });
  const error = (p: Place, message: string, code = "ASM080", severity: "error" | "warning" = "error"): void => { issues.push({ code, message, severity, range: range(p) }); };
  for (const l of lines) {
    const { statement, error: e } = parse(l, raw[l.index]);
    if (e) error(e.at, e.message, e.code);
    if (statement) {
      statements.push(statement);
      if (statement.op === "END") break;
    }
  }

  // First pass: the labels' addresses, and EQU, ORG and DS with the names defined so far (others are 0).
  const symbols = new Map<string, number>();
  const names = new Map<string, string>();
  const failed = new Set<Statement>(), twice = new Set<Statement>();
  let pc = BUILTIN_ORIGIN;
  for (const s of statements) {
    let forward: string | undefined;
    const early = (e: string): number => evaluateBuiltin(e, name => {
      const v = symbols.get(name);
      if (v !== undefined) return v;
      forward ??= name;
      return 0;
    });
    try {
      if (s.label !== undefined) {
        if (symbols.has(s.label)) {
          error(s.labelAt, L(`ラベル ${s.written} が 2 回決められています。`, `The label ${s.written} is defined twice.`) + machine("MULTI DEFINE SYMBOL"), "ASM030");
          twice.add(s);
        } else {
          symbols.set(s.label, s.op === "EQU" ? 0 : pc);
          names.set(s.label, s.written!);
        }
      }
      if (twice.has(s) && s.op === "EQU") continue;
      switch (s.op) {
        case "EQU": symbols.set(s.label!, early(s.args[0])); break;
        case "ORG": pc = early(s.args[0]); break;
        case "DS": case "DEFS": pc += early(s.args[0]); break;
        case "": case "END": break;
        default:
          // As on the machine (and in g850asm), a value that fails here with the names not yet defined as 0 is an error.
          pc += bytesOf(s, pc, () => 0, false).length;
      }
      if (forward !== undefined && ["EQU", "ORG", "DS", "DEFS"].includes(s.op)) {
        const m = new RegExp(`(?<![A-Za-z0-9@?[\\]_])${forward.replace(/[[\]?]/g, "\\$&")}(?![A-Za-z0-9@?[\\]_])`, "i").exec(s.text.slice(s.argsAt.start));
        const at = m ? { line: s.whole.line, start: s.argsAt.start + m.index, end: s.argsAt.start + m.index + forward.length } : s.argsAt;
        error(at, L(`${forward} はこの後ろで決まります。本体の内蔵アセンブラはここでは 0 として計算します（EQU、ORG、DS は 1 回目の読みで決まるため）。`, `${forward} is defined further on: the built-in assembler takes it as 0 here (EQU, ORG and DS are worked out on its first pass).`), "ASM081", "warning");
      }
    } catch (e) {
      if (!(e instanceof AssemblyError)) throw e;
      error(s.argsAt.end > s.argsAt.start ? s.argsAt : s.whole, e.message, e.code);
      failed.add(s);
    }
  }

  // Second pass: the bytes.
  pc = BUILTIN_ORIGIN;
  const listing: Array<{ s: Statement; address: number; data: Uint8Array }> = [];
  for (const s of statements) {
    let address = pc, data: Uint8Array = new Uint8Array(0);
    const final = (name: string): number => {
      const v = symbols.get(name);
      if (v === undefined) throw new AssemblyError(`Undefined:${name}`, "ASM031");
      return v;
    };
    try {
      switch (s.op) {
        case "ORG": {
          if (failed.has(s)) break;
          const to = evaluateBuiltin(s.args[0], final);
          if (to < pc) throw new AssemblyError(L(`ORG は戻れません: ${hex(to)} は ${hex(pc)} より前です。`, `ORG cannot go back: ${hex(to)} is before ${hex(pc)}.`) + machine("QUESTIONABLE OPERAND (3)"), "ASM040");
          pc = address = to;
          break;
        }
        case "DS": case "DEFS": if (!failed.has(s)) data = new Uint8Array(evaluateBuiltin(s.args[0], final)); break;
        case "": case "EQU": case "END": break;
        default: data = bytesOf(s, pc, final, true);
      }
      if (pc + data.length > 0x10000) throw new AssemblyError(L("出力が 16 ビットアドレス空間（FFFFh）を超えています。", "The output goes beyond the 16-bit address space (FFFFh)."), "ASM050");
    } catch (e) {
      if (!(e instanceof AssemblyError)) throw e;
      data = new Uint8Array(0);
      const undefinedName = /^Undefined:(.+)$/.exec(e.message);
      if (undefinedName) {
        const name = undefinedName[1];
        let at: Place = s.argsAt;
        const m = new RegExp(`(?<![A-Za-z0-9@?[\\]_])${name.replace(/[[\]?]/g, "\\$&")}(?![A-Za-z0-9@?[\\]_])`, "i").exec(s.text.slice(s.argsAt.start));
        if (m) at = { line: s.whole.line, start: s.argsAt.start + m.index, end: s.argsAt.start + m.index + name.length };
        error(at, L(`未定義のシンボル ${name} です。`, `Undefined symbol ${name}.`) + machine("UNDEFINED SYMBOL"), "ASM031");
      } else if (!failed.has(s)) error(s.argsAt.end > s.argsAt.start ? s.argsAt : s.whole, e.message, e.code);
    }
    listing.push({ s, address, data });
    pc += data.length;
  }

  const emitted = listing.filter(x => x.data.length > 0);
  const origin = emitted.length > 0 ? emitted[0].address : Math.min(pc, 0xffff);
  const end = emitted.length > 0 ? emitted[emitted.length - 1].address + emitted[emitted.length - 1].data.length : origin;
  const binary = new Uint8Array(end - origin).fill(options.fill ?? 0);
  for (const x of emitted) binary.set(x.data, x.address - origin);
  issues.sort((a, b) => a.range.line - b.range.line || a.range.start - b.range.start);
  const asmLines: AsmLine[] = emitted.map(x => ({ file, line: x.s.index, address: x.address, length: x.data.length, code: !BUILTIN_DIRECTIVES.has(x.s.op) }));
  const labels = new Map<string, number>();
  for (const s of statements) if (s.label !== undefined && s.op !== "EQU" && !twice.has(s) && symbols.has(s.label)) labels.set(s.label, symbols.get(s.label)!);
  const listed: ListedLine[] = listing.map(x => ({ file, line: x.s.index, address: x.address, data: x.data }));
  return {
    issues, origin, binary, symbols: new Map([...symbols].map(([k, v]) => [k, BigInt(v)])), lines: asmLines, labels, listing: listed, names,
    inputFiles: [file], run: emitted.length > 0 ? origin : undefined, syntax: "builtin"
  };
}

const hex = (n: number): string => n.toString(16).toUpperCase().padStart(4, "0") + "H";
