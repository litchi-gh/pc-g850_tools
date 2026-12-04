// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/completion.test.ts (2026-12-02) and made over for the PC-G850 (Z80).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DIRECTIVES, lintAsm } from "../asm/assembler";
import { completionContext } from "../asm/completion";
import { MNEMONICS } from "../asm/encoder";
import { DIRECTIVE_INFO, INSTRUCTIONS, legend } from "../asm/instructions";

const at = (line: string): string => {
  const c = completionContext(line);
  return c ? `${c.kind} ${c.op ?? ""} "${c.prefix}"@${c.start} ${c.registers.join(" ")}`.trim() : "none";
};

/** Whether the assembler takes an instruction, with a label for values. */
const takes = (line: string): boolean => lintAsm(`        ORG 0100H\nhere:   ${line}\n`).length === 0;

describe("assembly completion", () => {
  it("has every instruction and directive, and no other", () => {
    assert.deepEqual(Object.keys(INSTRUCTIONS).sort(), [...MNEMONICS].sort());
    assert.deepEqual(Object.keys(DIRECTIVE_INFO).sort(), [...DIRECTIVES].sort());
    for (const name of MNEMONICS) legend(name);
  });

  it("offers only registers the assembler takes there", () => {
    let count = 0;
    for (const name of Object.keys(INSTRUCTIONS)) {
      const first = completionContext(`        ${name} `);
      if (!first) continue;
      for (const r of first.registers) {
        // A register alone, or followed by one the list offers for the second operand.
        const second = completionContext(`        ${name} ${r},`);
        if (!second || second.registers.length === 0) {
          // The second operand is a value, a port or (C): one of these fits.
          assert.ok(["", ",5", ",here", ",(here)", ",(5)", ",(C)"].some(v => takes(`${name} ${r}${v}`)), `${name} ${r}`);
          count++;
          continue;
        }
        for (const s of second.registers) {
          assert.ok(takes(`${name} ${r},${s}`), `${name} ${r},${s}`);
          count++;
        }
      }
    }
    // Inside parentheses: (HL), (IX+d), (C) ...
    for (const [line, write] of [["LD A,(", (r: string) => `LD A,(${r})`], ["JP (", (r: string) => `JP (${r})`], ["IN A,(", (r: string) => `IN A,(${r})`], ["CP (", (r: string) => `CP (${r})`]] as const) {
      for (const r of completionContext(`        ${line}`)!.registers) { assert.ok(takes(write(r)), write(r)); count++; }
    }
    assert.ok(count > 200, String(count));
  });

  it("knows where an instruction goes", () => {
    assert.equal(at(""), "op  \"\"@0");
    assert.equal(at("        LD"), "op  \"LD\"@8");
    assert.equal(at("start:  ca"), "op  \"ca\"@8");
    assert.equal(at("start:"), "op  \"\"@6");
    assert.equal(at("WORK "), "equ  \"\"@5");
    assert.equal(at("WORK E"), "equ  \"E\"@5");
  });

  it("offers the registers that fit the operand", () => {
    assert.equal(at("        LD "), "operand LD \"\"@11 A B C D E H L I R BC DE HL SP IX IY IXH IXL IYH IYL");
    assert.equal(at("        ADD "), "operand ADD \"\"@12 A HL IX IY");
    assert.equal(at("        ADD HL,"), "operand ADD \"\"@15 BC DE HL SP");
    assert.equal(at("        ADD IX,"), "operand ADD \"\"@15 BC DE IX SP", "ADD IX,IY is not an instruction");
    assert.equal(at("        ADD IY,"), "operand ADD \"\"@15 BC DE IY SP");
    assert.equal(at("        LD (HL),"), "operand LD \"\"@16 A B C D E H L");
    assert.equal(at("        LD (IX+5),"), "operand LD \"\"@18 A B C D E H L");
    assert.equal(at("        LD SP,"), "operand LD \"\"@14 HL IX IY");
    assert.equal(at("        LD I,"), "operand LD \"\"@13 A");
    assert.equal(at("        EX "), "operand EX \"\"@11 DE AF");
    assert.equal(at("        EX DE,"), "operand EX \"\"@14 HL");
    assert.equal(at("        EX (SP),"), "operand EX \"\"@16 HL IX IY");
    assert.equal(at("        OUT (C),"), "operand OUT \"\"@16 A B C D E H L");
    assert.equal(at("        BIT 3,"), "operand BIT \"\"@14 A B C D E H L");
    assert.equal(at("        RET "), "operand RET \"\"@12 NZ Z NC C PO PE P M");
    assert.equal(at("        PUSH I"), "operand PUSH \"I\"@13 BC DE HL AF IX IY");
    assert.equal(at("        LD A,(I"), "operand LD \"I\"@14 HL IX IY BC DE");
    assert.equal(at("        IN A,("), "operand IN \"\"@14 C");
    assert.equal(at("        JR lo"), "operand JR \"lo\"@11 NZ Z NC C", "a condition or a label");
    assert.equal(at("        DJNZ lo"), "operand DJNZ \"lo\"@13", "a branch: names only");
    assert.equal(at("        IM "), "operand IM \"\"@11");
    assert.equal(at("        DW ms"), "operand DW \"ms\"@11");
    assert.equal(at("SIZE EQU ms"), "operand EQU \"ms\"@9");
    assert.equal(at("SIZE = ms"), "operand EQU \"ms\"@7");
    assert.equal(at("        .DB "), "operand DB \"\"@12");
  });

  it("stays out of the way", () => {
    for (const line of ["        NOP ", "        ; LD A", "        DB \"st", "        LD A,$BE", "        LD A,&HB", "        LD A,0B", "        LD A,(HL) ", "        LD A ", "        INCLUDE ", "        INCBIN ", "        END "]) assert.equal(at(line), "none", line);
  });
});
