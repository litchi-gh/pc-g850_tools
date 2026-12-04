// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/asm/hover.ts (2026-12-01) and made over for the PC-G850 (Z80).
// What a word in an assembly source is: an instruction or directive, a register or a condition, or a name of the
// program.
import { L } from "../l10n";
import { DIRECTIVES } from "./assembler";
import { nameAt, Span } from "./definition";
import { INSTRUCTIONS } from "./instructions";

/** What the instructions do, d the first operand and s the second. */
export const OPERATIONS: Readonly<Record<string, string>> = {
  LD: "d ← s", PUSH: "SP ← SP - 2, (SP) ← d", POP: "d ← (SP), SP ← SP + 2", EX: "d ↔ s", EXX: "BC DE HL ↔ BC' DE' HL'",
  LDI: "(DE) ← (HL), DE++, HL++, BC--", LDIR: "LDI until BC = 0", LDD: "(DE) ← (HL), DE--, HL--, BC--", LDDR: "LDD until BC = 0",
  ADD: "d ← d + s", ADC: "d ← d + s + C", SUB: "A ← A - s", SBC: "d ← d - s - C", AND: "A ← A ∧ s", OR: "A ← A ∨ s", XOR: "A ← A ⊻ s", CP: "A - s → flags",
  INC: "d ← d + 1", DEC: "d ← d - 1", CPL: "A ← ~A", NEG: "A ← 0 - A", CCF: "C ← ~C", SCF: "C ← 1",
  RLCA: "C ← 7 6 5 4 3 2 1 0 ← 7", RLA: "C ← 7 6 5 4 3 2 1 0 ← C", RRCA: "0 → 7 6 5 4 3 2 1 0 → C", RRA: "C → 7 6 5 4 3 2 1 0 → C",
  RLC: "C ← 7 6 5 4 3 2 1 0 ← 7", RL: "C ← 7 6 5 4 3 2 1 0 ← C", RRC: "0 → 7 6 5 4 3 2 1 0 → C", RR: "C → 7 6 5 4 3 2 1 0 → C",
  SLA: "C ← 7 6 5 4 3 2 1 0 ← 0", SLL: "C ← 7 6 5 4 3 2 1 0 ← 1", SL1: "C ← 7 6 5 4 3 2 1 0 ← 1", SRA: "7 → 7 6 5 4 3 2 1 0 → C", SRL: "0 → 7 6 5 4 3 2 1 0 → C",
  BIT: "Z ← ~s[b]", SET: "s[b] ← 1", RES: "s[b] ← 0",
  JP: "PC ← d", JR: "PC ← e", DJNZ: "B ← B - 1, B ≠ 0: PC ← e", CALL: "SP ← SP - 2, (SP) ← PC, PC ← d", RET: "PC ← (SP), SP ← SP + 2", RST: "CALL p",
  IN: "d ← port s", OUT: "port d ← s"
};

/** The registers and conditions, with what they hold. */
export const REGISTERS: Readonly<Record<string, { readonly ja: string; readonly en: string }>> = {
  A: { ja: "アキュムレータ（8 ビット）", en: "Accumulator (8 bits)" },
  F: { ja: "フラグ（S Z - H - P/V N C）", en: "Flags (S Z - H - P/V N C)" },
  B: { ja: "8 ビット（BC の上位）。DJNZ の回数", en: "8 bits (the high half of BC). The count of DJNZ" },
  C: { ja: "8 ビット（BC の下位）。IN/OUT (C) のポート。条件ではキャリー = 1", en: "8 bits (the low half of BC). The port of IN/OUT (C). As a condition: carry = 1" },
  D: { ja: "8 ビット（DE の上位）", en: "8 bits (the high half of DE)" },
  E: { ja: "8 ビット（DE の下位）", en: "8 bits (the low half of DE)" },
  H: { ja: "8 ビット（HL の上位）", en: "8 bits (the high half of HL)" },
  L: { ja: "8 ビット（HL の下位）", en: "8 bits (the low half of HL)" },
  I: { ja: "割り込みベクタの上位", en: "High byte of the interrupt vector" },
  R: { ja: "リフレッシュカウンタ", en: "Refresh counter" },
  AF: { ja: "A とフラグ（PUSH、POP、EX AF,AF'）", en: "A and the flags (PUSH, POP, EX AF,AF')" },
  "AF'": { ja: "裏の AF（EX AF,AF' で入れ替える）", en: "The other AF (EX AF,AF' swaps them)" },
  BC: { ja: "16 ビット（B と C）。ブロック転送の回数", en: "16 bits (B and C). The count of the block instructions" },
  DE: { ja: "16 ビット（D と E）。ブロック転送の転送先", en: "16 bits (D and E). Where the block instructions write" },
  HL: { ja: "16 ビット（H と L）。メモリを指す", en: "16 bits (H and L), for addresses" },
  SP: { ja: "スタックポインタ", en: "Stack pointer" },
  IX: { ja: "インデックスレジスタ。(IX+d) で使う", en: "Index register, used as (IX+d)" },
  IY: { ja: "インデックスレジスタ。(IY+d) で使う", en: "Index register, used as (IY+d)" },
  IXH: { ja: "IX の上位 8 ビット（公式ではない）", en: "High half of IX (undocumented)" },
  IXL: { ja: "IX の下位 8 ビット（公式ではない）", en: "Low half of IX (undocumented)" },
  IYH: { ja: "IY の上位 8 ビット（公式ではない）", en: "High half of IY (undocumented)" },
  IYL: { ja: "IY の下位 8 ビット（公式ではない）", en: "Low half of IY (undocumented)" },
  NZ: { ja: "条件: Z = 0（ゼロでない）", en: "Condition: Z = 0 (not zero)" },
  Z: { ja: "条件: Z = 1（ゼロ、等しい）", en: "Condition: Z = 1 (zero, equal)" },
  NC: { ja: "条件: C = 0（キャリーなし）", en: "Condition: C = 0 (no carry)" },
  PO: { ja: "条件: P/V = 0（パリティ奇数、オーバーフローなし）", en: "Condition: P/V = 0 (parity odd, no overflow)" },
  PE: { ja: "条件: P/V = 1（パリティ偶数、オーバーフロー）", en: "Condition: P/V = 1 (parity even, overflow)" },
  P: { ja: "条件: S = 0（正）", en: "Condition: S = 0 (plus)" },
  M: { ja: "条件: S = 1（負）", en: "Condition: S = 1 (minus)" }
};

export interface AsmWord extends Span {
  readonly kind: "instruction" | "directive" | "register" | "name";
  /** In capitals, without a directive's dot; a name as it is written. */
  readonly name: string;
}

/** The word at a column of a line, outside strings, comments and numbers. */
export function asmWordAt(line: string, column: number): AsmWord | undefined {
  const at = nameAt(line, column);
  if (!at) return undefined;
  const upper = at.name.toUpperCase();
  const ahead = line.slice(0, at.start), after = line.slice(at.end);
  // The first word is an instruction unless it is being defined: "name:", "name EQU".
  const first = /^\s*(?:[A-Za-z_.][A-Za-z_0-9.]*\s*:\s*)?$/.test(ahead);
  const defined = first && /^\s*(?::|=|\.?EQU\b)/i.test(after) && (ahead.trim() === "" || !ahead.includes(":"));
  if (first && !defined) {
    if (Object.hasOwn(INSTRUCTIONS, upper)) return { kind: "instruction", name: upper, start: at.start, end: at.end };
    const bare = upper.replace(/^\./, "");
    if (DIRECTIVES.has(bare)) return { kind: "directive", name: bare, start: at.start, end: at.end };
  }
  // "name EQU 10".
  if (/^\.?EQU$/.test(upper) && /^\s*[A-Za-z_.][A-Za-z_0-9.]*\s+$/.test(ahead)) return { kind: "directive", name: "EQU", start: at.start, end: at.end };
  if (!first && Object.hasOwn(REGISTERS, upper)) {
    // AF' is one word.
    const name = upper === "AF" && after.startsWith("'") ? "AF'" : upper;
    return { kind: "register", name, start: at.start, end: at.end + name.length - upper.length };
  }
  return { kind: "name", name: at.name, start: at.start, end: at.end };
}

/** A register's or a condition's explanation. */
export function registerText(name: string): string {
  return L(REGISTERS[name].ja, REGISTERS[name].en);
}
