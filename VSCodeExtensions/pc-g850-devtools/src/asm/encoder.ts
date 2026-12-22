// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/asm/encoder.ts (2026-12-01) and made over for the PC-G850 (Z80).
// Port of Assembler/src/G850Assembler.Core/InstructionEncoder.cs: one Z80 instruction in Zilog mnemonics, so the
// linter reports exactly what g850asm would reject. The length of every form is fixed by its operands' kinds, never by
// their values, so the passes of the assembler settle at once.
import { L } from "../l10n";
import { AssemblyError, evaluate as evaluateExpression, isAfQuote } from "./expression";

export const REGISTERS = ["A", "B", "C", "D", "E", "H", "L", "I", "R", "IXH", "IXL", "IYH", "IYL", "AF", "AF'", "BC", "DE", "HL", "SP", "IX", "IY"] as const;
export const CONDITIONS = ["NZ", "Z", "NC", "C", "PO", "PE", "P", "M"] as const;
const ALU = ["ADD", "ADC", "SUB", "SBC", "AND", "XOR", "OR", "CP"];
const ROTATES = ["RLC", "RRC", "RL", "RR", "SLA", "SRA", "SLL", "SRL"];

export const FIXED_OPCODES: ReadonlyMap<string, readonly number[]> = new Map<string, readonly number[]>([
  ["NOP", [0x00]], ["HALT", [0x76]], ["DI", [0xf3]], ["EI", [0xfb]], ["EXX", [0xd9]], ["DAA", [0x27]], ["CPL", [0x2f]],
  ["SCF", [0x37]], ["CCF", [0x3f]], ["RLCA", [0x07]], ["RRCA", [0x0f]], ["RLA", [0x17]], ["RRA", [0x1f]],
  ["NEG", [0xed, 0x44]], ["RETN", [0xed, 0x45]], ["RETI", [0xed, 0x4d]], ["RRD", [0xed, 0x67]], ["RLD", [0xed, 0x6f]],
  ["LDI", [0xed, 0xa0]], ["CPI", [0xed, 0xa1]], ["INI", [0xed, 0xa2]], ["OUTI", [0xed, 0xa3]],
  ["LDD", [0xed, 0xa8]], ["CPD", [0xed, 0xa9]], ["IND", [0xed, 0xaa]], ["OUTD", [0xed, 0xab]],
  ["LDIR", [0xed, 0xb0]], ["CPIR", [0xed, 0xb1]], ["INIR", [0xed, 0xb2]], ["OTIR", [0xed, 0xb3]],
  ["LDDR", [0xed, 0xb8]], ["CPDR", [0xed, 0xb9]], ["INDR", [0xed, 0xba]], ["OTDR", [0xed, 0xbb]]
]);

/** Every mnemonic the encoder understands (used for the unknown-instruction check). */
export const MNEMONICS: ReadonlySet<string> = new Set([
  ...FIXED_OPCODES.keys(), ...ALU, ...ROTATES, "SL1", "LD", "PUSH", "POP", "EX", "INC", "DEC",
  "BIT", "RES", "SET", "JP", "JR", "DJNZ", "CALL", "RET", "RST", "IM", "IN", "OUT"
]);

/**
 * R8: B C D E H L A (code 0..7) and IXH IXL IYH IYL (code 4/5 with a prefix). M: (HL), (IX+d), (IY+d) (code 6).
 * RP: BC DE HL SP (code 0..3), IX IY (code 2 with a prefix). Ind: (BC) (DE) (SP) (C). Mem: (nn). Imm: nn.
 */
type Kind = "R8" | "M" | "I" | "R" | "RP" | "AF" | "AFX" | "Ind" | "Mem" | "Imm";

interface Operand {
  readonly kind: Kind;
  readonly text: string;
  readonly code: number;
  readonly prefix: number;
  readonly expr?: string;
  readonly hasDisplacement: boolean;
}

const operand = (kind: Kind, text: string, code = 0, prefix = 0, expr?: string, hasDisplacement = false): Operand => ({ kind, text, code, prefix, expr, hasDisplacement });
const squeeze = (s: string): string => s.toUpperCase().replace(/\s+/g, "");

/** Whether text is in one pair of parentheses from the first character to the last: (nn) and not (1+2)*3. */
function wrapped(t: string, builtin: boolean): boolean {
  if (t.length < 2 || t[0] !== "(" || t[t.length - 1] !== ")") return false;
  let depth = 0;
  let quote = "";
  for (let i = 0; i < t.length; i += 1) {
    const c = t[i];
    if (quote) {
      if (c === "\\" && !builtin) i += 1; // the built-in assembler's strings have no escapes
      else if (c === quote) quote = "";
      continue;
    }
    if (c === "'" || c === '"') {
      if (!isAfQuote(t, i)) quote = c;
    } else if (c === "(") depth += 1;
    else if (c === ")" && --depth === 0) return i === t.length - 1;
  }
  return false;
}

function parseOperand(text: string, builtin = false): Operand {
  const t = text.trim(), u = squeeze(t);
  // The built-in assembler has no IXH ...: they are names there.
  if (builtin && ["IXH", "IXL", "IYH", "IYL"].includes(u)) return operand("Imm", t, 0, 0, t);
  switch (u) {
    case "B": return operand("R8", t, 0); case "C": return operand("R8", t, 1); case "D": return operand("R8", t, 2); case "E": return operand("R8", t, 3);
    case "H": return operand("R8", t, 4); case "L": return operand("R8", t, 5); case "A": return operand("R8", t, 7);
    case "IXH": return operand("R8", t, 4, 0xdd); case "IXL": return operand("R8", t, 5, 0xdd);
    case "IYH": return operand("R8", t, 4, 0xfd); case "IYL": return operand("R8", t, 5, 0xfd);
    case "I": return operand("I", t); case "R": return operand("R", t);
    case "BC": return operand("RP", t, 0); case "DE": return operand("RP", t, 1); case "HL": return operand("RP", t, 2); case "SP": return operand("RP", t, 3);
    case "IX": return operand("RP", t, 2, 0xdd); case "IY": return operand("RP", t, 2, 0xfd);
    case "AF": return operand("AF", t); case "AF'": return operand("AFX", t);
  }
  if (wrapped(t, builtin)) {
    const inner = t.slice(1, -1).trim(), ui = squeeze(inner);
    if (ui === "HL") return operand("M", t, 6);
    if (["BC", "DE", "SP", "C"].includes(ui)) return operand("Ind", ui);
    const m = /^(I[XY])\s*([+-].*)?$/i.exec(inner);
    if (m) return operand("M", t, 6, m[1].toUpperCase() === "IX" ? 0xdd : 0xfd, m[2] !== undefined ? m[2] : "0", m[2] !== undefined);
    if (["A", "B", "D", "E", "H", "L", "I", "R", "AF", "IXH", "IXL", "IYH", "IYL"].includes(ui)) throw new AssemblyError(L(`間接参照に使えないレジスタです: ${t}`, `Invalid indirect register: ${t}`), "ASM021");
    return operand("Mem", t, 0, 0, inner);
  }
  return operand("Imm", t, 0, 0, t.startsWith("#") && !builtin ? t.slice(1) : t);
}

const is8 = (o: Operand): boolean => o.kind === "R8" || o.kind === "M";
const isA = (o: Operand): boolean => o.kind === "R8" && o.code === 7;
const isPlain = (o: Operand): boolean => o.kind === "R8" && o.prefix === 0;
const isIndC = (o: Operand): boolean => o.kind === "Ind" && o.text === "C";

function condition(o: Operand, count: number): number {
  const c = (CONDITIONS as readonly string[]).indexOf(squeeze(o.text));
  if (c < 0 || c >= count) throw new AssemblyError(L(`不正な条件です: ${o.text}`, `Invalid condition: ${o.text}`), "ASM021");
  return c;
}

/** The index prefix of two 8-bit operands of one instruction, or an error for a pair the Z80 has no code for. */
function pairPrefix(a: Operand, b: Operand): number {
  if (a.kind === "M" && b.kind === "M") throw new AssemblyError(L("メモリのオペランドが 2 つあります。", "Two memory operands."), "ASM021");
  const memory = a.kind === "M" ? a : b.kind === "M" ? b : undefined;
  if (memory) {
    if ((memory === a ? b : a).prefix !== 0) throw new AssemblyError(L("IXH/IXL/IYH/IYL は (HL)、(IX+d)、(IY+d) と一緒に使えません。", "IXH/IXL/IYH/IYL cannot be used with (HL), (IX+d) or (IY+d)."), "ASM021");
    return memory.prefix;
  }
  if (a.prefix !== 0 && b.prefix !== 0 && a.prefix !== b.prefix) throw new AssemblyError(L("IX と IY の半分は混ぜられません。", "Cannot mix halves of IX and IY."), "ASM021");
  const prefix = a.prefix | b.prefix;
  if (prefix !== 0 && ((a.prefix === 0 && (a.code === 4 || a.code === 5)) || (b.prefix === 0 && (b.code === 4 || b.code === 5)))) throw new AssemblyError(L("H/L は IX や IY の半分と混ぜられません。", "Cannot mix H/L with halves of IX or IY."), "ASM021");
  return prefix;
}

const memoryOf = (...operands: Operand[]): Operand | undefined => operands.find(o => o.kind === "M");

function count(o: readonly Operand[], min: number, max = min): void {
  if (o.length < min || o.length > max) throw new AssemblyError(L(`オペランドは ${min === max ? String(min) : `${min}～${max}`} 個です。`, `Expected ${min === max ? String(min) : `${min} to ${max}`} operand${max === 1 ? "" : "s"}.`), "ASM021");
}

function invalid(m: string, o: readonly Operand[]): AssemblyError {
  return new AssemblyError(L(`${m} に使えないオペランドです: ${o.map(x => x.text).join(",")}`, `Invalid operands for ${m}: ${o.map(x => x.text).join(",")}`), "ASM021");
}

export type Evaluator = (expression: string) => bigint;

/** What the built-in assembler does not take (tried on the PC-G850V ROM; docs/manual/10_ASSEMBLER.md). */
function builtinCheck(m: string, a: readonly string[]): void {
  const at = (i: number): string => squeeze(a[i]);
  const machine = (text: string): string => L(`（本体: ${text}）`, ` (the machine: ${text})`);
  if (m === "SLL" || m === "SL1") throw new AssemblyError(L(`内蔵アセンブラにない命令です: ${m}`, `Not an instruction of the built-in assembler: ${m}`) + machine("OPECODE ERROR"), "ASM020");
  if (["ADD", "ADC", "SBC"].includes(m) && a.length !== 2) throw new AssemblyError(L(`内蔵アセンブラの ${m} はオペランドが 2 つです: ${m} A,${a[0] ?? "n"}`, `${m} takes two operands in the built-in assembler: ${m} A,${a[0] ?? "n"}`) + machine("FORMAT ERROR (3)"), "ASM021");
  if (["SUB", "AND", "XOR", "OR", "CP"].includes(m) && a.length !== 1) throw new AssemblyError(L(`内蔵アセンブラの ${m} はオペランドが 1 つです: ${m} ${a[a.length - 1] ?? "n"}`, `${m} takes one operand in the built-in assembler: ${m} ${a[a.length - 1] ?? "n"}`) + machine("FORMAT ERROR (3)"), "ASM021");
  if (m === "IN" && a.length === 1) throw new AssemblyError(L("IN (C) は内蔵アセンブラにありません。", "IN (C) is not in the built-in assembler.") + machine("FORMAT ERROR (3)"), "ASM021");
  if (m === "IN" && a.length === 2 && at(0) === "F") throw new AssemblyError(L("IN F,(C) は内蔵アセンブラにありません。", "IN F,(C) is not in the built-in assembler.") + machine("QUESTIONABLE OPERAND (1)"), "ASM021");
  if (m === "OUT" && a.length === 2 && at(0) === "(C)" && !/^[ABCDEHL]$/.test(at(1))) throw new AssemblyError(L("内蔵アセンブラの OUT (C) にはレジスタを書きます。", "OUT (C) takes a register in the built-in assembler.") + machine("QUESTIONABLE OPERAND (1)"), "ASM021");
  if (m === "EX" && a.length === 2 && at(0) === "AF" && at(1) === "AF") throw new AssemblyError(L("EX AF,AF' と書きます。", "Write EX AF,AF'.") + machine("QUESTIONABLE OPERAND (1)"), "ASM021");
  if ((["BIT", "RES", "SET"].includes(m) && a.length > 2) || (ROTATES.includes(m) && a.length > 1)) throw new AssemblyError(L(`内蔵アセンブラの ${m} は結果をレジスタに写せません。`, `${m} cannot copy its result to a register in the built-in assembler.`) + machine("FORMAT ERROR (3)"), "ASM021");
}

export class InstructionEncoder {
  private readonly bytes: number[] = [];

  /**
   * builtin: as the assembler built into the PC-G850 takes them (src/asm/builtinSyntax.ts): no undocumented forms (IXH ...
   * are names, no SLL, IN F,(C), IN (C), OUT (C),0, no copy of a DD CB result), ADD ADC SBC with two operands and SUB AND
   * XOR OR CP with one, no #, and a byte, a word or an index displacement takes the low bits of its value with no check.
   */
  constructor(private readonly evaluate: Evaluator, private readonly pc: number, private readonly strict: boolean, private readonly builtin = false) {}

  private emit(...values: number[]): void {
    for (const v of values) this.bytes.push(v & 0xff);
  }

  private value(s: string, min: number, max: number, ja: string, en: string): bigint {
    const v = this.evaluate(s);
    if (this.strict && (v < BigInt(min) || v > BigInt(max)) && !(this.builtin && (en === "Value" || en === "Index displacement"))) throw new AssemblyError(L(`${ja} ${v} が ${min}～${max} の範囲外です。`, `${en} ${v} is outside ${min} to ${max}.`), "ASM040");
    return v;
  }

  private byte(s: string): void { this.emit(Number(this.value(s, -128, 255, "値", "Value") & 0xffn)); }
  private word(s: string): void {
    const v = this.value(s, -32768, 65535, "値", "Value");
    this.emit(Number(v & 0xffn), Number((v >> 8n) & 0xffn));
  }
  private displacement(m: Operand): void { this.emit(Number(this.value(m.expr!, -128, 127, "インデックスの変位", "Index displacement") & 0xffn)); }
  private relative(s: string): void {
    const target = this.value(s, 0, 0xffff, "ジャンプ先", "Jump target");
    // The program counter wraps at 64 KiB, and so does the reach of JR.
    let d = Number(BigInt.asUintN(16, target - BigInt(this.pc + 2)));
    if (d >= 0x8000) d -= 0x10000;
    if (this.strict && (d < -128 || d > 127)) throw new AssemblyError(L(`相対ジャンプが届きません（${d}）。`, `Relative jump out of range (${d}).`), "ASM040");
    this.emit(d & 0xff);
  }

  /** prefix, opcode and the displacement of an (IX+d) operand. */
  private indexed(prefix: number, opcode: number, memory: Operand | undefined): void {
    if (prefix !== 0) this.emit(prefix);
    this.emit(opcode);
    if (memory && memory.kind === "M" && memory.prefix !== 0) this.displacement(memory);
  }

  encode(mnemonic: string, args: readonly string[]): number[] {
    let m = mnemonic.toUpperCase();
    if (this.builtin) builtinCheck(m, args);
    if (m === "SL1") m = "SLL";
    let operands = args;
    // IN F,(C) names F only here; it is not a register of any other operand.
    if (m === "IN" && operands.length === 2 && operands[0].trim().toUpperCase() === "F") operands = [operands[1]];
    const o = operands.map(t => parseOperand(t, this.builtin));
    const fixed = FIXED_OPCODES.get(m);
    if (fixed) { count(o, 0); this.emit(...fixed); return this.bytes; }
    const alu = ALU.indexOf(m), rotate = ROTATES.indexOf(m);
    if (alu >= 0) this.arithmetic(m, alu, o);
    else if (rotate >= 0) this.rotate(m, rotate, o);
    else {
      switch (m) {
        case "LD": count(o, 2); this.load(o[0], o[1], o); break;
        case "PUSH": case "POP":
          count(o, 1);
          if (o[0].kind === "AF") this.emit(m === "PUSH" ? 0xf5 : 0xf1);
          else if (o[0].kind === "RP" && o[0].code !== 3) this.indexed(o[0].prefix, (m === "PUSH" ? 0xc5 : 0xc1) + 16 * o[0].code, undefined);
          else throw invalid(m, o);
          break;
        case "EX":
          count(o, 2);
          if (o[0].kind === "RP" && o[0].code === 1 && o[1].kind === "RP" && o[1].code === 2 && o[1].prefix === 0) this.emit(0xeb);
          else if (o[0].kind === "AF" && (o[1].kind === "AFX" || o[1].kind === "AF")) this.emit(0x08);
          else if (o[0].kind === "Ind" && o[0].text === "SP" && o[1].kind === "RP" && o[1].code === 2) this.indexed(o[1].prefix, 0xe3, undefined);
          else throw invalid(m, o);
          break;
        case "INC": case "DEC":
          count(o, 1);
          if (is8(o[0])) this.indexed(o[0].prefix, (m === "INC" ? 0x04 : 0x05) + 8 * o[0].code, o[0]);
          else if (o[0].kind === "RP") this.indexed(o[0].prefix, (m === "INC" ? 0x03 : 0x0b) + 16 * o[0].code, undefined);
          else throw invalid(m, o);
          break;
        case "BIT": case "RES": case "SET": {
          count(o, 2, m === "BIT" ? 2 : 3);
          if (o[0].kind !== "Imm" || !is8(o[1])) throw invalid(m, o);
          const bit = Number(this.value(o[0].expr!, 0, 7, "ビット番号", "Bit number") & 7n);
          const base = m === "BIT" ? 0x40 : m === "RES" ? 0x80 : 0xc0;
          this.bitOperation(m, base + 8 * bit, o[1], o.length === 3 ? o[2] : undefined, o);
          break;
        }
        case "JP":
          count(o, 1, 2);
          if (o.length === 1 && o[0].kind === "M" && !o[0].hasDisplacement) this.indexed(o[0].prefix, 0xe9, undefined);
          else if (o.length === 1 && o[0].kind === "Imm") { this.emit(0xc3); this.word(o[0].expr!); }
          else if (o.length === 2 && o[1].kind === "Imm") { this.emit(0xc2 + 8 * condition(o[0], 8)); this.word(o[1].expr!); }
          else throw invalid(m, o);
          break;
        case "CALL":
          count(o, 1, 2);
          if (o[o.length - 1].kind !== "Imm") throw invalid(m, o);
          this.emit(o.length === 1 ? 0xcd : 0xc4 + 8 * condition(o[0], 8));
          this.word(o[o.length - 1].expr!);
          break;
        case "JR": case "DJNZ":
          count(o, 1, m === "JR" ? 2 : 1);
          if (o[o.length - 1].kind !== "Imm") throw invalid(m, o);
          this.emit(m === "DJNZ" ? 0x10 : o.length === 1 ? 0x18 : 0x20 + 8 * condition(o[0], 4));
          this.relative(o[o.length - 1].expr!);
          break;
        case "RET":
          count(o, 0, 1);
          this.emit(o.length === 0 ? 0xc9 : 0xc0 + 8 * condition(o[0], 8));
          break;
        case "RST": {
          count(o, 1);
          if (o[0].kind !== "Imm") throw invalid(m, o);
          const v = this.evaluate(o[0].expr!);
          if (this.strict && (v < 0n || v > 0x38n || (v & 7n) !== 0n)) throw new AssemblyError(L(`RST の番地は 00h、08h … 38h です: ${v}`, `RST address must be 00h, 08h .. 38h: ${v}`), "ASM040");
          this.emit(0xc7 + Number(v & 0x38n));
          break;
        }
        case "IM": {
          count(o, 1);
          if (o[0].kind !== "Imm") throw invalid(m, o);
          const v = this.value(o[0].expr!, 0, 2, "割り込みモード", "Interrupt mode");
          this.emit(0xed, v === 1n ? 0x56 : v === 2n ? 0x5e : 0x46);
          break;
        }
        case "IN":
          count(o, 1, 2);
          if (o.length === 1 && isIndC(o[0])) this.emit(0xed, 0x70);
          else if (o.length === 2 && isA(o[0]) && o[1].kind === "Mem") { this.emit(0xdb); this.byte(o[1].expr!); }
          else if (o.length === 2 && isPlain(o[0]) && isIndC(o[1])) this.emit(0xed, 0x40 + 8 * o[0].code);
          else throw invalid(m, o);
          break;
        case "OUT":
          count(o, 2);
          if (o[0].kind === "Mem" && isA(o[1])) { this.emit(0xd3); this.byte(o[0].expr!); }
          else if (isIndC(o[0]) && isPlain(o[1])) this.emit(0xed, 0x41 + 8 * o[1].code);
          else if (isIndC(o[0]) && o[1].kind === "Imm") {
            if (this.strict && this.evaluate(o[1].expr!) !== 0n) throw new AssemblyError(L("OUT (C) に書けるのはレジスタか 0 です。", "OUT (C) takes a register or 0."), "ASM021");
            this.emit(0xed, 0x71);
          } else throw invalid(m, o);
          break;
        default: throw new AssemblyError(L(`Z80 にない命令 '${mnemonic}' です。`, `Unknown instruction: ${mnemonic}`), "ASM020");
      }
    }
    return this.bytes;
  }

  private load(a: Operand, b: Operand, o: readonly Operand[]): void {
    if (is8(a) && is8(b)) { this.indexed(pairPrefix(a, b), 0x40 + 8 * a.code + b.code, memoryOf(a, b)); return; }
    if (is8(a) && b.kind === "Imm") { this.indexed(a.prefix, 0x06 + 8 * a.code, a); this.byte(b.expr!); return; }
    if (isA(a) && a.prefix === 0) {
      if (b.kind === "Ind" && b.text === "BC") { this.emit(0x0a); return; }
      if (b.kind === "Ind" && b.text === "DE") { this.emit(0x1a); return; }
      if (b.kind === "Mem") { this.emit(0x3a); this.word(b.expr!); return; }
      if (b.kind === "I") { this.emit(0xed, 0x57); return; }
      if (b.kind === "R") { this.emit(0xed, 0x5f); return; }
    }
    if (isA(b) && b.prefix === 0) {
      if (a.kind === "Ind" && a.text === "BC") { this.emit(0x02); return; }
      if (a.kind === "Ind" && a.text === "DE") { this.emit(0x12); return; }
      if (a.kind === "Mem") { this.emit(0x32); this.word(a.expr!); return; }
      if (a.kind === "I") { this.emit(0xed, 0x47); return; }
      if (a.kind === "R") { this.emit(0xed, 0x4f); return; }
    }
    if (a.kind === "RP") {
      if (b.kind === "Imm") { this.indexed(a.prefix, 0x01 + 16 * a.code, undefined); this.word(b.expr!); return; }
      if (b.kind === "Mem") {
        if (a.code === 2) this.indexed(a.prefix, 0x2a, undefined); else this.emit(0xed, 0x4b + 16 * a.code);
        this.word(b.expr!);
        return;
      }
      if (a.code === 3 && b.kind === "RP" && b.code === 2) { this.indexed(b.prefix, 0xf9, undefined); return; }
    }
    if (a.kind === "Mem" && b.kind === "RP") {
      if (b.code === 2) this.indexed(b.prefix, 0x22, undefined); else this.emit(0xed, 0x43 + 16 * b.code);
      this.word(a.expr!);
      return;
    }
    throw invalid("LD", o);
  }

  private arithmetic(m: string, alu: number, o: readonly Operand[]): void {
    count(o, 1, 2);
    if (o.length === 2 && o[0].kind === "RP" && o[0].code === 2 && (m === "ADD" || m === "ADC" || m === "SBC")) {
      const [a, b] = o;
      if (b.kind !== "RP" || (b.code === 2 && b.prefix !== a.prefix)) throw invalid(m, o);
      if (m === "ADD") this.indexed(a.prefix, 0x09 + 16 * b.code, undefined);
      else if (a.prefix !== 0) throw invalid(m, o);
      else this.emit(0xed, (m === "ADC" ? 0x4a : 0x42) + 16 * b.code);
      return;
    }
    // ADD A,B and SUB B are the usual ways; SUB A,B and ADD B mean the same.
    if (o.length === 2 && !(isA(o[0]) && o[0].prefix === 0)) throw invalid(m, o);
    const source = o[o.length - 1];
    if (is8(source)) this.indexed(source.prefix, 0x80 + 8 * alu + source.code, source);
    else if (source.kind === "Imm") { this.emit(0xc6 + 8 * alu); this.byte(source.expr!); }
    else throw invalid(m, o);
  }

  private rotate(m: string, rotate: number, o: readonly Operand[]): void {
    count(o, 1, 2);
    if (!is8(o[0])) throw invalid(m, o);
    this.bitOperation(m, 8 * rotate, o[0], o.length === 2 ? o[1] : undefined, o);
  }

  /** The CB page. An (IX+d) operand puts the displacement before the opcode: DD CB d op. A third register (undocumented) gets a copy of the result. */
  private bitOperation(m: string, opcode: number, target: Operand, copy: Operand | undefined, o: readonly Operand[]): void {
    if (target.kind === "R8" && target.prefix !== 0) throw invalid(m, o);
    if (copy && (target.prefix === 0 || !isPlain(copy))) throw invalid(m, o);
    if (target.prefix === 0) { this.emit(0xcb, opcode + target.code); return; }
    this.emit(target.prefix, 0xcb);
    this.displacement(target);
    this.emit(opcode + (copy?.code ?? 6));
  }
}

/** Encode a single instruction with numeric operands, without assembly passes (Assembler.EncodeInstruction). */
export function encodeInstruction(mnemonic: string, operands: readonly string[], address = 0): number[] {
  if (address < 0 || address > 0xffff) throw new AssemblyError(L("番地は 0000h～FFFFh です。", "Address must be 0000h..FFFFh."), "ASM040");
  const unknown = (name: string): bigint => { throw new AssemblyError(L(`未定義のシンボル ${name} です。`, `Unknown symbol: ${name}`), "ASM031"); };
  return new InstructionEncoder(expression => evaluateExpression(expression, unknown, address), address, true).encode(mnemonic, operands);
}
