// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/emu/asmValues.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The values a machine-code debugger reads and changes, named the same way in VS Code's
// debug view, the panel's lists and watches and the debug panel:
//   A F BC DE HL IX IY SP PC AF' BC' DE' HL' I R    the Z80's registers (AF, B, C, D, E, H, L, IXH ... too)
//   CY Z S PV                                      the flags carry, zero, sign, parity/overflow (0 or 1)
//   [expr] or (expr), with :2 for a word           memory, little-endian; (HL) and (IX+5) as the assembler writes them
// expr is made of numbers, registers and the program's symbols.
import { evaluate } from "../asm/expression";
import { L } from "../l10n";
import { EmulatorClient, Registers } from "./client";
import { parseNumber, Program } from "./program";

/** The registers by name and their width; the halves of the pairs are read from them. */
export const REGISTER_BITS: Readonly<Record<string, number>> = {
  A: 8, F: 8, B: 8, C: 8, D: 8, E: 8, H: 8, L: 8, AF: 16, BC: 16, DE: 16, HL: 16, IX: 16, IY: 16, SP: 16, PC: 16,
  "AF'": 16, "BC'": 16, "DE'": 16, "HL'": 16, I: 8, R: 8, IXH: 8, IXL: 8, IYH: 8, IYL: 8
};
/** The flags by name: their bit in F. */
export const FLAGS: Readonly<Record<string, number>> = { CY: 0x01, PV: 0x04, Z: 0x40, S: 0x80 };
/** The registers a list shows, in order. */
export const REGISTER_LIST = ["A", "F", "BC", "DE", "HL", "IX", "IY", "SP", "PC", "AF'", "BC'", "DE'", "HL'", "I", "R"];

/** The halves: which pair, and whether the high byte. */
const HALVES: Readonly<Record<string, [string, boolean]>> = {
  B: ["BC", true], C: ["BC", false], D: ["DE", true], E: ["DE", false], H: ["HL", true], L: ["HL", false],
  IXH: ["IX", true], IXL: ["IX", false], IYH: ["IY", true], IYL: ["IY", false]
};

export type Target =
  | { readonly kind: "register"; readonly name: string }
  | { readonly kind: "flag"; readonly name: string }
  | { readonly kind: "memory"; readonly address: number; readonly size: number };

/** 8 bits as 2 digits, 16 as 4. */
export function hexValue(value: number, bits: number): string {
  return value.toString(16).toUpperCase().padStart(Math.ceil(bits / 4), "0") + "h";
}

/** "1234h（4660）", or "1234h (4660)" in English. */
export function hexAndDecimal(value: number, bits: number): string {
  return L(`${hexValue(value, bits)}（${value}）`, `${hexValue(value, bits)} (${value})`);
}

/** A register's value, the halves and AF too. */
export function registerValue(registers: Registers, name: string): number {
  const r = registers as unknown as Record<string, number>;
  const key = name.toUpperCase();
  if (key === "AF") return (registers.A << 8) | registers.F;
  const half = HALVES[key];
  if (half) return half[1] ? r[half[0]] >> 8 : r[half[0]] & 0xff;
  return r[key];
}

const isRegister = (key: string): boolean => key in REGISTER_BITS;

/** An expression of numbers, registers and the program's symbols. */
export function evaluateExpression(text: string, registers: Registers | undefined, program: Program | undefined): bigint {
  const n = parseNumber(text);
  if (n !== undefined) return BigInt(n);
  return evaluate(text.trim().replace(/&H(?=[0-9A-F])/gi, "$").replace(/\b(AF|BC|DE|HL)'/gi, "$1_ALT"), name => {
    const key = name.toUpperCase().replace(/_ALT$/, "'");
    // A program's own symbol comes first: a register name is no symbol of the assembler.
    const v = program?.symbols.get(key);
    if (v !== undefined) return v;
    if (registers && isRegister(key)) return BigInt(registerValue(registers, key));
    throw new Error(L(`${name} は変数でもレジスタでもシンボルでもありません。`, `${name} is not a variable, a register or a symbol.`));
  }, registers?.PC ?? 0);
}

/** The inside of text wholly in one pair of these brackets, and the size after it. */
function enclosed(text: string, open: string, close: string): { inner: string; size: number } | undefined {
  const m = /^(.*?)\s*(?::\s*([12]))?$/s.exec(text.trim())!;
  const s = m[1];
  if (!s.startsWith(open) || !s.endsWith(close) || s.length < 3) return undefined;
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === open) depth++;
    else if (s[i] === close && --depth === 0 && i < s.length - 1) return undefined;
  }
  return depth === 0 ? { inner: s.slice(1, -1), size: Number(m[2] ?? 1) } : undefined;
}

/** What a name or [..] or (..) stands for; undefined when it is only an expression. */
export function targetOf(text: string, registers: Registers, program: Program | undefined): Target | undefined {
  const key = text.trim().toUpperCase();
  if (!program?.symbols.has(key)) {
    if (isRegister(key)) return { kind: "register", name: key };
    if (key in FLAGS) return { kind: "flag", name: key };
  }
  const memory = enclosed(text, "[", "]") ?? enclosed(text, "(", ")");
  if (memory) return { kind: "memory", address: Number(BigInt.asUintN(16, evaluateExpression(memory.inner, registers, program))), size: memory.size };
  return undefined;
}

export function bitsOf(target: Target): number {
  return target.kind === "memory" ? target.size * 8 : target.kind === "flag" ? 1 : REGISTER_BITS[target.name] ?? 8;
}

export async function readTarget(client: EmulatorClient, target: Target, registers: Registers): Promise<number> {
  if (target.kind === "register") return registerValue(registers, target.name);
  if (target.kind === "flag") return (registers.F & FLAGS[target.name]) !== 0 ? 1 : 0;
  const bytes = await client.read(target.address, target.size);
  return [...bytes].reduce((v, b, i) => v + b * 2 ** (8 * i), 0);
}

/** A value as typed over what a list shows: a number, "FFh", "40h（64）", or an expression. */
function typedValue(text: string, registers: Registers, program: Program | undefined): number {
  const shown = /^\s*([0-9A-F]+h|\d+)\s*[（(]-?\d+[）)].*$/i.exec(text);
  const s = (shown ? shown[1] : text).trim();
  if (s === "") throw new Error(L("値がありません。", "There is no value."));
  const plain = parseNumber(s);
  if (plain !== undefined) return plain;
  const hex = /^([0-9A-F]+)h$/i.exec(s);
  if (hex && !program?.symbols.has(s.toUpperCase())) return parseInt(hex[1], 16);
  return Number(evaluateExpression(s, registers, program));
}

/** The value in that many bits; a negative one as two's complement. An Error when it does not fit. */
function fit(value: number, bits: number): number {
  const limit = 2 ** bits;
  if (!Number.isInteger(value) || value >= limit || value < -limit / 2) {
    throw new Error(L(`${bits} ビットに入りません（0〜${hexValue(limit - 1, bits)}）: ${value}`, `Does not fit in ${bits} bits (0 to ${hexValue(limit - 1, bits)}): ${value}`));
  }
  return value < 0 ? value + limit : value;
}

function mustBeStopped(client: EmulatorClient): void {
  if (client.running) throw new Error(L("止めているときだけ書き換えられます。", "Values can be changed only while it is stopped."));
}

/** Sets a register by name: the halves and AF go into their pairs. */
export async function setRegister(client: EmulatorClient, name: string, value: number): Promise<void> {
  const key = name.toUpperCase();
  const registers = await client.registers();
  if (key === "AF") { await client.setRegister("A", value >> 8); await client.setRegister("F", value & 0xff); return; }
  const half = HALVES[key];
  if (half) {
    const whole = registerValue(registers, half[0]);
    await client.setRegister(half[0], half[1] ? (value << 8) | (whole & 0xff) : (whole & 0xff00) | value);
    return;
  }
  await client.setRegister(key, value);
}

/** [expr] alone takes bytes too, 03 04 FF or "ABC": a label's. */
export async function writeTyped(client: EmulatorClient, target: Target, typed: string, program: Program | undefined): Promise<number> {
  if (target.kind === "memory" && target.size === 1 && (/^\s*"/.test(typed) || /^\s*[0-9A-F]{2}(\s+[0-9A-F]{2})+\s*$/i.test(typed))) {
    mustBeStopped(client);
    await client.write(target.address, parseBytes(typed));
    return readTarget(client, target, await client.registers());
  }
  return writeTarget(client, target, typed, program);
}

/** Sets a register, flag or memory, and returns the value it then has. */
export async function writeTarget(client: EmulatorClient, target: Target, typed: string, program: Program | undefined): Promise<number> {
  mustBeStopped(client);
  const registers = await client.registers();
  const bits = bitsOf(target);
  const value = typedValue(typed, registers, program);
  if (target.kind === "flag") {
    if (value !== 0 && value !== 1) throw new Error(L("フラグは 0 か 1 です。", "A flag is 0 or 1."));
    const flag = FLAGS[target.name];
    await client.setRegister("F", value ? registers.F | flag : registers.F & ~flag);
  } else if (target.kind === "register") await setRegister(client, target.name, fit(value, bits));
  else {
    let rest = fit(value, bits);
    const bytes = new Uint8Array(target.size);
    for (let i = 0; i < target.size; i++) { bytes[i] = rest & 0xff; rest = Math.floor(rest / 256); }
    await client.write(target.address, bytes);
  }
  return readTarget(client, target, await client.registers());
}

/** Bytes as typed over a label's: 03 04 FF (hexadecimal), or "text". */
export function parseBytes(typed: string): Uint8Array {
  const s = typed.trim().replace(/^[0-9A-F]{4}h:\s*/i, "");
  const quoted = /^"(.*)"$/s.exec(s);
  if (quoted) {
    const codes = [...quoted[1]].map(c => c.charCodeAt(0));
    if (codes.length === 0 || codes.some(c => c < 0x20 || c > 0x7e)) throw new Error(L("文字列は半角の英数字と記号だけです。", "Text must be printable ASCII."));
    return Uint8Array.from(codes);
  }
  const parts = s.split(/[\s,]+/).filter(p => p !== "").map(p => /^(?:\$|&H?|0x)?([0-9A-F]{1,2})h?$/i.exec(p));
  if (parts.length === 0 || parts.some(p => !p)) throw new Error(L("バイトは 03 04 FF のように 16 進で、文字は \"ABC\" のように書きます。", "Write bytes in hexadecimal, 03 04 FF, or text as \"ABC\"."));
  return Uint8Array.from(parts.map(p => parseInt(p![1], 16)));
}

/** Writes bytes at a label of the program. */
export async function writeLabel(client: EmulatorClient, program: Program, name: string, typed: string): Promise<void> {
  mustBeStopped(client);
  // The name as shown first (sdasz80's labels keep their case, msg and MSG are two), then as g850asm keeps it.
  const label = program.labels.find(([n]) => n === name) ?? program.labels.find(([n]) => n === name.toUpperCase());
  if (!label) throw new Error(L(`ラベル ${name} はありません。`, `There is no label ${name}.`));
  await client.write(label[1], parseBytes(typed));
}
