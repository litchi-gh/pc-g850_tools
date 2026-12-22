// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/asm.test.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The golden vectors are those of Assembler/tests/G850Assembler.Tests/Program.cs (Zilog Z80 CPU User Manual).
import assert from "node:assert/strict";
import * as path from "node:path";
import { describe, it } from "node:test";
import { AsmHost, assemble, lintAsm } from "../asm/assembler";
import { completionContext } from "../asm/completion";
import { definitionAt, nameAt } from "../asm/definition";
import { encodeInstruction } from "../asm/encoder";
import { asmWordAt } from "../asm/hover";
import { DIRECTIVE_INFO, formLines, INSTRUCTIONS, legend } from "../asm/instructions";

function hex(bytes: Uint8Array | readonly number[]): string {
  return [...bytes].map(b => b.toString(16).toUpperCase().padStart(2, "0")).join("");
}

function golden(source: string, expected: string, org = 0x1000): void {
  const result = assemble(`ORG $${org.toString(16).toUpperCase()}\n${source}`);
  assert.deepEqual(result.issues, [], `${source}: unexpected diagnostics ${JSON.stringify(result.issues)}`);
  assert.equal(hex(result.binary), expected.replace(/ /g, "").toUpperCase(), source);
}

function reject(source: string, code: string, fragment?: string): void {
  const issues = lintAsm(source).filter(i => i.severity === "error");
  assert.ok(issues.length > 0, `expected rejection: ${source}`);
  assert.ok(issues.some(i => i.code === code && (fragment === undefined || i.message.includes(fragment))), `${source}: got ${JSON.stringify(issues)}`);
}

// An independent table of the Z80 main page, written out rather than worked out from the bit fields.
// n = $12, nn = $3456, e = $1014 (a relative jump at 1000h to 1014h is 12h). CB, DD, ED, FD are prefixes.
const MAIN = [
  "NOP", "LD BC,nn", "LD (BC),A", "INC BC", "INC B", "DEC B", "LD B,n", "RLCA", "EX AF,AF'", "ADD HL,BC", "LD A,(BC)", "DEC BC", "INC C", "DEC C", "LD C,n", "RRCA",
  "DJNZ e", "LD DE,nn", "LD (DE),A", "INC DE", "INC D", "DEC D", "LD D,n", "RLA", "JR e", "ADD HL,DE", "LD A,(DE)", "DEC DE", "INC E", "DEC E", "LD E,n", "RRA",
  "JR NZ,e", "LD HL,nn", "LD (nn),HL", "INC HL", "INC H", "DEC H", "LD H,n", "DAA", "JR Z,e", "ADD HL,HL", "LD HL,(nn)", "DEC HL", "INC L", "DEC L", "LD L,n", "CPL",
  "JR NC,e", "LD SP,nn", "LD (nn),A", "INC SP", "INC (HL)", "DEC (HL)", "LD (HL),n", "SCF", "JR C,e", "ADD HL,SP", "LD A,(nn)", "DEC SP", "INC A", "DEC A", "LD A,n", "CCF",
  "LD B,B", "LD B,C", "LD B,D", "LD B,E", "LD B,H", "LD B,L", "LD B,(HL)", "LD B,A", "LD C,B", "LD C,C", "LD C,D", "LD C,E", "LD C,H", "LD C,L", "LD C,(HL)", "LD C,A",
  "LD D,B", "LD D,C", "LD D,D", "LD D,E", "LD D,H", "LD D,L", "LD D,(HL)", "LD D,A", "LD E,B", "LD E,C", "LD E,D", "LD E,E", "LD E,H", "LD E,L", "LD E,(HL)", "LD E,A",
  "LD H,B", "LD H,C", "LD H,D", "LD H,E", "LD H,H", "LD H,L", "LD H,(HL)", "LD H,A", "LD L,B", "LD L,C", "LD L,D", "LD L,E", "LD L,H", "LD L,L", "LD L,(HL)", "LD L,A",
  "LD (HL),B", "LD (HL),C", "LD (HL),D", "LD (HL),E", "LD (HL),H", "LD (HL),L", "HALT", "LD (HL),A", "LD A,B", "LD A,C", "LD A,D", "LD A,E", "LD A,H", "LD A,L", "LD A,(HL)", "LD A,A",
  "ADD A,B", "ADD A,C", "ADD A,D", "ADD A,E", "ADD A,H", "ADD A,L", "ADD A,(HL)", "ADD A,A", "ADC A,B", "ADC A,C", "ADC A,D", "ADC A,E", "ADC A,H", "ADC A,L", "ADC A,(HL)", "ADC A,A",
  "SUB B", "SUB C", "SUB D", "SUB E", "SUB H", "SUB L", "SUB (HL)", "SUB A", "SBC A,B", "SBC A,C", "SBC A,D", "SBC A,E", "SBC A,H", "SBC A,L", "SBC A,(HL)", "SBC A,A",
  "AND B", "AND C", "AND D", "AND E", "AND H", "AND L", "AND (HL)", "AND A", "XOR B", "XOR C", "XOR D", "XOR E", "XOR H", "XOR L", "XOR (HL)", "XOR A",
  "OR B", "OR C", "OR D", "OR E", "OR H", "OR L", "OR (HL)", "OR A", "CP B", "CP C", "CP D", "CP E", "CP H", "CP L", "CP (HL)", "CP A",
  "RET NZ", "POP BC", "JP NZ,nn", "JP nn", "CALL NZ,nn", "PUSH BC", "ADD A,n", "RST $00", "RET Z", "RET", "JP Z,nn", "CB", "CALL Z,nn", "CALL nn", "ADC A,n", "RST $08",
  "RET NC", "POP DE", "JP NC,nn", "OUT (n),A", "CALL NC,nn", "PUSH DE", "SUB n", "RST $10", "RET C", "EXX", "JP C,nn", "IN A,(n)", "CALL C,nn", "DD", "SBC A,n", "RST $18",
  "RET PO", "POP HL", "JP PO,nn", "EX (SP),HL", "CALL PO,nn", "PUSH HL", "AND n", "RST $20", "RET PE", "JP (HL)", "JP PE,nn", "EX DE,HL", "CALL PE,nn", "ED", "XOR n", "RST $28",
  "RET P", "POP AF", "JP P,nn", "DI", "CALL P,nn", "PUSH AF", "OR n", "RST $30", "RET M", "LD SP,HL", "JP M,nn", "EI", "CALL M,nn", "FD", "CP n", "RST $38"
];
// The ED page: everything the Zilog manual documents, and IN F,(C) / OUT (C),0, which every Z80 runs.
const ED: Record<number, string> = {
  0x40: "IN B,(C)", 0x41: "OUT (C),B", 0x42: "SBC HL,BC", 0x43: "LD (nn),BC", 0x44: "NEG", 0x45: "RETN", 0x46: "IM 0", 0x47: "LD I,A",
  0x48: "IN C,(C)", 0x49: "OUT (C),C", 0x4a: "ADC HL,BC", 0x4b: "LD BC,(nn)", 0x4d: "RETI", 0x4f: "LD R,A",
  0x50: "IN D,(C)", 0x51: "OUT (C),D", 0x52: "SBC HL,DE", 0x53: "LD (nn),DE", 0x56: "IM 1", 0x57: "LD A,I",
  0x58: "IN E,(C)", 0x59: "OUT (C),E", 0x5a: "ADC HL,DE", 0x5b: "LD DE,(nn)", 0x5e: "IM 2", 0x5f: "LD A,R",
  0x60: "IN H,(C)", 0x61: "OUT (C),H", 0x62: "SBC HL,HL", 0x67: "RRD", 0x68: "IN L,(C)", 0x69: "OUT (C),L", 0x6a: "ADC HL,HL", 0x6f: "RLD",
  0x70: "IN F,(C)", 0x71: "OUT (C),0", 0x72: "SBC HL,SP", 0x73: "LD (nn),SP", 0x78: "IN A,(C)", 0x79: "OUT (C),A", 0x7a: "ADC HL,SP", 0x7b: "LD SP,(nn)",
  0xa0: "LDI", 0xa1: "CPI", 0xa2: "INI", 0xa3: "OUTI", 0xa8: "LDD", 0xa9: "CPD", 0xaa: "IND", 0xab: "OUTD",
  0xb0: "LDIR", 0xb1: "CPIR", 0xb2: "INIR", 0xb3: "OTIR", 0xb8: "LDDR", 0xb9: "CPDR", 0xba: "INDR", 0xbb: "OTDR"
};
const fill = (text: string): string => text.replace("(nn)", "($3456)").replace(",nn", ",$3456").replace(" nn", " $3456").replace("(n)", "($12)").replace(",n", ",$12").replace(" n", " $12").replace(",e", ",$1014").replace(" e", " $1014");
const h2 = (n: number): string => n.toString(16).toUpperCase().padStart(2, "0");
const R8 = ["B", "C", "D", "E", "H", "L", "(HL)", "A"], ROT = ["RLC", "RRC", "RL", "RR", "SLA", "SRA", "SLL", "SRL"];

describe("Z80 encoder", () => {
  it("encodes the main page", () => {
    MAIN.forEach((text, op) => {
      if (["CB", "DD", "ED", "FD"].includes(text)) return;
      const operands = text.includes("nn") ? "5634" : /[ ,]n$|\(n\)/.test(text) ? "12" : /[ ,]e$/.test(text) ? "12" : "";
      golden(fill(text), h2(op) + operands);
    });
  });

  it("encodes the ED page", () => {
    for (const [op, text] of Object.entries(ED)) golden(fill(text), `ED${h2(Number(op))}${text.includes("nn") ? "5634" : ""}`);
  });

  it("encodes the CB page, with (IX+d) and the undocumented copies", () => {
    for (let op = 0; op < 256; op++) {
      const head = op < 0x40 ? ROT[op >> 3] + " " : `${["", "BIT", "RES", "SET"][op >> 6]} ${(op >> 3) & 7},`;
      golden(head + R8[op & 7], `CB${h2(op)}`);
      if ((op & 7) === 6) { golden(head + "(IX+5)", `DDCB05${h2(op)}`); golden(head + "(IY-2)", `FDCBFE${h2(op)}`); }
      else if (op < 0x40 || op >= 0x80) golden(head + "(IX+5)," + R8[op & 7], `DDCB05${h2(op)}`);
    }
  });

  it("encodes the index registers and the other ways of writing", () => {
    const cases: Array<[string, string]> = [
      ["LD IX,$3456", "DD215634"], ["LD IY,$3456", "FD215634"], ["LD ($3456),IX", "DD225634"], ["LD IX,($3456)", "DD2A5634"],
      ["INC IX", "DD23"], ["DEC IY", "FD2B"], ["ADD IX,BC", "DD09"], ["ADD IX,DE", "DD19"], ["ADD IX,IX", "DD29"], ["ADD IY,IY", "FD29"], ["ADD IX,SP", "DD39"],
      ["INC (IX+5)", "DD3405"], ["DEC (IY-1)", "FD35FF"], ["LD (IX+5),$12", "DD360512"], ["LD (IX),$12", "DD360012"],
      ["LD B,(IX+5)", "DD4605"], ["LD (IY+127),A", "FD777F"], ["LD A,(IX-128)", "DD7E80"], ["LD H,(IX+1)", "DD6601"], ["LD (IX+1),L", "DD7501"],
      ["ADD A,(IX+5)", "DD8605"], ["SUB (IY+5)", "FD9605"], ["CP (IX+5)", "DDBE05"], ["AND (IX)", "DDA600"],
      ["POP IX", "DDE1"], ["PUSH IY", "FDE5"], ["EX (SP),IX", "DDE3"], ["JP (IX)", "DDE9"], ["JP (IY)", "FDE9"], ["LD SP,IX", "DDF9"],
      ["INC IXH", "DD24"], ["DEC IXL", "DD2D"], ["LD IXH,$12", "DD2612"], ["LD IYL,$12", "FD2E12"], ["LD B,IXH", "DD44"], ["LD IXL,A", "DD6F"],
      ["LD IXH,IXL", "DD65"], ["LD IYL,IYH", "FD6C"], ["ADD A,IXH", "DD84"], ["CP IYL", "FDBD"],
      ["SUB A,B", "90"], ["ADD B", "80"], ["CP A,$12", "FE12"], ["EX AF,AF", "08"], ["SL1 B", "CB30"], ["IN (C)", "ED70"], ["LD A, ( IX + 5 )", "DD7E05"],
      ["LD A,(1+2)*3", "3E09"], ["LD A,(3)", "3A0300"], ["LD HL,(2+3)*4", "211400"], ["JP $", "C30010"], ["JR $", "18FE"], ["DJNZ $+2", "1000"],
      ["LD A,'A'", "3E41"], ["LD A,0FFh", "3EFF"], ["LD A,&HFF", "3EFF"], ["LD A,0b101", "3E05"], ["LD A,-1", "3EFF"], ["LD HL,-1", "21FFFF"],
      ["LD A,LOW($1234)", "3E34"], ["LD A,HIGH($1234)", "3E12"], ["RST 38h", "FF"], ["RST 0", "C7"], ["ld a,#5", "3E05"], ["ex af,af' ; swap", "08"]
    ];
    for (const [src, expected] of cases) golden(src, expected);
    // JR wraps around the 64 KiB address space.
    golden("JR $0002", "1802", 0xfffe);
    golden("JR $FFF0", "18EE", 0x0000);
  });

  it("encodes one instruction without passes, as the disassembler checks it", () => {
    assert.equal(hex(encodeInstruction("JR", ["$1014"], 0x1000)), "1812");
    assert.throws(() => encodeInstruction("LD", ["A", "X"]));
  });
});

describe("Z80 assembler", () => {
  it("assembles data, directives and expressions", () => {
    golden("DB 1,2,\"AB\",'C'\nDW $1234,label\nlabel: DS 3,$FF\nDEFM \"x\"", "010241424334120910FFFFFF78");
    golden("DEFB \"ｱｲ\",\"\\x80\"", "B1B280");
    golden("COUNT EQU 5\nLD B,COUNT*2\nVALUE = COUNT+1\nLD C,VALUE", "060A0E06");
    golden("LD HL,later\nlater: NOP", "21031000");
    golden("NOP\nALIGN 4\nNOP", "0000000000");
    golden("a1 EQU a2+1\na2 EQU a3+1\na3 EQU 1\nDB a1", "03");
    golden("DB 1+2*3,(1+2)*3, 0b1010, 0FFh, &12, &H34, $56, 0x78, LOW($1234), HIGH($1234), 'A'", "07090AFF1234567834 1241");
    golden("DB \"a;b,c\\n\\x41\",0 ; comment", "613B622C630A4100");
    golden(".db LOW($), HIGH($)\nend\nunsupported", "0010");
    golden("DW 0B8h, 0b101h, 0C000h", "B800 01B1 00C0");
    assert.equal(assemble("ORG $100\nNOP\nORG $110\nNOP").binary.length, 0x11);
  });

  it("takes 7-bit characters and half-width katakana as they are, and others as numbers", () => {
    reject("DB \"あ\"", "ASM040", "そのまま書けません");
    golden("DB \"A\\xB1ｱ\"", "41B1B1");
    golden("LD A,'ｱ'", "3EB1");
  });

  it("reports what g850asm rejects", () => {
    const cases: Array<[string, string, string?]> = [
      ["LD (HL),(HL)", "ASM021", "メモリ"], ["LD H,IXL", "ASM021", "H/L"], ["LD IXH,IYL", "ASM021", "IX と IY"], ["LD IXH,(IX+1)", "ASM021", "IXH"],
      ["LD A,(IX+128)", "ASM040", "変位"], ["ORG $1000\nJR $1100", "ASM040", "届きません"], ["RST 3", "ASM040", "RST"], ["IM 3", "ASM040", "割り込みモード"],
      ["BIT 8,A", "ASM040", "ビット番号"], ["EX DE,IX", "ASM021"], ["ADD IX,HL", "ASM021"], ["ADC IX,BC", "ASM021"], ["ADD B,C", "ASM021"],
      ["OUT (C),1", "ASM021", "OUT (C)"], ["JP (IX+1)", "ASM021"], ["JR PO,$", "ASM021", "条件"], ["RLC IXH", "ASM021"], ["BIT 0,(IX+1),A", "ASM021"],
      ["SET 0,B,A", "ASM021"], ["LD A,(B)", "ASM021", "間接"], ["LD A,256", "ASM040", "範囲外"], ["PUSH SP", "ASM021"], ["FOO A", "ASM020", "FOO"],
      ["LD A,undefined", "ASM031", "undefined"], ["x: NOP\nx: NOP", "ASM030", "x"], ["C EQU 5\nLD A,C", "ASM030", "レジスタ"], ["I: NOP\nLD A,I", "ASM030", "レジスタ"], ["ORG $FFFF\nLD HL,0", "ASM050", "16 ビット"],
      ["ORG $100\nNOP\nORG $100\nNOP", "ASM050", "重複"], ["ORG $10000", "ASM040"], ["DB 256", "ASM040"], ["ALIGN 0", "ASM040"], ["DS -1", "ASM040"],
      ["DB 1/0", "ASM040"], ["NOP 1", "ASM021"], ["DB 1,", "ASM010"], ["ASSERT 0", "ASM070"], ["a1 EQU a1\nDB a1", "ASM032"],
      ["a1 EQU a2\na2 EQU a1\nDB a1", "ASM032"], ["a1 EQU a1+1", "ASM001"], ["a1 EQU missing\nDB a1", "ASM031"], ["DB \"bad", "ASM010"],
      ["DB '\\q'", "ASM010"], ["LD A,,1", "ASM010"], ["LD A,()", "ASM010"], ["EQU 2", "ASM032"], ["DB 1 << 64", "ASM040"],
      ["DB 999999999999999999999999", "ASM010"], ["start\nRET", "ASM020", "':'"], ["DB 0b102", "ASM010"], ["DB BANK(1)", "ASM020", "BANK"], ["DP 1", "ASM020"]
    ];
    for (const [src, code, fragment] of cases) reject(src, code, fragment);
  });

  it("reports several independent problems in one document", () => {
    const issues = lintAsm("LD A,missing\nRET\nFOO\nJR $+999");
    assert.deepEqual(issues.map(i => [i.range.line, i.code]), [[0, "ASM031"], [2, "ASM020"], [3, "ASM040"]]);
    assert.deepEqual(issues[0].range, { line: 0, start: 5, end: 12 });
  });

  it("resolves INCLUDE and INCBIN through the host", () => {
    const files = new Map<string, string>([[path.resolve("/proj/consts.inc"), "PUTCHR EQU $BE62\n"], [path.resolve("/proj/lib/data.bin"), "\x01\x02\x03"]]);
    const host: AsmHost = {
      readText: p => files.get(path.resolve(p)),
      readBinary: p => { const t = files.get(path.resolve(p)); return t === undefined ? undefined : Uint8Array.from([...t].map(c => c.charCodeAt(0))); }
    };
    const options = { filePath: path.resolve("/proj/main.asm"), host, includeDirectories: [path.resolve("/proj/lib")] };
    const ok = assemble("INCLUDE \"consts.inc\"\nCALL PUTCHR\nINCBIN \"data.bin\",1", options);
    assert.deepEqual(ok.issues, []);
    assert.equal(hex(ok.binary), "CD62BE0203");
    assert.deepEqual(ok.inputFiles.map(f => path.basename(f)).sort(), ["consts.inc", "data.bin", "main.asm"]);
    assert.equal(lintAsm("INCLUDE \"nothere.inc\"\nRET", options)[0].code, "ASM060");
    assert.equal(lintAsm("INCLUDE \"x.inc\"")[0].severity, "warning");
  });

  it("gives the program's lines, labels and the address of END", () => {
    const r = assemble("        ORG $100\nstart:  LD A,1\n        DB 2\nhere:   ORG $200\n        RET\n        END start\n");
    assert.deepEqual(r.lines.map(l => [l.line, l.address, l.length, l.code]), [[1, 0x100, 2, true], [2, 0x102, 1, false], [4, 0x200, 1, true]]);
    assert.equal(r.labels.get("START"), 0x100);
    assert.equal(r.labels.get("HERE"), 0x103);
    assert.equal(r.run, 0x100);
    assert.equal(r.names.get("START"), "start");
    // g850asm does not read END's address: a mistake there is only a warning.
    assert.deepEqual(lintAsm("NOP\nEND nowhere").map(i => [i.code, i.severity]), [["ASM031", "warning"]]);
  });

  it("works values out that come right once the names are known", () => {
    golden("DB 1 << later\nlater EQU 3", "08");
    golden("DB 12/later\nlater EQU 3", "04");
    golden(`${Array.from({ length: 50 }, (_, i) => `e${i} EQU e${i + 1}+1\n`).join("")}e50 EQU 0\nDW e0`, "3200");
    reject(`DB ${"(".repeat(300)}1${")".repeat(300)}`, "ASM010");
  });

  it("takes no register name for a define", () => {
    assert.deepEqual(lintAsm("        NOP\n", { defines: { HL: 1 } }).map(i => i.code), ["ASM030"]);
  });

  it("says that a define is not a number", () => {
    assert.deepEqual(lintAsm("        NOP\n", { defines: { X: "a" as unknown as number } }).map(i => i.code), ["ASM030"]);
  });
});

describe("instruction table", () => {
  // What each letter of the forms stands for, to put every form through the encoder.
  const sample: Record<string, string> = { r: "B", "r'": "C", x: "IXH", ii: "IX", rp: "BC", qq: "BC", cc: "NZ", jc: "NC", b: "3", n: "$12", nn: "$1234", e: "$", p: "$38", "(n)": "($12)", "(nn)": "($1234)", "(ii+d)": "(IX+5)", "(ii)": "(IX)" };
  it("has forms that all assemble", () => {
    for (const name of Object.keys(INSTRUCTIONS)) {
      for (const line of formLines(name)) {
        const [m, operands = ""] = line.split(/ (.*)/);
        const text = operands ? `${m} ${operands.split(",").map(o => sample[o] ?? o).join(",")}` : m;
        const issues = lintAsm(`        ORG $1000\n        ${text}\n`);
        assert.deepEqual(issues, [], `${line} as ${text}`);
      }
      assert.ok(INSTRUCTIONS[name].ja && INSTRUCTIONS[name].en, name);
    }
    assert.match(legend("LD"), /r = A B C D E H L/);
    assert.ok(Object.keys(DIRECTIVE_INFO).every(d => lintAsm(`        ${DIRECTIVE_INFO[d].form.replace(/^name /, "n ").replace("\"g850.inc\"", "\"x.inc\"").replace("\"file.bin\"", "\"x.bin\"").replace("size", "1")}`).every(i => i.code === "ASM060")), "directive examples");
  });
});

describe("assembly editing", () => {
  it("knows what can be typed", () => {
    assert.equal(completionContext("        ")?.kind, "op");
    assert.equal(completionContext("loop:   L")?.kind, "op");
    assert.equal(completionContext("count ")?.kind, "equ");
    assert.deepEqual(completionContext("        LD ")?.registers.slice(0, 7), ["A", "B", "C", "D", "E", "H", "L"]);
    assert.ok(completionContext("        LD A,")?.registers.includes("I"));
    assert.ok(!completionContext("        LD HL,")?.registers.includes("A"));
    assert.deepEqual(completionContext("        JR ")?.registers, ["NZ", "Z", "NC", "C"]);
    assert.ok(completionContext("        JP ")?.registers.includes("PO"));
    assert.deepEqual([...completionContext("        LD A,(")!.registers].sort(), ["BC", "DE", "HL", "IX", "IY"]);
    assert.deepEqual(completionContext("        PUSH ")?.registers, ["BC", "DE", "HL", "AF", "IX", "IY"]);
    assert.equal(completionContext("        LD A,1 ; x"), undefined);
    assert.equal(completionContext("        DB \"a"), undefined);
    assert.equal(completionContext("        EX AF,AF'")?.kind, undefined);
    assert.equal(completionContext("        NOP "), undefined);
  });

  it("tells instructions, registers, conditions and names apart", () => {
    assert.deepEqual(asmWordAt("loop:   ld a,(ix+5)", 9), { kind: "instruction", name: "LD", start: 8, end: 10 });
    assert.equal(asmWordAt("        LD A,(IX+5)", 15)?.kind, "register");
    assert.equal(asmWordAt("        JP NZ,loop", 12)?.name, "NZ");
    assert.equal(asmWordAt("        JP NZ,loop", 15)?.kind, "name");
    assert.deepEqual(asmWordAt("        EX AF,AF'", 14), { kind: "register", name: "AF'", start: 14, end: 17 });
    assert.equal(asmWordAt("count   EQU 5", 9)?.name, "EQU");
    assert.equal(asmWordAt("        DB \"LD\"", 13), undefined);
    assert.equal(nameAt("        LD A,$7D00", 15), undefined);
  });

  it("finds definitions in the file and its INCLUDEs", () => {
    const files = new Map<string, string>([[path.resolve("/p/main.asm"), "        INCLUDE \"defs.inc\"\nstart:  CALL PUTCHR\n        JR start\n"], [path.resolve("/p/defs.inc"), "PUTCHR  EQU $BE62 ; 1 文字表示\n"]]);
    const options = { host: { readText: (f: string) => files.get(path.resolve(f)), readBinary: () => undefined } };
    const found = definitionAt(path.resolve("/p/main.asm"), 1, 15, options);
    assert.equal(found?.targets[0].file, path.resolve("/p/defs.inc"));
    assert.equal(found?.targets[0].value, "$BE62");
    assert.equal(found?.targets[0].comment, "1 文字表示");
    assert.equal(definitionAt(path.resolve("/p/main.asm"), 2, 12, options)?.targets[0].line, 1);
    assert.equal(definitionAt(path.resolve("/p/main.asm"), 0, 20, options)?.targets[0].file, path.resolve("/p/defs.inc"));
  });
});
