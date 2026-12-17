// Sources for SDCC's assembler sdasz80, read and assembled into the same bytes in the editor, so that their mistakes
// are shown while they are typed (assemble() comes here for the syntax "sdas"). docs/tools/34_SDAS.md,
// docs/design/14_SDAS.md. What was tried with SDCC 4.6.0 (sdas V05.50) and is relied on here:
// - An immediate value has '#' (ld a,#1; ld a,1 is a mistake); JP, CALL, JR and DJNZ take the address without it;
//   RST, IM and the bit of BIT, SET, RES take either. (nn) is memory or a port. An index is "d(ix)" or "(ix+d)".
// - Numbers: 123, 0x1F, 0h1F, 0b101, 0o17, 0q17, 0d10; 'A (or 'A') is a character, "AB (or "AB") two (A the low byte).
//   '.' is where the line is. Unary + - ~ < (low byte) > (high byte); * / % before + - before << >> before & before ^
//   before |, as in C; ( ) group.
// - Symbols tell capitals from small letters; instructions, registers and directives do not. "name:" is a label of
//   the module, "name::" a global one, "1$:" one that can be used again after the next label. "x = 1", "x == 1",
//   "x =: 1" and "x .equ 1" assign, and can assign again.
// - .area: _CODE is first (the linker puts it at 0100h with -b _CODE=0x100), the other areas follow in the order they
//   are first named; an area with (ABS) is where its .org puts it, and .org is a mistake elsewhere.
// - A value too large for a byte or a word is cut to it with no mistake (the editor warns); JR and DJNZ too far are mistakes.
// - IXH IXL IYH IYL, SLL and the other undocumented instructions are mistakes unless .allow_undocumented comes first.
// - Macros (.macro/.endm, called by name in any capitals), .rept, .irp, .irpc, .if (and .ifne .ifeq .ifgt .iflt
//   .ifge .ifle .ifdef .ifndef .ifb .ifnb), .else, .endif, .iif.
import * as path from "node:path";
import { IncludeStep, LintIssue, Severity, SourceRange } from "../core";
import { L } from "../l10n";
import type { AsmLine, AsmOptions, AsmResult, ListedLine } from "./assembler";
import { InstructionEncoder, MNEMONICS } from "./encoder";
import { AssemblyError } from "./expression";

/** sdasz80's directives the editor knows: what they do (completion and hover). */
export const SDAS_DIRECTIVES: ReadonlyMap<string, readonly [string, string]> = new Map<string, readonly [string, string]>([
  [".area", ["区域（エリア）を選ぶ。.area _CODE、.area _DATA、.area 名前 (ABS)", "Selects an area: .area _CODE, .area _DATA, .area NAME (ABS)"]],
  [".module", ["モジュールの名前", "The module's name"]],
  [".globl", ["ほかのモジュールと共有する名前", "Names shared with other modules"]],
  [".include", ["ファイルを読み込む。.include \"file.inc\"", "Reads a file: .include \"file.inc\""]],
  [".org", ["(ABS) の区域で、置く番地を決める", "In an (ABS) area, where the next bytes go"]],
  [".db", ["バイトを並べる（.byte、.fcb も同じ）", "Bytes (.byte, .fcb too)"]],
  [".byte", ["バイトを並べる", "Bytes"]],
  [".fcb", ["バイトを並べる", "Bytes"]],
  [".dw", ["ワード（2 バイト、下位から）を並べる（.word、.fdb も同じ）", "Words, low byte first (.word, .fdb too)"]],
  [".word", ["ワードを並べる", "Words"]],
  [".fdb", ["ワードを並べる", "Words"]],
  [".ds", ["バイトを取っておく（.blkb、.rmb も同じ）", "Reserves bytes (.blkb, .rmb too)"]],
  [".blkb", ["バイトを取っておく", "Reserves bytes"]],
  [".rmb", ["バイトを取っておく", "Reserves bytes"]],
  [".blkw", ["ワードを取っておく", "Reserves words"]],
  [".ascii", ["文字列。\"...\" か /.../ のように同じ文字で囲む（.str も同じ）", "A string between two of the same character (.str too)"]],
  [".str", ["文字列", "A string"]],
  [".asciz", ["文字列の後ろに 0 を付ける（.strz も同じ）", "A string with a 0 after it (.strz too)"]],
  [".strz", ["文字列の後ろに 0 を付ける", "A string with a 0 after it"]],
  [".ascis", ["文字列の最後の文字の最上位ビットを立てる（.strs も同じ）", "A string with the top bit of its last character set (.strs too)"]],
  [".strs", ["文字列の最後の文字の最上位ビットを立てる", "A string with the top bit of its last character set"]],
  [".even", ["番地を偶数にそろえる", "Aligns to an even address"]],
  [".odd", ["番地を奇数にそろえる", "Aligns to an odd address"]],
  [".bndry", ["番地を n の倍数にそろえる", "Aligns to a multiple of n"]],
  [".equ", ["名前に値を付ける（名前 = 値 と同じ）", "Gives a name a value (as NAME = value)"]],
  [".gblequ", ["名前に値を付けて共有する（名前 == 値）", "Gives a shared name a value (NAME == value)"]],
  [".lclequ", ["名前に値を付ける（名前 =: 値）", "Gives a name a value (NAME =: value)"]],
  [".macro", ["マクロを決める。.macro 名前 引数,... から .endm まで", "Defines a macro: .macro NAME args ... .endm"]],
  [".endm", ["マクロ、.rept、.irp の終わり", "Ends a macro, .rept, .irp"]],
  [".mexit", ["マクロを途中で抜ける", "Leaves a macro"]],
  [".rept", ["n 回くり返す（.endm まで）", "Repeats n times (up to .endm)"]],
  [".irp", ["値を 1 つずつ入れてくり返す。.irp 名前,値,...", "Repeats for each value: .irp NAME,value,..."]],
  [".irpc", ["文字を 1 つずつ入れてくり返す。.irpc 名前,文字列", "Repeats for each character: .irpc NAME,chars"]],
  [".if", ["値が 0 でなければ組む（.else、.endif まで）", "Assembles when the value is not 0 (to .else, .endif)"]],
  [".ifne", ["値が 0 でなければ組む", "When the value is not 0"]],
  [".ifeq", ["値が 0 なら組む", "When the value is 0"]],
  [".ifgt", ["値が 0 より大きければ組む", "When the value is above 0"]],
  [".iflt", ["値が 0 より小さければ組む", "When the value is below 0"]],
  [".ifge", ["値が 0 以上なら組む", "When the value is 0 or above"]],
  [".ifle", ["値が 0 以下なら組む", "When the value is 0 or below"]],
  [".ifdef", ["名前が決まっていれば組む", "When the name is defined"]],
  [".ifndef", ["名前が決まっていなければ組む", "When the name is not defined"]],
  [".ifb", ["引数が空なら組む（マクロの中で）", "When the argument is blank (in a macro)"]],
  [".ifnb", ["引数が空でなければ組む（マクロの中で）", "When the argument is not blank (in a macro)"]],
  [".else", ["条件が合わなかったときに組む", "Assembles when the condition did not hold"]],
  [".endif", ["条件の終わり", "Ends a condition"]],
  [".iif", ["1 行の条件。.iif 値, 文", "A condition on one line: .iif value, statement"]],
  [".allow_undocumented", ["IXH、SLL などの隠し命令を使えるようにする", "Allows the undocumented instructions (IXH, SLL ...)"]],
  [".z80", ["Z80 の命令で組む", "Assembles Z80 instructions"]],
  [".title", ["リストの題", "The listing's title"]],
  [".sbttl", ["リストの副題", "The listing's subtitle"]],
  [".list", ["リストに出す", "Lists"]],
  [".nlist", ["リストに出さない", "Does not list"]],
  [".page", ["リストの頁を変える", "A new listing page"]],
  [".optsdcc", ["SDCC の指定（組む中身は変わらない）", "SDCC's options (changes no bytes)"]],
  [".local", ["マクロの中だけの名前", "Names only in a macro"]],
  [".error", ["エラーにする", "Makes a mistake"]],
  [".msg", ["メッセージを出す", "Writes a message"]]
]);

const IGNORED = new Set([".module", ".title", ".sbttl", ".list", ".nlist", ".page", ".optsdcc", ".z80", ".local", ".msg", ".globl"]);
const OTHER_CPUS = new Set([".hd64", ".z180", ".ez80", ".zxn", ".r800", ".r2k", ".r3ka", ".tlcs90"]);
/** The directives sdasz80 has that the editor does not follow: what comes after them may be checked wrongly. */
const NOT_FOLLOWED = new Set([".radix", ".incbin", ".setdp", ".nval", ".enabl", ".dsabl", ".bank", ".define", ".undefine", ".3byte", ".4byte", ".quad", ".narg", ".nchr", ".ntyp", ".lohi", ".hilo", ".mdelete", ".ifidn", ".ifdif", ".ifsame", ".iftf", ".ift", ".iff", ".msub"]);
const COND = new Set([".if", ".ifne", ".ifeq", ".ifgt", ".iflt", ".ifge", ".ifle", ".ifdef", ".ifndef", ".ifb", ".ifnb"]);
const REGISTERS = new Set(["A", "B", "C", "D", "E", "H", "L", "I", "R", "AF", "AF'", "BC", "DE", "HL", "SP", "IX", "IY", "IXH", "IXL", "IYH", "IYL", "F"]);
const CONDITIONS = new Set(["NZ", "Z", "NC", "C", "PO", "PE", "P", "M"]);
const UNDOCUMENTED_REGS = new Set(["IXH", "IXL", "IYH", "IYL"]);
const SYMBOL = /^[A-Za-z_.$][\w.$]*$/;
const TEMP = /^\d+\$$/;

const splitLines = (text: string): string[] => {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
};

// ---- Expressions ----

class Unresolved extends Error {}

/** sdasz80's expression: its value as a 32-bit signed number. `symbol` gives a name's value (or throws). */
export function evaluateSdas(text: string, symbol: (name: string) => number, here: number): number {
  let i = 0;
  const s = text;
  const space = (): void => { while (i < s.length && /\s/.test(s[i])) i += 1; };
  const fail = (ja: string, en: string): never => { throw new AssemblyError(L(ja, en), "ASM010"); };
  const primary = (): number => {
    space();
    if (i >= s.length) return fail("式がありません。", "An expression is missing.");
    const c = s[i];
    if (c === "(") {
      i += 1;
      const v = binary(0);
      space();
      if (s[i] !== ")") fail("')' がありません。", "Missing ')'.");
      i += 1;
      return v;
    }
    if (c === "-") { i += 1; return -primary() | 0; }
    if (c === "+") { i += 1; return primary(); }
    if (c === "~") { i += 1; return ~primary(); }
    if (c === "<") { i += 1; return primary() & 0xff; }
    if (c === ">") { i += 1; return (primary() >> 8) & 0xff; }
    if (c === "'") {
      if (i + 1 >= s.length) fail("' の後に文字がありません。", "No character after '.");
      const v = s.charCodeAt(i + 1) & 0xff;
      i += 2;
      if (s[i] === "'") i += 1;
      return v;
    }
    if (c === "\"") {
      if (i + 2 >= s.length) fail("\" の後に 2 文字がありません。", "No two characters after \".");
      const v = (s.charCodeAt(i + 1) & 0xff) | ((s.charCodeAt(i + 2) & 0xff) << 8);
      i += 3;
      if (s[i] === "\"") i += 1;
      return v;
    }
    if (/[0-9]/.test(c)) {
      const m = /^(\d+\$)|^0[xXhH]([0-9A-Fa-f]+)|^0[bB]([01]+)|^0[oOqQ]([0-7]+)|^0[dD]([0-9]+)|^([0-9]+)(?![\w$])/.exec(s.slice(i));
      if (!m) return fail(`数の書き方が違います: ${/^[\w$.]+/.exec(s.slice(i))?.[0]}`, `Not a number: ${/^[\w$.]+/.exec(s.slice(i))?.[0]}`);
      i += m[0].length;
      if (m[1]) return symbol(m[1]);
      const [radix, digits] = m[2] ? [16, m[2]] : m[3] ? [2, m[3]] : m[4] ? [8, m[4]] : [10, m[5] ?? m[6]];
      return Number(BigInt.asIntN(32, BigInt(parseInt(digits, radix))));
    }
    const name = /^[A-Za-z_.$][\w.$]*/.exec(s.slice(i))?.[0];
    if (name) {
      i += name.length;
      if (name === ".") return here;
      return symbol(name);
    }
    return fail(`式に使えない文字です: ${c}`, `Character not allowed in an expression: ${c}`);
  };
  const LEVELS: ReadonlyArray<readonly string[]> = [["|"], ["^"], ["&"], ["<<", ">>"], ["+", "-"], ["*", "/", "%"]];
  const binary = (level: number): number => {
    if (level >= LEVELS.length) return primary();
    let v = binary(level + 1);
    for (;;) {
      space();
      const op = LEVELS[level].find(o => s.startsWith(o, i) && !(o.length === 1 && (o === "<" || o === ">")));
      if (!op) return v;
      i += op.length;
      const r = binary(level + 1);
      switch (op) {
        case "|": v |= r; break; case "^": v ^= r; break; case "&": v &= r; break;
        case "<<": v = v << r; break; case ">>": v = v >> r; break;
        case "+": v = (v + r) | 0; break; case "-": v = (v - r) | 0; break;
        case "*": v = Math.imul(v, r); break;
        case "/": if (r === 0) fail("0 で割っています。", "Division by zero."); v = Math.trunc(v / r) | 0; break;
        case "%": if (r === 0) fail("0 で割っています。", "Division by zero."); v = v % r; break;
      }
    }
  };
  const v = binary(0);
  space();
  if (i < s.length) fail(`式の後ろに余分なものがあります: ${s.slice(i)}`, `Unexpected text after the expression: ${s.slice(i)}`);
  return v;
}

// ---- Lines ----

/** Where a comment starts in a line: the first ';' that is not in a character constant ('c "cc). */
export function sdasComment(text: string): number {
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === "'") i += text[i + 2] === "'" ? 2 : 1;
    else if (text[i] === "\"") i += text[i + 3] === "\"" ? 3 : 2;
    else if (text[i] === ";") return i;
  }
  return -1;
}

/** Operands split at the commas outside ( ) and character constants, with where each starts. */
export function splitSdasOperands(text: string, offset = 0): Array<{ text: string; start: number; end: number }> {
  const out: Array<{ text: string; start: number; end: number }> = [];
  if (!text.trim()) return out;
  let depth = 0, from = 0;
  const push = (to: number): void => {
    const part = text.slice(from, to), lead = part.length - part.trimStart().length;
    out.push({ text: part.trim(), start: offset + from + lead, end: offset + from + part.trimEnd().length });
  };
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === "'") i += text[i + 2] === "'" ? 2 : 1;
    else if (c === "\"") i += text[i + 3] === "\"" ? 3 : 2;
    else if (c === "(") depth += 1;
    else if (c === ")") depth -= 1;
    else if (c === "," && depth === 0) { push(i); from = i + 1; }
  }
  push(text.length);
  return out;
}

/** A string of .ascii: between two of the first character, with \n \t \r \b \f \a \\ \" \' \0, \xHH and \ooo. */
export function sdasString(text: string): { bytes: number[]; rest: string } {
  const t = text.trimStart();
  if (!t) throw new AssemblyError(L("文字列がありません。", "A string is missing."), "ASM021");
  const delimiter = t[0], out: number[] = [];
  let i = 1;
  for (; i < t.length && t[i] !== delimiter; i += 1) {
    let c = t.charCodeAt(i);
    if (t[i] === "\\" && i + 1 < t.length) {
      const e = t[++i];
      const simple: Record<string, number> = { n: 10, t: 9, r: 13, b: 8, f: 12, a: 7, v: 11, "\\": 92, "\"": 34, "'": 39 };
      if (e in simple) c = simple[e];
      else if (/[xX]/.test(e) && /[0-9A-Fa-f]/.test(t[i + 1] ?? "")) { const m = /^[0-9A-Fa-f]{1,2}/.exec(t.slice(i + 1))![0]; c = parseInt(m, 16); i += m.length; }
      else if (/[0-7]/.test(e)) { const m = /^[0-7]{1,3}/.exec(t.slice(i))![0]; c = parseInt(m, 8); i += m.length - 1; }
      else c = t.charCodeAt(i);
    }
    // A character beyond one byte (not ASCII) is its UTF-8 bytes, as sdasz80 reads the file.
    if (c > 0x7f && t[i - 1] !== "\\") out.push(...Buffer.from(t[i], "utf8"));
    else out.push(c & 0xff);
  }
  if (i >= t.length) throw new AssemblyError(L(`文字列が ${delimiter} で閉じていません。`, `The string is not closed with ${delimiter}.`), "ASM010");
  return { bytes: out, rest: t.slice(i + 1) };
}

/** A line as written: its labels, an assignment, or an operation and its operands, with where each is. */
export interface SdasStatement {
  readonly labels: ReadonlyArray<{ readonly name: string; readonly global: boolean; readonly start: number; readonly end: number }>;
  readonly assign?: { readonly name: string; readonly kind: string; readonly expr: string; readonly start: number; readonly end: number; readonly exprStart: number };
  /** The operation in small letters (a directive with its '.'), "" when there is none. */
  readonly op: string;
  /** As written. */
  readonly opText: string;
  readonly opStart: number;
  readonly opEnd: number;
  /** What follows the operation, without the comment. */
  readonly rest: string;
  readonly restStart: number;
  readonly restEnd: number;
}

const STRING_OPS = new Set([".ascii", ".str", ".asciz", ".strz", ".ascis", ".strs"]);
const DELIMITED_OPS = new Set([".include", ".msg"]);

/** Reads a line (its comment taken off; a string of .ascii may hold ';'). */
export function parseSdasLine(raw: string): SdasStatement {
  const labels: Array<{ name: string; global: boolean; start: number; end: number }> = [];
  let i = 0;
  const skip = (): void => { while (i < raw.length && /\s/.test(raw[i])) i += 1; };
  skip();
  for (;;) {
    const m = /^([A-Za-z_.$][\w.$]*|\d+\$)\s*(::?)(?![=])/.exec(raw.slice(i));
    if (!m) break;
    labels.push({ name: m[1], global: m[2] === "::", start: i, end: i + m[1].length });
    i += m[0].length;
    skip();
  }
  const a = /^([A-Za-z_.$][\w.$]*)(\s*)(==|=:|=|\.equ\b|\.gblequ\b|\.lclequ\b)/i.exec(raw.slice(i));
  if (a) {
    const exprStart = i + a[0].length;
    const c = sdasComment(raw.slice(exprStart));
    const exprRaw = c < 0 ? raw.slice(exprStart) : raw.slice(exprStart, exprStart + c);
    const lead = exprRaw.length - exprRaw.trimStart().length;
    return {
      labels, assign: { name: a[1], kind: a[3].toLowerCase(), expr: exprRaw.trim(), start: i, end: i + a[1].length, exprStart: exprStart + lead },
      op: "", opText: "", opStart: i, opEnd: i, rest: "", restStart: exprStart, restEnd: exprStart + exprRaw.trimEnd().length
    };
  }
  const opMatch = /^[^\s;]+/.exec(raw.slice(i));
  if (!opMatch || raw[i] === ";") return { labels, op: "", opText: "", opStart: i, opEnd: i, rest: "", restStart: i, restEnd: i };
  const opText = opMatch[0], opStart = i, opEnd = i + opText.length;
  const op = opText.toLowerCase();
  let restRaw = raw.slice(opEnd);
  if (STRING_OPS.has(op)) {
    // The comment is after the closing character.
    try {
      const { rest } = sdasString(restRaw);
      const c = sdasComment(rest);
      if (c >= 0) restRaw = restRaw.slice(0, restRaw.length - rest.length + c);
    } catch { /* told when it is assembled */ }
  } else if (DELIMITED_OPS.has(op)) {
    // A file name or a message between two of its first character (or < >): the comment is after it.
    const lead = restRaw.length - restRaw.trimStart().length, d = restRaw[lead];
    const close = d === undefined || d === ";" ? -1 : restRaw.indexOf(d === "<" ? ">" : d, lead + 1);
    const c = sdasComment(close < 0 ? restRaw : restRaw.slice(close + 1));
    if (c >= 0) restRaw = restRaw.slice(0, close < 0 ? c : close + 1 + c);
  } else {
    const c = sdasComment(restRaw);
    if (c >= 0) restRaw = restRaw.slice(0, c);
  }
  const lead = restRaw.length - restRaw.trimStart().length;
  return { labels, op, opText, opStart, opEnd, rest: restRaw.trim(), restStart: opEnd + lead, restEnd: opEnd + restRaw.trimEnd().length };
}

// ---- Instructions ----

/** Whether an operand is a register, a condition or in parentheses (not a bare address). */
const isRegisterLike = (t: string): boolean => REGISTERS.has(t.toUpperCase().replace(/\s+/g, "")) || CONDITIONS.has(t.toUpperCase());

/**
 * sdasz80's operands as the encoder (g850asm's Zilog forms) takes them: "d(ix)" is "(ix+(d))", "(#n)" is "(n)",
 * AF is AF' in EX AF,AF. A mistake sdasz80 makes of the form ('#' missing or where it is not taken, the undocumented
 * instructions) is thrown.
 */
export function sdasOperands(mnemonic: string, operands: readonly string[], undocumented: boolean): string[] {
  const m = mnemonic.toUpperCase();
  const jump = ["JP", "CALL", "JR", "DJNZ"].includes(m);
  const out = operands.map((raw, k) => {
    let t = raw.trim();
    const index = /^(.+?)\(\s*(i[xy])\s*\)$/i.exec(t);
    if (index && !/^\(/.test(t)) t = `(${index[2]}+(${index[1].trim().replace(/^#/, "")}))`;
    const paren = /^\(\s*#(.*)\)$/s.exec(t);
    if (paren) t = `(${paren[1]})`;
    const upper = t.toUpperCase().replace(/\s+/g, "");
    if (!undocumented && UNDOCUMENTED_REGS.has(upper)) throw new AssemblyError(L(`${t} は隠し命令です。使うには先に .allow_undocumented を書きます（sdasz80: <a> Invalid Addressing Mode）。`, `${t} is undocumented: write .allow_undocumented first (sdasz80: <a> Invalid Addressing Mode).`), "ASM021");
    if (t.startsWith("#")) {
      if (jump) throw new AssemblyError(L(`${m} の飛び先には # を付けません: ${raw.trim()}（sdasz80: <a> Invalid Addressing Mode）`, `${m} takes its target without '#': ${raw.trim()} (sdasz80: <a> Invalid Addressing Mode)`), "ASM021");
      return t;
    }
    if (t.startsWith("(") || isRegisterLike(t) || upper === "AF'") return t;
    // A bare value: an address to jump to, a restart, an interrupt mode, a bit number.
    const bare = jump || m === "RST" || m === "IM" || (["BIT", "SET", "RES"].includes(m) && k === 0);
    if (!bare) throw new AssemblyError(L(`値には # を付けます: #${t}（sdasz80: <a> Invalid Addressing Mode）`, `A value takes '#': #${t} (sdasz80: <a> Invalid Addressing Mode)`), "ASM021");
    return t;
  });
  if (m === "EX" && out.length === 2 && out[0].toUpperCase() === "AF" && out[1].toUpperCase() === "AF") out[1] = "AF'";
  if (m === "JP" && out.length === 1 && /^(HL|IX|IY)$/i.test(out[0])) throw new AssemblyError(L(`JP (${out[0]}) と書きます。`, `Write JP (${out[0]}).`), "ASM021");
  if (m === "SLL" && !undocumented) throw new AssemblyError(L(`SLL は隠し命令です。使うには先に .allow_undocumented を書きます（sdasz80: Undocumented instructions not enabled）。`, `SLL is undocumented: write .allow_undocumented first (sdasz80: Undocumented instructions not enabled).`), "ASM021");
  // What sdasz80 does not take even with .allow_undocumented.
  const none = (form: string): never => { throw new AssemblyError(L(`sdasz80 にない形です: ${form}`, `sdasz80 has no such form: ${form}`), "ASM021"); };
  if (m === "IN" && (out.length <= 1 || out[0].toUpperCase() === "F")) none(`IN ${out.join(",")}`);
  if (m === "OUT" && out.length === 2 && /^\(\s*c\s*\)$/i.test(out[0]) && !isRegisterLike(out[1])) none(`OUT ${out.join(",")}`);
  if ((["BIT", "RES", "SET"].includes(m) && out.length > 2) || (["RLC", "RRC", "RL", "RR", "SLA", "SRA", "SLL", "SRL"].includes(m) && out.length > 1)) none(`${m} ${out.join(",")}`);
  return out;
}

// ---- Assembling ----

interface Place {
  readonly file: string;
  /** 0-based line in `file`. */
  readonly line: number;
  readonly text: string;
  /** Where its issues are shown in the document: the line itself, or the .include line that led to it. */
  readonly shown: { readonly line: number; readonly text: string };
  readonly via: readonly IncludeStep[];
  /** A line a macro (or .rept) made: the call's place has the bytes. */
  readonly made?: string;
}

interface Area { readonly name: string; readonly abs: boolean; readonly order: number; offset: number; size: number; base: number }
interface Chunk { readonly place: Place; readonly address: number; readonly data: Uint8Array; readonly code: boolean }
/** A macro: its arguments (a "?name" one, `local`, is a new temporary label NNNNN$ when the call leaves it out). */
interface MacroDef { readonly name: string; readonly params: readonly string[]; readonly local: ReadonlySet<string>; readonly body: readonly Place[] }

/** The bases -b gives (-b _CODE=0x100). */
export function linkBases(options: readonly string[] | undefined): Map<string, number> {
  const out = new Map<string, number>();
  const list = options ?? ["-b", "_CODE=0x100"];
  for (let k = 0; k < list.length; k += 1) {
    const text = list[k] === "-b" ? list[k + 1] : /^-b(.+)$/.exec(list[k])?.[1];
    if (list[k] === "-b") k += 1;
    const m = text ? /^\s*([\w.$]+)\s*=\s*(\S+)\s*$/.exec(text) : null;
    if (m) { try { out.set(m[1], evaluateSdas(m[2], () => { throw new Unresolved(); }, 0) & 0xffff); } catch { /* not a number */ } }
  }
  return out;
}

/** Assembles a source written for sdasz80 (assemble() comes here for the syntax "sdas"). */
export function assembleSdas(source: string, options: AsmOptions = {}): AsmResult {
  const mainFile = options.filePath ? path.resolve(options.filePath) : "<input>";
  const bases = linkBases(options.linkOptions);
  const inputFiles = new Set<string>([mainFile]);
  const mainLines = splitLines(source);
  const fileCache = new Map<string, string[] | undefined>();
  const linesOf = (file: string): string[] | undefined => {
    if (!fileCache.has(file)) { const t = options.host?.readText(file); fileCache.set(file, t === undefined ? undefined : splitLines(t)); }
    return fileCache.get(file);
  };
  const folders = [...(options.includeDirectories ?? [])];
  const find = (name: string): string | undefined => {
    const n = path.sep === "/" ? name.replace(/\\/g, "/") : name;
    const base = mainFile === "<input>" ? undefined : path.dirname(mainFile);
    if (path.isAbsolute(n)) return options.host?.readText(n) !== undefined ? path.resolve(n) : undefined;
    for (const folder of [...(base ? [base] : []), ...folders]) { const f = path.resolve(folder, n); if (options.host?.readText(f) !== undefined) return f; }
    return undefined;
  };

  let previousSymbols = new Map<string, number>();
  let previousAreas = new Map<string, Area>();
  let issues: LintIssue[] = [];
  let chunks: Chunk[] = [];
  let listing: Array<{ place: Place; address: number; data: Uint8Array }> = [];
  let symbols = new Map<string, number>();
  let labelSet = new Map<string, number>();
  const names = new Map<string, string>();

  // Passes until the names and the areas stay as they were (a JR's reach, an area's place), then the last one tells the mistakes.
  let settled = false;
  for (let pass = 0; ; pass += 1) {
    const final = settled || pass === 7;
    const result = runPass(final);
    if (final) { ({ issues, chunks, listing, symbols, labelSet } = result); break; }
    settled = pass >= 1 && sameSymbols(previousSymbols, result.symbols) && sameAreas(previousAreas, result.areas);
    previousSymbols = result.symbols;
    previousAreas = result.areas;
  }

  function escapeRegExp(text: string): string { return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  function sameSymbols(a: Map<string, number>, b: Map<string, number>): boolean { return a.size === b.size && [...a].every(([k, v]) => b.get(k) === v); }
  function sameAreas(a: Map<string, Area>, b: Map<string, Area>): boolean { return a.size === b.size && [...a].every(([k, v]) => b.get(k)?.size === v.size && b.get(k)?.base === v.base); }

  function runPass(final: boolean): { issues: LintIssue[]; chunks: Chunk[]; listing: Array<{ place: Place; address: number; data: Uint8Array }>; symbols: Map<string, number>; labelSet: Map<string, number>; areas: Map<string, Area> } {
    const found: LintIssue[] = [];
    const out: Chunk[] = [];
    const listed: Array<{ place: Place; address: number; data: Uint8Array }> = [];
    const values = new Map<string, number>();
    const labels = new Map<string, number>();
    const definedLabels = new Set<string>();
    const globals = new Map<string, Place>();
    let nextLocal = 10000;
    const macros = new Map<string, MacroDef>();
    const areas = new Map<string, Area>();
    const newArea = (name: string, abs: boolean): Area => {
      const before = previousAreas.get(name);
      const a: Area = { name, abs, order: areas.size, offset: 0, size: 0, base: abs ? 0 : before?.base ?? bases.get(name) ?? 0 };
      areas.set(name, a);
      return a;
    };
    let area = newArea("_CODE", false);
    let undocumented = false;
    let block = 0;
    // .rept bodies run in all (nested ones multiply): a bound so that a mistake does not hang the editor.
    let repeats = 0;
    // The lines run in all: a macro that calls itself twice doubles at each depth, so the depth alone does not bound them.
    // Once a bound is passed (or the depth), the pass stops there.
    let ran = 0, tooMany = false;
    const pcOf = (): number => (area.abs ? area.offset : area.base + area.offset) & 0xffff;

    const report = (p: Place, start: number, end: number, code: string, message: string, severity: Severity = "error"): void => {
      if (!final) return;
      const range = (line: number, s: number, e: number): SourceRange => ({ line, start: s, end: Math.max(s + 1, e) });
      const lead = (t: string): number => t.length - t.trimStart().length;
      const inMacro = p.made ? L(`（マクロ ${p.made} の中）`, ` (in the macro ${p.made})`) : "";
      if (p.via.length === 0) {
        const r = p.made ? range(p.line, lead(p.text), p.text.trimEnd().length) : range(p.line, start, end);
        found.push({ code, message: message + inMacro, severity, range: r });
      } else {
        const where = p.via.map(v => v.name).join(" > ") + `(${p.line + 1}): `;
        const inner = p.made ? range(p.line, lead(p.text), p.text.trimEnd().length) : range(p.line, start, end);
        found.push({
          code, message: where + message + inMacro, severity, range: range(p.shown.line, lead(p.shown.text), p.shown.text.trimEnd().length),
          origin: { file: p.file, range: inner, message: message + inMacro, via: p.via }
        });
      }
    };

    const key = (name: string): string => TEMP.test(name) ? `${block}:${name}` : name;
    // A name further on has the value the pass before gave it.
    const lookup = (name: string): number => {
      const v = values.get(key(name)) ?? previousSymbols.get(key(name));
      if (v !== undefined) return v;
      if (!final) return 0;
      throw new AssemblyError(`Undefined:${name}`, "ASM031");
    };
    const valueOf = (text: string, here = pcOf()): number => evaluateSdas(text, lookup, here);

    /** Reports a mistake of an expression at its place in the line. */
    const failed = (p: Place, error: unknown, start: number, end: number, text: string): void => {
      if (!(error instanceof AssemblyError)) throw error;
      const undefinedName = /^Undefined:(.+)$/.exec(error.message);
      if (undefinedName) {
        const name = undefinedName[1];
        const m = new RegExp(`(?<![\\w.$])${escapeRegExp(name)}(?![\\w.$])`).exec(text);
        const at = m ? text.indexOf(m[0]) : -1;
        const s0 = p.text.indexOf(text, Math.max(0, start - 1));
        const s = at >= 0 && s0 >= 0 ? s0 + at : start;
        report(p, s, at >= 0 && s0 >= 0 ? s + name.length : end, "ASM031", L(`${name} が決められていません（sdasz80: <u> undefined symbol）。`, `${name} is not defined (sdasz80: <u> undefined symbol).`));
      } else report(p, start, end, error.code, error.message);
    };

    const emit = (p: Place, data: number[], code: boolean): void => {
      const at = pcOf();
      const bytes = Uint8Array.from(data.map(b => b & 0xff));
      if (!p.made || bytes.length > 0) listed.push({ place: p, address: at, data: bytes });
      if (bytes.length > 0) out.push({ place: p, address: at, data: bytes, code });
      area.offset += bytes.length;
      area.size = Math.max(area.size, area.abs ? 0 : area.offset);
    };

    const defineLabel = (p: Place, name: string, global: boolean, start: number, end: number): void => {
      // A label ends the block of the reusable ones ("1$").
      if (!TEMP.test(name)) block += 1;
      const at = pcOf();
      const kk = key(name);
      if (definedLabels.has(kk)) { report(p, start, end, "ASM030", L(`ラベル ${name} が 2 回決められています（sdasz80: <m> multiple definitions）。`, `The label ${name} is defined twice (sdasz80: <m> multiple definitions).`)); return; }
      definedLabels.add(kk);
      values.set(kk, at);
      if (!TEMP.test(name)) { labels.set(name, at); if (!names.has(name.toUpperCase())) names.set(name.toUpperCase(), name); }
      if (global) globals.set(name, p);
    };

    const condition = (p: Place, op: string, arg: string, st: SdasStatement, args?: ReadonlyMap<string, string>): boolean => {
      if (op === ".ifdef" || op === ".ifndef") {
        const name = arg.trim();
        const has = values.has(name) || (!final && previousSymbols.has(name));
        return op === ".ifdef" ? has : !has;
      }
      if (op === ".ifb" || op === ".ifnb") { const blank = arg.trim() === ""; return op === ".ifb" ? blank : !blank; }
      void args;
      let v = 0;
      try { v = valueOf(arg); } catch (e) { failed(p, e, st.restStart, st.restEnd, arg); return false; }
      switch (op) {
        case ".ifeq": return v === 0;
        case ".ifgt": return v > 0;
        case ".iflt": return v < 0;
        case ".ifge": return v >= 0;
        case ".ifle": return v <= 0;
        default: return v !== 0;
      }
    };

    /** The lines of a block (.macro, .rept, .irp, .irpc) up to its .endm, nested ones in it: the index after .endm. */
    const blockOf = (lines: readonly Place[], from: number): { body: Place[]; next: number; closed: boolean } => {
      let depth = 1;
      for (let k = from; k < lines.length; k += 1) {
        const op = parseSdasLine(lines[k].text).op;
        if ([".macro", ".rept", ".irp", ".irpc"].includes(op)) depth += 1;
        else if (op === ".endm" && --depth === 0) return { body: lines.slice(from, k), next: k + 1, closed: true };
      }
      return { body: lines.slice(from), next: lines.length, closed: false };
    };

    const expand = (body: readonly Place[], call: Place, name: string, swap: ReadonlyMap<string, string>): Place[] =>
      body.map(b => {
        let text = b.text;
        for (const [param, value] of swap) text = text.replace(new RegExp(`(?<![\\w.$])${escapeRegExp(param)}(?![\\w.$])`, "g"), () => value);
        return { ...call, text, made: name };
      });

    const run = (lines: readonly Place[], depth: number): void => {
      if (tooMany) return;
      // Either is told once, and nothing more is run.
      if ((ran += lines.length) > 200_000) {
        tooMany = true;
        if (lines[0]) report(lines[0], 0, lines[0].text.length, "ASM060", L("マクロや .rept、.irp の行が多すぎます（全部で 20 万行まで。くり返していませんか）。", "Macros, .rept and .irp make too many lines (up to 200,000 in all; do they repeat?)."));
        return;
      }
      if (depth > 32) { tooMany = true; if (lines[0]) report(lines[0], 0, lines[0].text.length, "ASM060", L("マクロや .include が深すぎます（くり返していませんか）。", "Macros or .include go too deep (do they repeat?).")); return; }
      const conds: Array<{ active: boolean; taken: boolean; outer: boolean }> = [];
      const active = (): boolean => conds.every(c => c.active);
      for (let k = 0; k < lines.length; k += 1) {
        const p = lines[k];
        let st: SdasStatement;
        try { st = parseSdasLine(p.text); } catch (e) { failed(p, e, 0, p.text.length, p.text); continue; }
        const op = st.op;
        // Conditions are followed even where nothing is assembled.
        if (COND.has(op)) {
          const outer = active();
          const holds = outer && condition(p, op, st.rest, st);
          conds.push({ active: holds, taken: holds, outer });
          continue;
        }
        if (op === ".else") {
          const c = conds[conds.length - 1];
          if (!c) { report(p, st.opStart, st.opEnd, "ASM020", L(".if のない .else です（sdasz80: <i>）。", ".else without .if (sdasz80: <i>).")); continue; }
          c.active = c.outer && !c.taken; c.taken = true;
          continue;
        }
        if (op === ".endif") {
          if (!conds.pop()) report(p, st.opStart, st.opEnd, "ASM020", L(".if のない .endif です（sdasz80: <i>）。", ".endif without .if (sdasz80: <i>)."));
          continue;
        }
        if (!active()) {
          // A block is skipped whole, so that its .endm is not taken for another's.
          if ([".macro", ".rept", ".irp", ".irpc"].includes(op)) k = blockOf(lines, k + 1).next - 1;
          continue;
        }
        if ([".macro", ".rept", ".irp", ".irpc"].includes(op)) {
          const { body, next, closed } = blockOf(lines, k + 1);
          if (!closed) report(p, st.opStart, st.opEnd, "ASM020", L(`${op} に .endm がありません。`, `${op} has no .endm.`));
          k = next - 1;
          for (const l of st.labels) defineLabel(p, l.name, l.global, l.start, l.end);
          const parts = splitSdasOperands(st.rest, st.restStart);
          if (op === ".macro") {
            const [first, ...params] = parts.length > 0 ? [...parts[0].text.split(/\s+/), ...parts.slice(1).map(x => x.text)] : [];
            if (!first) { report(p, st.opStart, st.opEnd, "ASM021", L(".macro に名前がありません。", ".macro has no name.")); continue; }
            const given = params.filter(x => x);
            macros.set(first.toLowerCase(), { name: first, params: given.map(x => x.replace(/^\?/, "")), local: new Set(given.filter(x => x.startsWith("?")).map(x => x.slice(1))), body });
            continue;
          }
          if (op === ".rept") {
            let n = 0;
            try { n = valueOf(st.rest); } catch (e) { failed(p, e, st.restStart, st.restEnd, st.rest); continue; }
            if (n > 65536 || (repeats += Math.max(n, 0)) > 1_000_000) { failed(p, new AssemblyError(L(`.rept の回数が多すぎます（${n} 回。全部で 100 万回まで）。`, `.rept repeats too many times (${n}; up to a million in all).`), "ASM040"), st.restStart, st.restEnd, st.rest); continue; }
            for (let r = 0; r < n; r += 1) run(expand(body, p, ".rept", new Map()), depth + 1);
            continue;
          }
          const param = parts[0]?.text ?? "";
          if (op === ".irp") for (const v of parts.slice(1)) run(expand(body, p, ".irp", new Map([[param, v.text]])), depth + 1);
          else for (const ch of (parts[1]?.text ?? "")) run(expand(body, p, ".irpc", new Map([[param, ch]])), depth + 1);
          continue;
        }
        if (op === ".endm") { report(p, st.opStart, st.opEnd, "ASM020", L(".macro のない .endm です。", ".endm without .macro.")); continue; }
        if (op === ".mexit") return;
        statement(p, st, depth);
      }
      if (conds.length > 0 && lines[lines.length - 1] && depth === 0) {
        const p = lines[lines.length - 1];
        report(p, 0, p.text.length, "ASM020", L(".if に .endif がありません（sdasz80: <i>）。", ".if has no .endif (sdasz80: <i>)."));
      }
    };

    const statement = (p: Place, st: SdasStatement, depth: number): void => {
      for (const l of st.labels) defineLabel(p, l.name, l.global, l.start, l.end);
      if (st.assign) {
        const a = st.assign;
        try {
          const v = valueOf(a.expr);
          values.set(a.name, v);
          if (!names.has(a.name.toUpperCase())) names.set(a.name.toUpperCase(), a.name);
          if (a.kind === "==" || a.kind === ".gblequ") globals.set(a.name, p);
        } catch (e) { failed(p, e, a.exprStart, st.restEnd, a.expr); values.set(a.name, 0); }
        listed.push({ place: p, address: pcOf(), data: new Uint8Array(0) });
        return;
      }
      const op = st.op;
      if (!op) { if (st.labels.length > 0) listed.push({ place: p, address: pcOf(), data: new Uint8Array(0) }); return; }
      const parts = splitSdasOperands(st.rest, st.restStart);
      const whole = (): [number, number] => [st.restStart > st.opEnd ? st.restStart : st.opStart, st.restEnd > st.restStart ? st.restEnd : st.opEnd];
      try {
        if (op.startsWith(".")) directive(p, st, op, parts, depth);
        else {
          const macro = macros.get(op);
          if (macro) {
            const swap = new Map<string, string>();
            // sdasz80 numbers the labels it makes from 10000$ on (experiment: SDCC 4.6.0).
            macro.params.forEach((name, n) => swap.set(name, parts[n]?.text || (macro.local.has(name) ? `${nextLocal++}$` : "")));
            if (parts.length > macro.params.length) report(p, st.restStart, st.restEnd, "ASM021", L(`マクロ ${macro.name} の引数が多すぎます（${macro.params.length} 個まで）。`, `Too many arguments for the macro ${macro.name} (up to ${macro.params.length}).`), "warning");
            run(expand(macro.body, p, macro.name, swap), depth + 1);
            return;
          }
          if (!MNEMONICS.has(op.toUpperCase()) || op.toUpperCase() === "SL1") throw new AssemblyError(L(`知らない命令です: ${st.opText}（sdasz80: <o> mnemonic error）`, `Unknown instruction: ${st.opText} (sdasz80: <o> mnemonic error)`), "ASM020");
          const operands = sdasOperands(op, parts.map(x => x.text), undocumented);
          const here = pcOf();
          let data: number[];
          try { data = new InstructionEncoder(e => BigInt(valueOf(e, here)), here, true).encode(op, operands); } catch (e) {
            if (!(e instanceof AssemblyError) || e.code !== "ASM040" || ["JR", "DJNZ", "RST", "IM", "BIT", "SET", "RES"].includes(op.toUpperCase())) throw e;
            data = new InstructionEncoder(x => BigInt(valueOf(x, here)), here, false).encode(op, operands);
            report(p, ...whole(), "ASM040", e.message + L("（sdasz80 は下位のビットだけを使います）", " (sdasz80 takes the low bits only)"), "warning");
          }
          emit(p, data, true);
        }
      } catch (e) {
        if (!(e instanceof AssemblyError)) throw e;
        failed(p, e, ...whole(), st.rest || st.opText);
      }
    };

    const directive = (p: Place, st: SdasStatement, op: string, parts: ReadonlyArray<{ text: string; start: number; end: number }>, depth: number): void => {
      const one = (): string => {
        if (parts.length !== 1 || !parts[0].text) throw new AssemblyError(L(`${st.opText} には値を 1 つ書きます。`, `${st.opText} takes one value.`), "ASM021");
        return parts[0].text;
      };
      const bytes = (width: 1 | 2): void => {
        if (parts.length === 0 || parts.some(x => !x.text)) throw new AssemblyError(L(`${st.opText} の値がありません。`, `${st.opText} is missing a value.`), "ASM021");
        const data: number[] = [];
        for (const x of parts) {
          let v = 0;
          try { v = valueOf(x.text, pcOf() + data.length); } catch (e) { failed(p, e, x.start, x.end, x.text); }
          if (width === 1 && (v < -128 || v > 255)) report(p, x.start, x.end, "ASM040", L(`値 ${v} が 1 バイトに入りません（sdasz80 は下位 8 ビットを使います）。`, `The value ${v} does not fit in a byte (sdasz80 takes the low 8 bits).`), "warning");
          if (width === 2 && (v < -32768 || v > 65535)) report(p, x.start, x.end, "ASM040", L(`値 ${v} が 2 バイトに入りません（sdasz80 は下位 16 ビットを使います）。`, `The value ${v} does not fit in a word (sdasz80 takes the low 16 bits).`), "warning");
          data.push(v & 0xff);
          if (width === 2) data.push((v >> 8) & 0xff);
        }
        emit(p, data, false);
      };
      const skip = (n: number): void => {
        if (n < 0) throw new AssemblyError(L(`大きさが負です: ${n}`, `A negative size: ${n}`), "ASM040");
        listed.push({ place: p, address: pcOf(), data: new Uint8Array(0) });
        area.offset += n;
        area.size = Math.max(area.size, area.abs ? 0 : area.offset);
      };
      switch (op) {
        case ".db": case ".byte": case ".fcb": bytes(1); return;
        case ".dw": case ".word": case ".fdb": bytes(2); return;
        case ".ds": case ".blkb": case ".rmb": skip(valueOf(one())); return;
        case ".blkw": skip(2 * valueOf(one())); return;
        case ".ascii": case ".str": case ".asciz": case ".strz": case ".ascis": case ".strs": {
          const { bytes: b, rest } = sdasString(p.text.slice(st.opEnd));
          if (rest.trim() && !rest.trim().startsWith(";")) report(p, st.restStart, st.restEnd, "ASM021", L(`文字列の後ろに余分なものがあります: ${rest.trim()}`, `Unexpected text after the string: ${rest.trim()}`));
          if ((op === ".ascis" || op === ".strs") && b.length > 0) b[b.length - 1] |= 0x80;
          if (op === ".asciz" || op === ".strz") b.push(0);
          emit(p, b, false);
          return;
        }
        case ".even": case ".odd": case ".bndry": {
          const n = op === ".bndry" ? valueOf(one()) : 2;
          if (n <= 0) throw new AssemblyError(L(`.bndry には 1 以上を書きます。`, `.bndry takes 1 or more.`), "ASM040");
          const want = op === ".odd" ? 1 : 0;
          let pad = ((want - area.offset) % n + n) % n;
          if (op === ".bndry") pad = (n - (area.offset % n)) % n;
          skip(pad);
          return;
        }
        case ".org": {
          if (!area.abs) throw new AssemblyError(L(".org は (ABS) の区域だけで使えます（sdasz80: <o> .org in REL area）。.area 名前 (ABS) の後に書きます。", ".org is only for an (ABS) area (sdasz80: <o> .org in REL area): write it after .area NAME (ABS)."), "ASM020");
          listed.push({ place: p, address: pcOf(), data: new Uint8Array(0) });
          area.offset = valueOf(one()) & 0xffff;
          return;
        }
        case ".area": {
          const m = /^([A-Za-z_.$][\w.$]*)\s*(?:\(([^)]*)\))?\s*$/.exec(st.rest);
          if (!m) throw new AssemblyError(L(".area には区域の名前を書きます。", ".area takes an area's name."), "ASM021");
          const abs = /\bABS\b/i.test(m[2] ?? "");
          area = areas.get(m[1]) ?? newArea(m[1], abs);
          listed.push({ place: p, address: pcOf(), data: new Uint8Array(0) });
          return;
        }
        case ".include": {
          const name = /^(?:"([^"]*)"|<([^>]*)>|'([^']*)'|(\S+))$/.exec(st.rest);
          const given = name ? name[1] ?? name[2] ?? name[3] ?? name[4] : undefined;
          if (!given) throw new AssemblyError(L(".include にはファイル名を書きます。", ".include takes a file name."), "ASM021");
          if (!options.host || mainFile === "<input>") { report(p, st.opStart, st.restEnd, "ASM060", L(".include を読むにはファイルを保存してください。", "Save the file to read .include."), "warning"); return; }
          const file = find(given);
          const lines = file ? linesOf(file) : undefined;
          if (!file || !lines) throw new AssemblyError(L(`ファイルが見つかりません: ${given}（sdasz80: <i> .include file error）`, `File not found: ${given} (sdasz80: <i> .include file error)`), "ASM060");
          if (p.via.some(v => v.file === file) || file === mainFile) throw new AssemblyError(L(`.include がくり返しています: ${given}`, `Recursive .include: ${given}`), "ASM060");
          inputFiles.add(file);
          const step: IncludeStep = { file: p.file, range: { line: p.line, start: st.restStart, end: Math.max(st.restStart + 1, st.restEnd) }, name: given };
          const shown = p.via.length === 0 ? { line: p.line, text: p.text } : p.shown;
          run(lines.map((text, n) => ({ file, line: n, text, shown, via: [...p.via, step] })), depth + 1);
          return;
        }
        case ".iif": {
          const at = splitSdasOperands(st.rest, st.restStart);
          if (at.length < 2) throw new AssemblyError(L(".iif 値, 文 と書きます。", "Write .iif value, statement."), "ASM021");
          let v = 0;
          try { v = valueOf(at[0].text); } catch (e) { failed(p, e, at[0].start, at[0].end, at[0].text); return; }
          if (v !== 0) {
            const rest = p.text.slice(at[1].start);
            statement({ ...p, text: rest }, parseSdasLine(rest), depth);
          }
          return;
        }
        case ".allow_undocumented": undocumented = true; return;
        case ".error": throw new AssemblyError(L(`.error: ${st.rest}`, `.error: ${st.rest}`), "ASM020");
        case ".equ": case ".gblequ": case ".lclequ": throw new AssemblyError(L(`名前 ${st.opText} 値 と書きます。`, `Write NAME ${st.opText} value.`), "ASM021");
        default:
          if (IGNORED.has(op)) return;
          if (OTHER_CPUS.has(op)) { report(p, st.opStart, st.opEnd, "ASM090", L(`${st.opText} の後の命令は Z80 として調べます（PC-G850 は Z80 です）。`, `The instructions after ${st.opText} are checked as Z80 (the PC-G850 is a Z80).`), "information"); return; }
          if (NOT_FOLLOWED.has(op)) {
            report(p, st.opStart, st.opEnd, "ASM090", L(`${st.opText} はエディタの検査では扱いません。sdasz80 では使えます（F5 で組むと確かめられます）。`, `The editor's check does not follow ${st.opText}; sdasz80 takes it (F5 builds with it).`), "information");
            return;
          }
          throw new AssemblyError(L(`知らない疑似命令です: ${st.opText}（sdasz80: <o> directive error）`, `Unknown directive: ${st.opText} (sdasz80: <o> directive error)`), "ASM020");
      }
    };

    run(mainLines.map((text, n) => ({ file: mainFile, line: n, text, shown: { line: n, text }, via: [] })), 0);

    // The areas laid out as sdldz80 lays them: _CODE first, the others after it in order (-b gives a start).
    let next = 0;
    for (const a of [...areas.values()].filter(x => !x.abs).sort((x, y) => x.order - y.order)) {
      a.base = bases.get(a.name) ?? next;
      next = a.base + a.size;
    }
    // A name made global and not defined here: the linker would not find it (one source is linked by itself).
    if (final) for (const [name, p] of globals) if (!values.has(name)) report(p, 0, p.text.length, "ASM031", L(`${name} が決められていません（リンカ: Undefined Global）。`, `${name} is not defined (the linker: Undefined Global).`));
    return { issues: found, chunks: out, listing: listed, symbols: values, labelSet: labels, areas };
  }

  issues.sort((a, b) => a.range.line - b.range.line || a.range.start - b.range.start);
  const origin = chunks.length > 0 ? chunks.reduce((m, c) => Math.min(m, c.address), 0xffff) : 0x100;
  const end = chunks.length > 0 ? chunks.reduce((m, c) => Math.max(m, c.address + c.data.length), 0) : origin;
  const binary = new Uint8Array(Math.max(0, end - origin)).fill(options.fill ?? 0);
  const taken = new Uint8Array(binary.length);
  for (const c of chunks) {
    let told = false;
    for (let k = 0; k < c.data.length; k += 1) {
      const at = c.address + k - origin;
      if (taken[at] && !told) {
        told = true;
        const line = c.place.via.length === 0 ? c.place.line : c.place.shown.line;
        issues.push({ code: "ASM050", message: L(`出力が重なっています: ${(c.address + k).toString(16).toUpperCase().padStart(4, "0")}h（区域の置き場所を確かめてください）`, `Output overlaps at ${(c.address + k).toString(16).toUpperCase().padStart(4, "0")}h (check where the areas go)`), severity: "error", range: { line, start: 0, end: 1 } });
      }
      taken[at] = 1;
      binary[at] = c.data[k];
    }
  }
  const lines: AsmLine[] = [];
  for (const c of chunks) {
    const lastLine = lines[lines.length - 1];
    if (c.place.made && lastLine && lastLine.file === c.place.file && lastLine.line === c.place.line && lastLine.address + lastLine.length === c.address)
      lines[lines.length - 1] = { ...lastLine, length: lastLine.length + c.data.length, code: lastLine.code || c.code };
    else lines.push({ file: c.place.file, line: c.place.line, address: c.address, length: c.data.length, code: c.code });
  }
  const labels = new Map<string, number>();
  for (const [name, at] of labelSet) labels.set(name.toUpperCase(), at);
  const outSymbols = new Map<string, bigint>();
  for (const [name, v] of symbols) if (!/^\d+:/.test(name)) outSymbols.set(name.toUpperCase(), BigInt(v));
  const listed: ListedLine[] = listing.filter(x => !x.place.made || x.data.length > 0).map(x => ({ file: x.place.file, line: x.place.line, address: x.address, data: x.data }));
  return { issues, origin, binary, symbols: outSymbols, lines, labels, names, listing: listed, inputFiles: [...inputFiles], syntax: "sdas" };
}
