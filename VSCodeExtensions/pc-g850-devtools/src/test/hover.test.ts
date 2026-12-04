// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/hover.test.ts (2026-12-02) and made over for the PC-G850 (Z80).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CONDITIONS, REGISTERS as ENCODER_REGISTERS } from "../asm/encoder";
import { asmWordAt, OPERATIONS, registerText, REGISTERS } from "../asm/hover";
import { INSTRUCTIONS } from "../asm/instructions";
import { setLanguage } from "../l10n";

const at = (line: string, column: number): string => {
  const w = asmWordAt(line, column);
  return w ? `${w.kind} ${w.name}` : "none";
};

describe("assembly hover", () => {
  it("tells instructions, directives, registers and names apart", () => {
    const line = "start:  LD    A,(table)      ; LD here";
    assert.equal(at(line, 2), "name start");
    assert.equal(at(line, 8), "instruction LD");
    assert.equal(at(line, 14), "register A");
    assert.equal(at(line, 19), "name table");
    assert.equal(at(line, 33), "none");
    assert.equal(at("        ld    a,5", 9), "instruction LD");
    assert.equal(at("        .ORG  0100H", 10), "directive ORG");
    assert.equal(at("WORK    EQU   0180H", 1), "name WORK");
    assert.equal(at("WORK    EQU   0180H", 9), "directive EQU");
    assert.equal(at("C:      RET", 0), "name C", "a label may have a register's name");
    assert.equal(at("IX      EQU   5", 1), "name IX");
    assert.equal(at("        LD    (IX+5),A", 15), "register IX");
    assert.equal(at("        JP    NZ,loop", 15), "register NZ");
    assert.equal(at("        JP    NZ,loop", 18), "name loop");
    assert.equal(at("        EX    AF,AF'", 18), "register AF'");
    assert.equal(at("        DB    \"LD A\"", 16), "none");
    assert.equal(at("        LD    A,$BE", 17), "none");
    assert.equal(at("        CALL  text_draw     ; text.inc", 16), "name text_draw");
  });
  it("describes every register and condition, and only what there is", () => {
    for (const name of Object.keys(OPERATIONS)) assert.ok(name in INSTRUCTIONS, name);
    for (const r of [...ENCODER_REGISTERS, ...CONDITIONS]) assert.ok(Object.hasOwn(REGISTERS, r), r);
    for (const r of Object.values(REGISTERS)) assert.ok(r.ja && r.en);
    setLanguage("en");
    try { assert.equal(registerText("HL"), "16 bits (H and L), for addresses"); } finally { setLanguage("ja"); }
    assert.match(registerText("C"), /キャリー/);
  });
});
