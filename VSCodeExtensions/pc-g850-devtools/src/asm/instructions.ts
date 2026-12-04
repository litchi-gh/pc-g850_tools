// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/asm/instructions.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The instructions and directives for the completion list: what they do, the forms they take and the flags they
// change (docs/analysis/14_Z80_INSTRUCTIONS.md, 15_Z80_OPCODES.md; Assembler/README.md).
// Every form here is put through the encoder by the tests.
import { L } from "../l10n";

export interface InstructionInfo {
  /**
   * Operand forms; "" takes none. r, r': A B C D E H L. x: IXH IXL IYH IYL. ii: IX IY. rp: BC DE HL SP.
   * qq: BC DE HL AF. cc: NZ Z NC C PO PE P M. jc: NZ Z NC C. b: a bit 0-7. n: a byte, nn: 2 bytes, d: -128 to 127,
   * e: the address of a relative jump, p: 00h 08h ... 38h. (n) (nn): a port or memory address.
   */
  readonly forms: readonly string[];
  readonly ja: string;
  readonly en: string;
  /** Flags changed, of S Z H P/V N C: "S Z H V N C", "" ... */
  readonly flags: string;
  readonly noteJa?: string;
  readonly noteEn?: string;
}

const info = (forms: string, flags: string, ja: string, en: string, noteJa?: string, noteEn?: string): InstructionInfo =>
  ({ forms: forms === "" ? [""] : forms.split(" | "), flags, ja, en, noteJa, noteEn });

const ALU8 = "A,r | A,n | A,(HL) | A,(ii+d) | A,x";
const ALU1 = "r | n | (HL) | (ii+d) | x";
const SHIFT = "r | (HL) | (ii+d) | (ii+d),r";
const BITS = "b,r | b,(HL) | b,(ii+d)";
const SETRES = `${BITS} | b,(ii+d),r`;

export const INSTRUCTIONS: Readonly<Record<string, InstructionInfo>> = {
  LD: info("r,r' | r,n | r,(HL) | r,(ii+d) | (HL),r | (ii+d),r | (HL),n | (ii+d),n | A,(BC) | A,(DE) | A,(nn) | (BC),A | (DE),A | (nn),A | A,I | A,R | I,A | R,A | rp,nn | ii,nn | HL,(nn) | rp,(nn) | ii,(nn) | (nn),HL | (nn),rp | (nn),ii | SP,HL | SP,ii | x,n | x,r | r,x", "",
    "転送", "Load", "LD A,I と LD A,R だけはフラグを変える（P/V は IFF2）。x と H、L は一緒に使えない", "Only LD A,I and LD A,R change flags (P/V is IFF2). x cannot go with H or L"),
  PUSH: info("qq | ii", "", "スタックに積む（SP を 2 減らす）", "Push on the stack (SP goes down 2)"),
  POP: info("qq | ii", "", "スタックから取り出す（SP を 2 増やす）。POP AF はフラグも戻す", "Pop from the stack (SP goes up 2). POP AF sets the flags too"),
  EX: info("DE,HL | AF,AF' | (SP),HL | (SP),ii", "", "交換", "Exchange"),
  EXX: info("", "", "BC DE HL と BC' DE' HL' を交換", "Exchange BC DE HL with BC' DE' HL'"),
  LDI: info("", "H P/V N", "(DE) ← (HL)、HL と DE を 1 増やし BC を 1 減らす", "(DE) ← (HL), HL and DE up 1, BC down 1"),
  LDIR: info("", "H P/V N", "LDI を BC = 0 まで繰り返す", "LDI until BC = 0"),
  LDD: info("", "H P/V N", "(DE) ← (HL)、HL と DE と BC を 1 減らす", "(DE) ← (HL), HL, DE and BC down 1"),
  LDDR: info("", "H P/V N", "LDD を BC = 0 まで繰り返す", "LDD until BC = 0"),
  CPI: info("", "S Z H P/V N", "A と (HL) を比べ、HL を 1 増やし BC を 1 減らす", "Compare A with (HL), HL up 1, BC down 1"),
  CPIR: info("", "S Z H P/V N", "CPI を一致するか BC = 0 まで繰り返す", "CPI until equal or BC = 0"),
  CPD: info("", "S Z H P/V N", "A と (HL) を比べ、HL と BC を 1 減らす", "Compare A with (HL), HL and BC down 1"),
  CPDR: info("", "S Z H P/V N", "CPD を一致するか BC = 0 まで繰り返す", "CPD until equal or BC = 0"),
  ADD: info(`${ALU8} | HL,rp | ii,BC | ii,DE | ii,ii | ii,SP`, "S Z H V N C", "加算", "Add", "16 ビットの ADD は H N C だけ変える", "The 16-bit ADD changes only H N C"),
  ADC: info(`${ALU8} | HL,rp`, "S Z H V N C", "キャリー付き加算", "Add with carry"),
  SUB: info(ALU1, "S Z H V N C", "減算（A ← A - s）", "Subtract (A ← A - s)"),
  SBC: info(`${ALU8} | HL,rp`, "S Z H V N C", "キャリー付き減算", "Subtract with carry"),
  AND: info(ALU1, "S Z H P N C", "論理積（H = 1、N = C = 0）", "And (H = 1, N = C = 0)"),
  OR: info(ALU1, "S Z H P N C", "論理和（H = N = C = 0）", "Or (H = N = C = 0)"),
  XOR: info(ALU1, "S Z H P N C", "排他的論理和（H = N = C = 0）", "Exclusive or (H = N = C = 0)"),
  CP: info(ALU1, "S Z H V N C", "比較（A - s でフラグだけ変える）。Z = 等しい、C = A が小さい", "Compare (flags of A - s). Z = equal, C = A is less"),
  INC: info("r | (HL) | (ii+d) | x | rp | ii", "S Z H V N", "1 を足す。16 ビットのものはフラグを変えない", "Add 1. The 16-bit ones change no flags"),
  DEC: info("r | (HL) | (ii+d) | x | rp | ii", "S Z H V N", "1 を引く。16 ビットのものはフラグを変えない", "Subtract 1. The 16-bit ones change no flags"),
  DAA: info("", "S Z H P C", "加減算の後の A を BCD に直す", "Adjust A to BCD after adding or subtracting"),
  CPL: info("", "H N", "A のビットを反転", "Invert the bits of A"),
  NEG: info("", "S Z H V N C", "A の符号を反転（A ← 0 - A）", "Negate A (A ← 0 - A)"),
  CCF: info("", "H N C", "C を反転", "Invert C"),
  SCF: info("", "H N C", "C ← 1", "C ← 1"),
  NOP: info("", "", "何もしない", "No operation"),
  HALT: info("", "", "割り込みまで CPU を止める", "Stop the CPU until an interrupt"),
  DI: info("", "", "割り込みを禁止", "Disable interrupts"),
  EI: info("", "", "割り込みを許可（次の命令の後から）", "Enable interrupts (after the next instruction)"),
  IM: info("0 | 1 | 2", "", "割り込みモード", "Interrupt mode"),
  RLCA: info("", "H N C", "A を左回転", "Rotate A left"),
  RLA: info("", "H N C", "A を C を含めて左回転", "Rotate A left through C"),
  RRCA: info("", "H N C", "A を右回転", "Rotate A right"),
  RRA: info("", "H N C", "A を C を含めて右回転", "Rotate A right through C"),
  RLC: info(SHIFT, "S Z H P N C", "左回転", "Rotate left"),
  RL: info(SHIFT, "S Z H P N C", "C を含めて左回転", "Rotate left through C"),
  RRC: info(SHIFT, "S Z H P N C", "右回転", "Rotate right"),
  RR: info(SHIFT, "S Z H P N C", "C を含めて右回転", "Rotate right through C"),
  SLA: info(SHIFT, "S Z H P N C", "算術左シフト（ビット 0 は 0）", "Shift left (bit 0 becomes 0)"),
  SRA: info(SHIFT, "S Z H P N C", "算術右シフト（ビット 7 はそのまま）", "Arithmetic shift right (bit 7 kept)"),
  SLL: info(SHIFT, "S Z H P N C", "左シフト（ビット 0 は 1。公式ではない命令。SL1 とも書く）", "Shift left, bit 0 becomes 1 (undocumented; also SL1)"),
  SL1: info(SHIFT, "S Z H P N C", "SLL と同じ", "The same as SLL"),
  SRL: info(SHIFT, "S Z H P N C", "論理右シフト（ビット 7 は 0）", "Logical shift right (bit 7 becomes 0)"),
  RLD: info("", "S Z H P N", "A の下位 4 ビットと (HL) を 4 ビット左へ回す", "Rotate 4 bits left through A's low half and (HL)"),
  RRD: info("", "S Z H P N", "A の下位 4 ビットと (HL) を 4 ビット右へ回す", "Rotate 4 bits right through A's low half and (HL)"),
  BIT: info(BITS, "S Z H P/V N", "ビットを調べる（0 なら Z = 1）", "Test a bit (Z = 1 when it is 0)"),
  SET: info(SETRES, "", "ビットを 1 にする", "Set a bit"),
  RES: info(SETRES, "", "ビットを 0 にする", "Reset a bit"),
  JP: info("nn | cc,nn | (HL) | (ii)", "", "ジャンプ", "Jump"),
  JR: info("e | jc,e", "", "相対ジャンプ（-126～+129 バイト）", "Relative jump (-126 to +129 bytes)"),
  DJNZ: info("e", "", "B を 1 減らし、0 でなければ相対ジャンプ", "Decrement B and jump relative unless it is 0"),
  CALL: info("nn | cc,nn", "", "呼び出し。RET で戻る", "Call; returns with RET"),
  RET: info(" | cc", "", "CALL から戻る", "Return from CALL"),
  RETI: info("", "", "割り込みから戻る", "Return from an interrupt"),
  RETN: info("", "", "NMI から戻る", "Return from a non-maskable interrupt"),
  RST: info("p", "", "00h、08h … 38h を呼ぶ", "Call 00h, 08h ... 38h"),
  IN: info("A,(n) | r,(C) | F,(C) | (C)", "S Z H P N", "ポートから読む。IN A,(n) はフラグを変えない", "Read a port. IN A,(n) changes no flags"),
  INI: info("", "Z N", "(HL) ← ポート (C)、HL を 1 増やし B を 1 減らす", "(HL) ← port (C), HL up 1, B down 1"),
  INIR: info("", "Z N", "INI を B = 0 まで繰り返す", "INI until B = 0"),
  IND: info("", "Z N", "(HL) ← ポート (C)、HL と B を 1 減らす", "(HL) ← port (C), HL and B down 1"),
  INDR: info("", "Z N", "IND を B = 0 まで繰り返す", "IND until B = 0"),
  OUT: info("(n),A | (C),r | (C),0", "", "ポートへ書く", "Write a port"),
  OUTI: info("", "Z N", "ポート (C) ← (HL)、HL を 1 増やし B を 1 減らす", "Port (C) ← (HL), HL up 1, B down 1"),
  OTIR: info("", "Z N", "OUTI を B = 0 まで繰り返す", "OUTI until B = 0"),
  OUTD: info("", "Z N", "ポート (C) ← (HL)、HL と B を 1 減らす", "Port (C) ← (HL), HL and B down 1"),
  OTDR: info("", "Z N", "OUTD を B = 0 まで繰り返す", "OUTD until B = 0")
};

export const DIRECTIVE_INFO: Readonly<Record<string, { readonly form: string; readonly ja: string; readonly en: string }>> = {
  ORG: { form: "ORG $0100", ja: "配置するアドレス（0000h～FFFFh）", en: "The address to assemble at (0000h-FFFFh)" },
  EQU: { form: "name EQU 10", ja: "定数の定義（name = 10 とも書く）", en: "Define a constant (or name = 10)" },
  DB: { form: "DB 1,$FF,\"text\"", ja: "1 バイトのデータ", en: "Bytes" },
  DEFB: { form: "DEFB 1,$FF,\"text\"", ja: "1 バイトのデータ（DB と同じ）", en: "Bytes (the same as DB)" },
  DEFM: { form: "DEFM \"text\"", ja: "1 バイトのデータ（DB と同じ）", en: "Bytes (the same as DB)" },
  BYTE: { form: "BYTE 1,$FF,\"text\"", ja: "1 バイトのデータ（DB と同じ）", en: "Bytes (the same as DB)" },
  DW: { form: "DW $1234", ja: "2 バイトのデータ（下位が先）", en: "2-byte values, low byte first" },
  DEFW: { form: "DEFW $1234", ja: "2 バイトのデータ（DW と同じ）", en: "2-byte values (the same as DW)" },
  WORD: { form: "WORD $1234", ja: "2 バイトのデータ（DW と同じ）", en: "2-byte values (the same as DW)" },
  DS: { form: "DS 16,0", ja: "領域を取る（長さ, 埋め値）", en: "Reserve bytes (length, fill)" },
  DEFS: { form: "DEFS 16,0", ja: "領域を取る（DS と同じ）", en: "Reserve bytes (the same as DS)" },
  SPACE: { form: "SPACE 16,0", ja: "領域を取る（DS と同じ）", en: "Reserve bytes (the same as DS)" },
  ALIGN: { form: "ALIGN 16,0", ja: "アドレスを倍数までそろえる（境界, 埋め値）", en: "Align the address (boundary, fill)" },
  INCLUDE: { form: "INCLUDE \"g850.inc\"", ja: "ほかのソースを読み込む", en: "Insert another source" },
  INCBIN: { form: "INCBIN \"file.bin\"", ja: "バイナリを読み込む（ファイル, 開始, 長さ）", en: "Insert a binary file (file, offset, length)" },
  ASSERT: { form: "ASSERT 1+((256-size)>>63)", ja: "式が 0 ならエラー（例は size が 256 を超えたらエラー）", en: "An error when the expression is 0 (the example: when size is over 256)" },
  END: { form: "END", ja: "ソースの終わり", en: "End of the source" }
};

/** The forms as they are written: "LD r,n". */
export function formLines(mnemonic: string): string[] {
  return INSTRUCTIONS[mnemonic].forms.map(f => (f.trim() ? `${mnemonic} ${f}` : mnemonic));
}

/** What the letters in the forms stand for, for those used. */
export function legend(mnemonic: string): string {
  const all = INSTRUCTIONS[mnemonic].forms.join(" ");
  const parts: string[] = [];
  const has = (re: RegExp): boolean => re.test(all);
  if (has(/\br'?(?![A-Za-z])/)) parts.push("r = A B C D E H L");
  if (has(/\bx\b/)) parts.push("x = IXH IXL IYH IYL");
  if (has(/\bii\b/)) parts.push("ii = IX IY");
  if (has(/\brp\b/)) parts.push("rp = BC DE HL SP");
  if (has(/\bqq\b/)) parts.push("qq = BC DE HL AF");
  if (has(/\bcc\b/)) parts.push("cc = NZ Z NC C PO PE P M");
  if (has(/\bjc\b/)) parts.push("jc = NZ Z NC C");
  if (has(/\bb,/)) parts.push(L("b = ビット 0～7", "b = bit 0-7"));
  if (has(/\+d\b/)) parts.push(L("d = -128～127", "d = -128 to 127"));
  if (has(/\bnn\b/)) parts.push(L("nn = 2 バイトの値（下位が先）", "nn = a 2-byte value (low byte first)"));
  if (has(/\bn\b/)) parts.push(L("n = 1 バイトの値", "n = a byte"));
  if (has(/\be\b/)) parts.push(L("e = 飛び先のアドレス", "e = the address to jump to"));
  if (has(/\bp\b/)) parts.push("p = 00h 08h 10h 18h 20h 28h 30h 38h");
  return parts.join("  \n");
}
