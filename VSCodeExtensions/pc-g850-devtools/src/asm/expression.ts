// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/asm/expression.ts (2026-12-01) and made over for the PC-G850 (Z80).
// Port of Assembler/src/G850Assembler.Core/Expression.cs (Expression, Syntax).
// Values are bigint so that 64-bit shifts and overflow checks match the C# assembler.
import { L } from "../l10n";

export class AssemblyError extends Error {
  constructor(message: string, readonly code: string = "ASM020") {
    super(message);
  }
}

/** A value that does not work out (a shift of 64, a division by zero ...): in a pass that does not have all the names yet, it may still come right. */
export class ValueError extends AssemblyError {
  constructor(message: string) {
    super(message, "ASM040");
  }
}

const divisionByZero = (): ValueError => new ValueError(L("0 で除算しています。", "Division by zero."));

export type SymbolResolver = (name: string) => bigint;

const INT64_MAX = (1n << 63n) - 1n;
const INT64_MIN = -(1n << 63n);

function checked(value: bigint): bigint {
  if (value > INT64_MAX || value < INT64_MIN) throw new ValueError(L("演算結果が 64 ビットを超えました。", "The result does not fit in 64 bits."));
  return value;
}

/** char.IsLetter, '_' or '.': what a name starts with. */
export function isNameStart(ch: string): boolean {
  return /^[\p{L}_.]$/u.test(ch);
}

function isNamePart(ch: string): boolean {
  return /^[\p{L}\p{Nd}_.]$/u.test(ch);
}

function isHexDigit(ch: string): boolean {
  return /^[0-9A-Fa-f]$/.test(ch);
}

const badNumber = (raw: string): AssemblyError => new AssemblyError(L(`数値 ${raw} を解釈できません。`, `Cannot read the number ${raw}.`), "ASM010");

/** Convert.ToInt64(digits, radix): hexadecimal and binary numbers of 64 bits come out negative from 8000...h on. */
function toInt64(digits: string, radix: number, raw: string): bigint {
  const valid = radix === 16 ? /^[0-9A-Fa-f]+$/ : radix === 2 ? /^[01]+$/ : /^[0-9]+$/;
  if (!valid.test(digits)) throw badNumber(raw);
  const value = BigInt((radix === 16 ? "0x" : radix === 2 ? "0b" : "") + digits);
  if (radix === 10) {
    if (value > INT64_MAX) throw badNumber(raw);
    return value;
  }
  if (value >= 1n << 64n) throw badNumber(raw);
  return BigInt.asIntN(64, value);
}

class Parser {
  private pos = 0;
  private depth = 0;

  constructor(private readonly text: string, private readonly symbol: SymbolResolver, private readonly pc: number) {}

  evaluate(): bigint {
    const value = this.binary(0);
    this.space();
    if (this.pos !== this.text.length) throw new AssemblyError(L(`式の末尾に解釈できない文字があります: ${this.text.slice(this.pos)}`, `Unexpected characters at the end of the expression: ${this.text.slice(this.pos)}`), "ASM010");
    return value;
  }

  private space(): void {
    while (this.pos < this.text.length && /\s/.test(this.text[this.pos])) this.pos += 1;
  }

  private binary(minimum: number): bigint {
    let left = this.atom();
    for (;;) {
      this.space();
      const two = this.pos + 1 < this.text.length ? this.text.slice(this.pos, this.pos + 2) : "";
      const op = two === "<<" || two === ">>" ? two : this.pos < this.text.length ? this.text[this.pos] : "";
      const priority = op === "|" ? 1 : op === "^" ? 2 : op === "&" ? 3 : op === "<<" || op === ">>" ? 4 : op === "+" || op === "-" ? 5 : op === "*" || op === "/" || op === "%" ? 6 : -1;
      if (priority < minimum) return left;
      this.pos += op.length;
      const right = this.binary(priority + 1);
      switch (op) {
        case "+": left = checked(left + right); break;
        case "-": left = checked(left - right); break;
        case "*": left = checked(left * right); break;
        case "/":
          if (right === 0n) throw divisionByZero();
          left = right === -1n ? checked(-left) : left / right;
          break;
        case "%":
          if (right === 0n) throw divisionByZero();
          left = right === -1n ? 0n : left % right;
          break;
        case "&": left &= right; break;
        case "|": left |= right; break;
        case "^": left ^= right; break;
        case "<<":
          if (right < 0n || right > 63n) throw new ValueError(L("シフト量は 0～63 です。", "A shift count must be 0-63."));
          left = BigInt.asIntN(64, left << right);
          break;
        case ">>":
          if (right < 0n || right > 63n) throw new ValueError(L("シフト量は 0～63 です。", "A shift count must be 0-63."));
          left >>= right;
          break;
        default: throw new AssemblyError(L("不正な演算子です。", "Invalid operator."), "ASM010");
      }
    }
  }

  private atom(): bigint {
    // Deeper than anyone writes, and well inside the stack.
    this.depth += 1;
    if (this.depth > 200) throw new AssemblyError(L("式の入れ子が深すぎます。", "The expression is nested too deeply."), "ASM010");
    try {
      return this.primary();
    } finally {
      this.depth -= 1;
    }
  }

  private primary(): bigint {
    this.space();
    if (this.pos === this.text.length) throw new AssemblyError(L("式がありません。", "Expression expected."), "ASM010");
    const ch = this.text[this.pos];
    this.pos += 1;
    if (ch === "+" || ch === "-" || ch === "~") {
      const v = this.atom();
      return ch === "-" ? checked(-v) : ch === "~" ? ~v : v;
    }
    if (ch === "(") {
      const v = this.binary(0);
      this.space();
      if (this.pos >= this.text.length || this.text[this.pos] !== ")") throw new AssemblyError(L("式の ')' がありません。", "Missing ')' in the expression."), "ASM010");
      this.pos += 1;
      return v;
    }
    if (ch === "'") {
      const start = this.pos - 1;
      while (this.pos < this.text.length) {
        const c = this.text[this.pos];
        this.pos += 1;
        if (c === "\\" && this.pos < this.text.length) this.pos += 1;
        else if (c === "'") break;
      }
      const s = parseBytes(this.text.slice(start, this.pos));
      if (s.length !== 1) throw new AssemblyError(L("文字定数は 1 バイトの文字 1 つです。", "A character constant is a single 1-byte character."), "ASM040");
      return BigInt(s.charCodeAt(0));
    }
    if (ch === "$" && (this.pos === this.text.length || !isHexDigit(this.text[this.pos]))) return BigInt(this.pc);
    if (ch === "*") return BigInt(this.pc);
    if (/^\p{Nd}$/u.test(ch) || ch === "$" || ch === "&") {
      const start = this.pos - 1;
      while (this.pos < this.text.length && /^[\p{L}\p{Nd}_]$/u.test(this.text[this.pos])) this.pos += 1;
      const raw = this.text.slice(start, this.pos);
      let n = raw.replace(/_/g, "");
      let radix = 10;
      if (/^&H/i.test(n)) { n = n.slice(2); radix = 16; }
      else if (n[0] === "$" || n[0] === "&") { n = n.slice(1); radix = 16; }
      else if (/^0x/i.test(n)) { n = n.slice(2); radix = 16; }
      else if (/h$/i.test(n)) { n = n.slice(0, -1); radix = 16; } // before 0b: 0B8h is hexadecimal
      else if (/^0b/i.test(n)) { n = n.slice(2); radix = 2; }
      return toInt64(n, radix, raw);
    }
    if (isNameStart(ch)) {
      const start = this.pos - 1;
      while (this.pos < this.text.length && isNamePart(this.text[this.pos])) this.pos += 1;
      const name = this.text.slice(start, this.pos);
      this.space();
      if (this.pos < this.text.length && this.text[this.pos] === "(") {
        this.pos += 1;
        const v = this.binary(0);
        this.space();
        if (this.pos >= this.text.length || this.text[this.pos] !== ")") throw new AssemblyError(L("関数の ')' がありません。", "Missing ')' after the function argument."), "ASM010");
        this.pos += 1;
        switch (name.toUpperCase()) {
          case "LOW": return v & 255n;
          case "HIGH": return (v >> 8n) & 255n;
          default: throw new AssemblyError(L(`不明な関数 ${name} です。`, `Unknown function ${name}.`), "ASM020");
        }
      }
      return this.symbol(name);
    }
    throw new AssemblyError(L(`式に使用できない文字です: ${ch}`, `Character not allowed in an expression: ${ch}`), "ASM010");
  }
}

export function evaluate(text: string, symbol: SymbolResolver, pc: number): bigint {
  return new Parser(text, symbol, pc).evaluate();
}

/** Whether s[i] is the quote of AF' (EX AF,AF'), which opens no string. */
export function isAfQuote(s: string, i: number): boolean {
  return s[i] === "'" && i >= 2 && s.slice(i - 2, i).toUpperCase() === "AF" && (i < 3 || !/^[\p{L}\p{Nd}_.'"]$/u.test(s[i - 3]));
}

/** Remove a ';' comment, honouring quoted strings (and the quote of AF'). */
export function stripComment(s: string): string {
  let quote = "";
  for (let i = 0; i < s.length; i += 1) {
    if (quote) {
      if (s[i] === "\\") i += 1;
      else if (s[i] === quote) quote = "";
    } else if (s[i] === "'" || s[i] === '"') {
      if (!isAfQuote(s, i)) quote = s[i];
    } else if (s[i] === ";") {
      return s.slice(0, i);
    }
  }
  if (quote) throw new AssemblyError(L("文字列が閉じていません。", "Unterminated string."), "ASM010");
  return s;
}

/** Split an operand list on top-level commas. */
export function splitOperands(s: string): string[] {
  if (!s.trim()) return [];
  const parts: string[] = [];
  let start = 0;
  const brackets: string[] = [];
  let quote = "";
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (quote) {
      if (c === "\\") i += 1;
      else if (c === quote) quote = "";
      continue;
    }
    if (c === "'" || c === '"') {
      if (!isAfQuote(s, i)) quote = c;
    } else if (c === "(" || c === "[") brackets.push(c);
    else if (c === ")" || c === "]") {
      if (brackets.length === 0 || brackets.pop() !== (c === ")" ? "(" : "[")) throw new AssemblyError(L("括弧の対応が取れていません。", "Unbalanced brackets."), "ASM010");
    } else if (c === "," && brackets.length === 0) {
      parts.push(s.slice(start, i).trim());
      start = i + 1;
    }
  }
  if (quote || brackets.length !== 0) throw new AssemblyError(L("文字列または括弧が閉じていません。", "Unterminated string or bracket."), "ASM010");
  parts.push(s.slice(start).trim());
  if (parts.some(p => p.length === 0)) throw new AssemblyError(L("空のオペランドがあります。", "Empty operand."), "ASM010");
  return parts;
}

/**
 * A string for DB or a character constant, as the bytes of the PC-G850: 7-bit characters as they are, half-width
 * katakana (U+FF61..U+FF9F) as A1h..DFh, and any other code as \xNN. Other characters would be taken for a code the
 * PC-G850 shows as something else.
 */
export function parseBytes(s: string): string {
  return parse(s, c => {
    const code = c.charCodeAt(0);
    if (code <= 0x7f) return c;
    if (code >= 0xff61 && code <= 0xff9f) return String.fromCharCode(code - 0xff61 + 0xa1);
    throw new AssemblyError(L(`文字 '${c}' はそのまま書けません。PC-G850 の文字コードを数値か \\xNN で指定してください。`, `'${c}' is not a character of the PC-G850 as it is. Write its code as a number or \\xNN.`), "ASM040");
  });
}

/** The text of a quoted string as it is (file names). */
export function parseString(s: string): string {
  return parse(s, c => c);
}

/** Unquote s with C-style escapes; map takes each character written as it is (escapes are not mapped). */
function parse(s: string, map: (c: string) => string): string {
  if (s.length < 2 || (s[0] !== '"' && s[0] !== "'") || s[s.length - 1] !== s[0]) throw new AssemblyError(L("引用符で囲んだ文字列が必要です。", "A quoted string is required."), "ASM010");
  let result = "";
  for (let i = 1; i < s.length - 1; i += 1) {
    let c = s[i];
    if (c === s[0]) throw new AssemblyError(L("文字列の途中に引用符があります。", "Quote inside the string."), "ASM010");
    if (c === "\\") {
      i += 1;
      if (i >= s.length - 1) throw new AssemblyError(L("エスケープが不完全です。", "Incomplete escape sequence."), "ASM010");
      const e = s[i];
      switch (e) {
        case "n": c = "\n"; break;
        case "r": c = "\r"; break;
        case "t": c = "\t"; break;
        case "0": c = "\0"; break;
        case "\\": c = "\\"; break;
        case "'": c = "'"; break;
        case '"': c = '"'; break;
        case "x": {
          // byte.TryParse(.., NumberStyles.HexNumber) of the next two characters: white space around the digits is let go.
          const hex = s.slice(i + 1, i + 3);
          const m = /^[\t\n\v\f\r ]*([0-9A-Fa-f]{1,2})[\t\n\v\f\r ]*$/.exec(hex);
          if (i + 2 >= s.length - 1 || hex.length !== 2 || !m) throw new AssemblyError(L("\\x には 16 進数 2 桁が必要です。", "\\x needs two hexadecimal digits."), "ASM010");
          c = String.fromCharCode(parseInt(m[1], 16));
          i += 2;
          break;
        }
        default: throw new AssemblyError(L(`不明なエスケープ \\${e} です。`, `Unknown escape sequence \\${e}.`), "ASM010");
      }
      result += c;
      continue;
    }
    result += map(c);
  }
  return result;
}
