// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/emu/basic.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The BASIC program and its variables as the PC-G850 keeps them in RAM
// (docs/analysis/18_BASIC_INTERNALS.md, 10_WORK_AREA.md; Emulator/src/shared/BasicImage.cs):
// - the program from the byte after the FFh that [79E1h] points at, up to the FFh at [79E3h];
//   a line is its number (2 bytes, high first), the length of the rest, the tokens, 0Dh;
//   a keyword is FEh and its code; a line number after GOTO, GOSUB, THEN, ELSE and RESTORE
//   (and after a comma that follows one) is 1Fh and 2 bytes, high first;
// - the fixed variables A-Z, 8 bytes each from 78C8h (A) down to 7800h (Z): a number, or
//   F5h and 7 characters for A$-Z$ (the same 8 bytes as A-Z);
// - the other variables (two letters, arrays) from [79FCh] up to 76FFh: the name's 2 bytes
//   (the second with the kind), the length of the rest (high first), the subscripts' maxima,
//   the size of an element, the elements;
// - a number: 3 BCD digits of exponent (ten's complement), the sign (8 for minus), 10 BCD
//   digits of mantissa, 00h.

import { abbreviation, KEYWORD_CODES, KEYWORD_ORDER } from "../dialects/pcG850";
import { L } from "../l10n";

export const START_POINTER = 0x79e1, END_POINTER = 0x79e3, VARIABLE_BOTTOM = 0x79fc;
/** Where the area of the variables that are not A-Z ends (it grows down from below here): 7700h on the PC-G850 series. */
export const VARIABLE_TOP = 0x7700;

/** The top of the variables' area for a family g850dbg names: the older models (E200/E220, G802, G813, G815) have theirs up to 7800h (tried on the PC-E220 and G815 ROMs). */
export function variableTop(family: string | undefined): number {
  return family === undefined || /^G850/.test(family) ? VARIABLE_TOP : 0x7800;
}
/** The fixed variable A; B is 8 bytes below it, and so on to Z at 7800h. */
export const FIXED_A = 0x78c8;
/** Bytes left between the program and the variables when a program is put in (the ROM's own work). */
const MARGIN = 0x100;

export interface BasicLine {
  /** The BASIC line number. */
  readonly number: number;
  /** Address of the line's first byte (its number, high byte first). */
  readonly address: number;
  /** Address of the line's first token: the interpreter reads it first when it starts the line. */
  readonly first: number;
  /** Bytes of the tokens and the closing 0Dh. */
  readonly length: number;
}

/** Where a value is in RAM. A string has room for `length` characters (00h after the last). */
export interface Place {
  readonly address: number;
  readonly length: number;
  readonly type: "number" | "string" | "fixed";
}

export interface BasicVariable {
  /** As written in BASIC: A, AB, B$, AB$, P(), R$() ... */
  readonly name: string;
  readonly kind: "number" | "string" | "array";
  /** A-Z (A$-Z$): the ROM keeps room for these 26 always, so being there does not mean the program uses it. */
  readonly fixed?: boolean;
  /** The value of a number or string; the shape ("(1,2)") of an array. */
  readonly value: string;
  /** An array's elements, the last subscript running fastest as in RAM. */
  readonly elements?: ReadonlyArray<{ readonly index: string; readonly value: string; readonly place?: Place }>;
  /** Where the value of a number or string is (an array's are its elements'). */
  readonly place?: Place;
}

type Read = (address: number, length: number) => Promise<Uint8Array>;
const word = (b: Uint8Array, i: number): number => b[i] | b[i + 1] << 8;

// ---- Keywords ----

/** Keyword and code, longest first: the order a line is looked through. */
export type Keywords = ReadonlyArray<readonly [string, number]>;

const ordered = (list: Iterable<readonly [string, number]>): Keywords => [...list].sort((a, b) => b[0].length - a[0].length || a[0].localeCompare(b[0]));

/** The keywords of PC-G850 BASIC (dialects/pcG850.ts). */
export const DEFAULT_KEYWORDS: Keywords = ordered(KEYWORD_CODES);

/** The order of the ROM's table for a list of keywords read from a ROM (a word cut with a period is the first of it). */
const TABLE_ORDER = new WeakMap<Keywords, readonly string[]>();

/**
 * The keywords a ROM has, from its own table (a length, the name, the code; 00h between
 * initials), as BasicImage.cs reads it: the older models have fewer (no ELSE on the PC-E220)
 * and some of their own (CLOAD, CSAVE). The codes are those of the PC-G850 where both have one.
 */
export function romKeywords(rom: Uint8Array | undefined): Keywords {
  if (!rom) return DEFAULT_KEYWORDS;
  const at = Buffer.from(rom.buffer, rom.byteOffset, rom.length).indexOf(Buffer.from("\x03ABS", "latin1"));
  if (at < 0) return DEFAULT_KEYWORDS;
  const list = new Map<string, number>(), order: string[] = [];
  for (let i = at; i < rom.length;) {
    const n = rom[i];
    if (n === 0) { i++; continue; }
    if (n > 12 || i + n + 1 >= rom.length) break;
    const name = String.fromCharCode(...rom.subarray(i + 1, i + 1 + n));
    if (!/^[A-Z$#]+$/.test(name)) break;
    const code = rom[i + 1 + n];
    if (code !== 0 && !list.has(name)) { list.set(name, code); order.push(name); }
    i += n + 2;
  }
  if (list.size <= 50) return DEFAULT_KEYWORDS;
  const keywords = ordered(list);
  TABLE_ORDER.set(keywords, order);
  return keywords;
}

// ---- Characters ----

/** A character as the machine's byte: ASCII, half-width kana (A1h-DFh), ¥ (5Ch). */
export function charCode(c: string): number | undefined {
  const n = c.codePointAt(0) ?? 0;
  if (n >= 0x20 && n < 0x7f) return n;
  if (c === "¥") return 0x5c;
  if (n >= 0xff61 && n <= 0xff9f) return 0xa1 + n - 0xff61;
  return undefined;
}

/** Bytes as a list shows them; \xNN for those with no character. */
export function shownText(bytes: Uint8Array): string {
  let s = "";
  // 5Ch is ¥ on the machine; a backslash here is always the start of \xNN.
  for (const b of bytes) s += b === 0x5c ? "¥" : b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : b >= 0xa1 && b <= 0xdf ? String.fromCharCode(0xff61 + b - 0xa1) : `\\x${b.toString(16).padStart(2, "0")}`;
  return s;
}

// ---- The program ----

const LINE_WORDS = new Set(["GOTO", "GOSUB", "THEN", "ELSE", "RESTORE"]);

/**
 * A line's text after its number in the machine's form, as the ROM makes it of a typed line
 * (BasicImage.Tokens, with the spaces as typing on the PC-G850V keeps them: the one after the
 * line number goes, one before and one after a keyword go, but none at the start of a statement,
 * and a line number after GOTO and the like may have spaces before it). An Error for a
 * character the machine does not have.
 */
export function tokenize(text: string, number: number, keywords: Keywords = DEFAULT_KEYWORDS): number[] {
  const out: number[] = [];
  const put = (c: string): void => {
    const b = charCode(c);
    if (b === undefined) throw new Error(L(`${number} 行: 本体にない文字「${c}」があります。`, `Line ${number}: the character "${c}" is not on the machine.`));
    out.push(b);
  };
  const verbatim = (rest: string): void => { for (const c of rest) put(c); };
  // How many of the bytes at the end are plain characters: one space among them right before a
  // keyword goes, but none at the start of a statement (": PRINT" and ":  PRINT" keep theirs).
  let plain = 0;
  const dropSpace = (): void => {
    let run = 0;
    while (run < plain && out[out.length - 1 - run] === 0x20) run++;
    if (run === 0 || out.length === run || out[out.length - 1 - run] === 0x3a) return;
    out.pop(); plain--;
  };
  // The space after the line number ("10  PRINT" keeps one).
  let i = text[0] === " " ? 1 : 0;
  let lineNumbers = false;
  // The rest of a name (letters and digits, in capitals): the ROM looks for no keyword inside a name (SCORE is not SC OR E).
  const nameRest = (): void => { while (i < text.length && /[A-Za-z0-9]/.test(text[i])) { put(text[i].toUpperCase()); i++; plain++; } };
  while (i < text.length) {
    const c = text[i];
    if (c === "\"") {
      let end = text.indexOf("\"", i + 1);
      end = end < 0 ? text.length : end + 1;
      verbatim(text.slice(i, end)); i = end; lineNumbers = false; plain = 0;
      continue;
    }
    if (c === "'") {
      // The ROM puts a colon before it, even after one.
      out.push(0x3a);
      verbatim(text.slice(i));
      break;
    }
    // A label (*NAME) at the start of the line or where a line number may be stays as letters (*ENDING is not * END ING).
    if (c === "*" && (lineNumbers || out.every(b => b === 0x20))) { put(c); i++; plain++; nameRest(); continue; }
    if (lineNumbers) {
      if (/[0-9]/.test(c)) {
        let j = i;
        while (j < text.length && /[0-9]/.test(text[j])) j++;
        const line = Number(text.slice(i, j));
        if (line <= 65279) { out.push(0x1f, line >> 8, line & 0xff); i = j; plain = 0; continue; }
        // A number no line can have stays as digits.
        lineNumbers = false;
      } else if (c === ",") { out.push(0x2c); i++; plain = 0; continue; }
      else if (c === " ") { out.push(0x20); i++; plain++; continue; }
      else lineNumbers = false;
    }
    // A number as one piece (8E0THEN: the exponent is the number's, THEN a keyword), and a hexadecimal one after &H.
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(text[i + 1] ?? ""))) {
      let j = i;
      while (j < text.length && /[0-9.]/.test(text[j])) j++;
      const e = /^[Ee][+-]?[0-9]+/.exec(text.slice(j));
      if (e) j += e[0].length;
      for (; i < j; i++) { put(text[i].toUpperCase()); plain++; }
      continue;
    }
    if (c === "&" && /[Hh]/.test(text[i + 1] ?? "")) {
      put("&"); put("H"); i += 2; plain += 2;
      while (i < text.length && /[0-9A-Fa-f]/.test(text[i])) { put(text[i].toUpperCase()); i++; plain++; }
      continue;
    }
    if (/[A-Za-z]/.test(c)) {
      const upper = text.slice(i, i + 12).toUpperCase();
      // A word cut with a period (P.): the first keyword of the ROM's table with those letters, as typing makes it
      // (it wins over a whole keyword: PI. is PIOSET). Letters no keyword starts with stay as they are, and so does
      // a period after a whole keyword that comes first (SQR.25 is SQR .25).
      const letters = /^[A-Za-z]+/.exec(text.slice(i))![0];
      let cut = text[i + letters.length] === "." ? abbreviation(letters, TABLE_ORDER.get(keywords) ?? KEYWORD_ORDER) : undefined;
      if (cut === letters.toUpperCase()) cut = undefined;
      const short = cut === undefined ? undefined : keywords.find(([w]) => w === cut);
      const found = short ?? keywords.find(([w]) => upper.startsWith(w));
      if (found) {
        const [name, code] = found;
        dropSpace();
        // The ROM puts a colon before ELSE, even after one.
        if (name === "ELSE") out.push(0x3a);
        out.push(0xfe, code); i += short ? letters.length + 1 : name.length; plain = 0;
        // One space after a keyword goes ("PRINT  A" keeps one).
        if (text[i] === " ") i++;
        if (name === "REM") { verbatim(text.slice(i)); break; }
        if (name === "DATA") {
          // DATA runs to a colon outside a string.
          let j = i, quoted = false;
          while (j < text.length && (quoted || text[j] !== ":")) { if (text[j] === "\"") quoted = !quoted; j++; }
          verbatim(text.slice(i, j)); i = j;
          continue;
        }
        lineNumbers = LINE_WORDS.has(name);
        continue;
      }
      put(c.toUpperCase()); i++; plain++; nameRest();
      continue;
    }
    put(c); i++; plain++;
  }
  return out;
}

export interface BuiltProgram {
  /** The lines and the closing FFh. */
  readonly image: Uint8Array;
  readonly numbers: number[];
  /** Lines of the source left out (no line number); characters the machine does not have are errors. */
  readonly skipped: number;
}

/**
 * Source text as the program's bytes in RAM (BasicImage.Build): lines in the order of their
 * numbers (the last of two with one number wins), FFh at the end. An Error for a line the
 * machine would not take.
 */
export function buildProgram(source: string, keywords: Keywords = DEFAULT_KEYWORDS): BuiltProgram {
  const lines = new Map<number, number[]>();
  let skipped = 0;
  for (const raw of source.replace(/^﻿/, "").replace(/\r\n?/g, "\n").replace(/\u001a/g, "").split("\n")) {
    const line = raw.replace(/\t/g, " ").replace(/[ ]+$/, "");
    if (line.trim() === "") continue;
    const m = /^ *([0-9]+)/.exec(line);
    if (!m) { skipped++; continue; }
    const number = Number(m[1]);
    if (number < 1 || number > 65279) throw new Error(L(`行番号は 1〜65279 です: ${line}`, `Line numbers are 1 to 65279: ${line}`));
    const body = tokenize(line.slice(m[0].length), number, keywords);
    if (body.length + 1 > 255) throw new Error(L(`${number} 行が長すぎます（中間コードで ${body.length + 1} バイト。255 バイトまで）。`, `Line ${number} is too long (${body.length + 1} bytes as tokens; 255 at most).`));
    lines.set(number, body);
  }
  const numbers = [...lines.keys()].sort((a, b) => a - b);
  const image: number[] = [];
  for (const n of numbers) { const body = lines.get(n)!; image.push(n >> 8, n & 0xff, body.length + 1, ...body, 0x0d); }
  image.push(0xff);
  return { image: Uint8Array.from(image), numbers, skipped };
}

/** The lines of a program read from `address` (the first line's first byte) up to its FFh. */
export function parseProgram(bytes: Uint8Array, address: number): BasicLine[] {
  const lines: BasicLine[] = [];
  let at = 0;
  while (at + 3 <= bytes.length && bytes[at] !== 0xff) {
    const number = bytes[at] << 8 | bytes[at + 1], length = bytes[at + 2];
    if (length < 1 || at + 3 + length > bytes.length) break;
    lines.push({ number, address: address + at, first: address + at + 3, length });
    at += 3 + length;
  }
  return lines;
}

/** Where the program is: its first line, its closing FFh, and the bottom of the variables. */
export async function programArea(read: Read): Promise<{ start: number; end: number; bottom: number }> {
  const p = await read(START_POINTER, 4), v = await read(VARIABLE_BOTTOM, 2);
  return { start: word(p, 0) + 1, end: word(p, 2), bottom: word(v, 0) };
}

/** The lines of the program in RAM. */
export async function readProgram(read: Read): Promise<{ lines: BasicLine[]; bytes: Uint8Array; start: number }> {
  const { start, end } = await programArea(read);
  if (start < 0x100 || end < start || end >= 0x8000) return { lines: [], bytes: new Uint8Array(0), start };
  const bytes = await read(start, end - start + 1);
  return { lines: parseProgram(bytes, start), bytes, start };
}

/**
 * Puts a program into RAM in place of the one there, as if every line had been typed in PRO
 * mode (BasicImage.Load). The variables are left as they are.
 */
export async function writeProgram(read: Read, write: (address: number, data: Uint8Array) => Promise<void>, image: Uint8Array): Promise<{ start: number; end: number }> {
  const { start, bottom } = await programArea(read);
  const end = start + image.length - 1;
  if (start < 0x100 || start >= 0x8000 || bottom <= start || bottom > 0x8000) throw new Error(L("BASIC のプログラム領域が見つかりません（RAM が初期化されていないようです）。", "The BASIC program area was not found (RAM does not seem to be set up)."));
  if (end + MARGIN >= bottom) throw new Error(L(`空きが足りません（${image.length} バイト必要、空き ${bottom - MARGIN - start} バイト）。`, `Not enough free memory (${image.length} bytes needed, ${bottom - MARGIN - start} free).`));
  await write(start, image);
  await write(END_POINTER, Uint8Array.of(end & 0xff, end >> 8));
  return { start, end };
}

// ---- Numbers ----

/**
 * A number as BASIC keeps it (8 bytes): exponent hundreds and tens, exponent units and the
 * sign (8: minus), ten BCD digits d.ddddddddd, 00h. The exponent is ten's complement (999 is -1).
 */
export function formatNumber(bytes: Uint8Array): string {
  if (bytes.length < 7) return "?";
  const nibbles = [bytes[0] >> 4, bytes[0] & 15, bytes[1] >> 4];
  if (nibbles.some(n => n > 9)) return "?";
  let exponent = nibbles[0] * 100 + nibbles[1] * 10 + nibbles[2];
  if (exponent >= 500) exponent -= 1000;
  const negative = (bytes[1] & 8) !== 0;
  let digits = "";
  for (let i = 2; i < 7; i++) digits += (bytes[i] >> 4).toString(16) + (bytes[i] & 15).toString(16);
  if (/[^0-9]/.test(digits)) return "?";
  digits = digits.replace(/0+$/, "");
  if (digits === "") return "0";
  const sign = negative ? "-" : "";
  if (exponent >= 0 && exponent < 10) {
    const whole = digits.slice(0, exponent + 1).padEnd(exponent + 1, "0");
    const fraction = digits.slice(exponent + 1);
    return sign + whole + (fraction ? "." + fraction : "");
  }
  if (exponent < 0 && exponent >= -10) return sign + "0." + "0".repeat(-exponent - 1) + digits;
  const e = Math.abs(exponent).toString().padStart(2, "0");
  return `${sign}${digits[0]}${digits.length > 1 ? "." + digits.slice(1) : ""}E${exponent < 0 ? "-" : "+"}${e}`;
}

/** A number typed (12, -1.5, 1E10, &HFF) as BASIC keeps it: 10 digits, rounded. An Error with why it cannot be. */
export function encodeNumber(typed: string): Uint8Array {
  let s = typed.trim();
  const hex = /^&H([0-9A-F]+)$/i.exec(s);
  if (hex) s = BigInt("0x" + hex[1]).toString();
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:E([+-]?\d{1,4}))?$/i.exec(s);
  if (!m || (m[2] + (m[3] ?? "")) === "") throw new Error(L(`数値ではありません: ${typed}`, `Not a number: ${typed}`));
  const out = new Uint8Array(8);
  let digits = m[2] + (m[3] ?? "");
  let exponent = m[2].length - 1 + Number(m[4] ?? 0);
  const leading = /^0*/.exec(digits)![0].length;
  digits = digits.slice(leading);
  exponent -= leading;
  if (digits === "") return out;
  if (digits.length > 10) {
    const up = digits[10] >= "5";
    digits = digits.slice(0, 10);
    if (up) {
      digits = (BigInt(digits) + 1n).toString();
      if (digits.length > 10) { digits = digits.slice(0, 10); exponent++; }
    }
  }
  if (exponent > 99 || exponent < -99) throw new Error(L(`大きすぎるか小さすぎます（1E-99〜9.999999999E+99）: ${typed}`, `Out of range (1E-99 to 9.999999999E+99): ${typed}`));
  digits = digits.padEnd(10, "0");
  const e = ((exponent % 1000) + 1000) % 1000;
  out[0] = Math.floor(e / 100) << 4 | Math.floor(e / 10) % 10;
  out[1] = (e % 10) << 4 | (m[1] === "-" ? 8 : 0);
  for (let i = 0; i < 5; i++) out[2 + i] = Number(digits[i * 2]) << 4 | Number(digits[i * 2 + 1]);
  return out;
}

/** A string typed, with or without quotes, as the machine's bytes; \xNN is the byte NN. */
export function encodeString(typed: string): Uint8Array {
  let s = typed;
  const trimmed = typed.trim();
  if (trimmed.length >= 2 && trimmed.startsWith("\"") && trimmed.endsWith("\"")) {
    // As the list shows it (JSON), or just quoted.
    try { s = String(JSON.parse(trimmed)); } catch { s = trimmed.slice(1, -1); }
  }
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const escape = /^\\x([0-9a-f]{2})/i.exec(s.slice(i, i + 4));
    if (escape) { out.push(parseInt(escape[1], 16)); i += 3; continue; }
    const b = charCode(s[i]);
    if (b === undefined) throw new Error(L(`本体にない文字です: ${s[i]}`, `Not a character of the machine: ${s[i]}`));
    out.push(b);
  }
  if (out.includes(0)) throw new Error(L("文字列に 00h は入りません。", "A string cannot hold 00h."));
  return Uint8Array.from(out);
}

/** A string up to its first 00h, as a list shows it (in quotes). */
function stringValue(bytes: Uint8Array): string {
  const end = bytes.indexOf(0);
  return JSON.stringify(shownText(end < 0 ? bytes : bytes.subarray(0, end)));
}

// ---- Variables ----

/** The name of a variable of the area by its two bytes: the second has the kind in it (18.5.3). */
function recordName(first: number, second: number): { name: string; kind: "number" | "string" | "numbers" | "strings" } | undefined {
  if (first < 0x41 || first > 0x5a) return undefined;
  const a = String.fromCharCode(first);
  const ch = (c: number): string | undefined => (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5a) ? String.fromCharCode(c) : undefined;
  if (second === 0x80) return { name: a, kind: "numbers" };
  if (second === 0xa0) return { name: a, kind: "strings" };
  let c: string | undefined;
  if ((c = ch(second))) return { name: a + c, kind: "number" };
  if ((c = ch(second - 0x40))) return { name: a + c, kind: "string" };
  if ((c = ch(second - 0x80))) return { name: a + c, kind: "numbers" };
  if ((c = ch((second + 0x40) & 0xff))) return { name: a + c, kind: "strings" };
  return undefined;
}

/** The fixed variables A-Z (or A$-Z$) from the 208 bytes at 7800h. */
export function parseFixed(bytes: Uint8Array): BasicVariable[] {
  const out: BasicVariable[] = [];
  for (let i = 0; i < 26; i++) {
    const address = FIXED_A - i * 8, at = address - 0x7800, v = bytes.subarray(at, at + 8);
    const letter = String.fromCharCode(0x41 + i);
    if (v[0] === 0xf5) out.push({ name: letter + "$", kind: "string", fixed: true, value: stringValue(v.subarray(1, 8)), place: { address: address + 1, length: 7, type: "fixed" } });
    else out.push({ name: letter, kind: "number", fixed: true, value: formatNumber(v), place: { address, length: 8, type: "number" } });
  }
  return out;
}

/** The variables of the area read from `address` (the bottom, [79FCh]) up to 76FFh. */
export function parseArea(bytes: Uint8Array, address: number): BasicVariable[] {
  const out: BasicVariable[] = [];
  for (let r = 0; r + 7 <= bytes.length;) {
    const named = recordName(bytes[r], bytes[r + 1]);
    const length = bytes[r + 2] << 8 | bytes[r + 3];
    if (!named || length < 3 || r + 4 + length > bytes.length) break;
    const last = bytes[r + 4], firstMax = bytes[r + 5], size = bytes[r + 6], values = r + 7;
    const at = (i: number): number => address + values + i * size;
    const valueOf = (i: number): string => named.kind === "number" || named.kind === "numbers" ? formatNumber(bytes.subarray(values + i * 8, values + i * 8 + 8)) : stringValue(bytes.subarray(values + i * size, values + (i + 1) * size));
    const placeOf = (i: number): Place => ({ address: at(i), length: size, type: named.kind === "number" || named.kind === "numbers" ? "number" : "string" });
    if (named.kind === "number" || named.kind === "string") {
      out.push({ name: named.name + (named.kind === "string" ? "$" : ""), kind: named.kind, value: valueOf(0), place: placeOf(0) });
    } else {
      // A one-dimensional array is (0, n): its first maximum is 0.
      const count = Math.floor((length - 3) / Math.max(1, size));
      const elements: Array<{ index: string; value: string; place: Place }> = [];
      for (let i = 0; i < count && i < (firstMax + 1) * (last + 1); i++) {
        const index = firstMax === 0 ? `(${i})` : `(${Math.floor(i / (last + 1))},${i % (last + 1)})`;
        elements.push({ index, value: valueOf(i), place: placeOf(i) });
      }
      out.push({ name: named.name + (named.kind === "strings" ? "$" : "") + "()", kind: "array", value: firstMax === 0 ? `(${last})` : `(${firstMax},${last})`, elements });
    }
    r += 4 + length;
  }
  return out;
}

/**
 * The letters A-Z the program uses as fixed variables (A or A$, not A( ), from its tokens:
 * keywords FE xx, line numbers 1F and 2 bytes, strings, REM and ' to the end of the line,
 * DATA to a colon; numbers are digits as typed.
 */
export function usedLetters(bytes: Uint8Array): Set<string> {
  const used = new Set<string>();
  for (const line of parseProgram(bytes, 0)) {
    const end = line.first + line.length - 1;
    for (let i = line.first; i < end;) {
      const b = bytes[i];
      if (b === 0x27) break;
      if (b === 0x1f) { i += 3; continue; }
      if (b === 0x22) { i++; while (i < end && bytes[i] !== 0x22) i++; i++; continue; }
      if (b === 0xfe) {
        const keyword = bytes[i + 1];
        i += 2;
        if (keyword === 0x59) break; // REM
        if (keyword === 0x5e) { // DATA: its items are not variables
          for (let quote = false; i < end && (quote || bytes[i] !== 0x3a); i++) if (bytes[i] === 0x22) quote = !quote;
        }
        continue;
      }
      if (b === 0x26) { i++; while (i < end && /[0-9A-FH]/.test(String.fromCharCode(bytes[i]))) i++; continue; } // &HEF
      if (b >= 0x41 && b <= 0x5a) {
        let j = i + 1;
        while (j < end && ((bytes[j] >= 0x41 && bytes[j] <= 0x5a) || (bytes[j] >= 0x30 && bytes[j] <= 0x39))) j++;
        // A( is an array, AB a variable of the area; A and A$ are the fixed one.
        if (j === i + 1 && bytes[j] !== 0x28 && !(bytes[j] === 0x24 && bytes[j + 1] === 0x28)) used.add(String.fromCharCode(b));
        i = j;
        continue;
      }
      // A number (1E5 is no variable E).
      if ((b >= 0x30 && b <= 0x39) || b === 0x2e) { i++; while (i < end && /[0-9.E]/.test(String.fromCharCode(bytes[i]))) i++; continue; }
      i++;
    }
  }
  return used;
}

/** Whether a list shows the variable: of A-Z, the ones the program uses and any that is not 0. */
export function isShown(v: BasicVariable, letters: ReadonlySet<string>): boolean {
  return !v.fixed || letters.has(v.name.replace("$", "")) || (v.value !== "0" && v.value !== "\"\"");
}

/** The variables in RAM, in the order of their names, and the letters the program uses. */
export async function readBasicVariables(read: Read, top = VARIABLE_TOP): Promise<{ variables: BasicVariable[]; letters: Set<string> }> {
  const variables = parseFixed(await read(0x7800, 0xd0));
  const { bottom } = await programArea(read);
  if (bottom >= 0x100 && bottom < top) variables.push(...parseArea(await read(bottom, top - bottom), bottom));
  variables.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const program = await readProgram(read);
  return { variables, letters: usedLetters(program.bytes) };
}

/** The variable or array element called `name` (S, B$, P(1), in any case), with its value and place. */
export function findVariable(variables: readonly BasicVariable[], name: string): { value: string; place?: Place } | undefined {
  const key = name.toUpperCase().replace(/\s+/g, "");
  const element = /^([A-Z][A-Z0-9]*?)([$]?)(\(.+\))$/.exec(key);
  // Only the first two letters of a name count (ABC is AB).
  if (element) return variables.find(v => v.kind === "array" && v.name === element[1].slice(0, 2) + element[2] + "()")?.elements?.find(e => e.index === element[3]);
  const plain = /^([A-Z][A-Z0-9]*?)([$]?)$/.exec(key);
  return plain ? variables.find(v => v.kind !== "array" && v.name === plain[1].slice(0, 2) + plain[2]) : undefined;
}

/** The bytes that set a value where it is: a number, or a string that fits (padded with 00h). An Error with why not. */
export function encodeValue(place: Place, typed: string): Uint8Array {
  if (place.type === "number") return encodeNumber(typed);
  const bytes = encodeString(typed);
  if (bytes.length > place.length) throw new Error(L(`文字列が長すぎます（${place.length} 文字まで、入力は ${bytes.length} 文字）。`, `The string is too long (${place.length} characters at most, ${bytes.length} were entered).`));
  const out = new Uint8Array(place.length);
  out.set(bytes);
  return out;
}

/** The BASIC line number that each line of the source starts with (undefined for none). */
export function sourceLineNumbers(source: string): Array<number | undefined> {
  return source.replace(/\r\n?/g, "\n").split("\n").map(l => {
    const m = /^\s*(\d+)/.exec(l);
    return m ? Number(m[1]) : undefined;
  });
}
