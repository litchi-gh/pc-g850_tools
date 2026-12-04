// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/basicHelp.test.ts (2026-12-02) and made over for the PC-G850.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { basicContext, basicNames, basicWordAt, keywordsFor } from "../basic/completion";
import { BASIC_HELP, forms, keywordOf, notes, UNKNOWN } from "../basic/help";
import { pcG850Dialect } from "../dialects/pcG850";
import { setLanguage } from "../l10n";

const at = (line: string): string => {
  const c = basicContext(line);
  return c ? `${c.kind} "${c.prefix}"@${c.start}` : "none";
};

describe("BASIC completion and hover", () => {
  it("explains every keyword of the dictionary as what it is there", () => {
    const all = new Set([...pcG850Dialect.statements, ...pcG850Dialect.functions]);
    for (const k of all) if (!UNKNOWN.has(k)) assert.ok(keywordOf(k), k);
    for (const [k, h] of Object.entries(BASIC_HELP)) {
      for (const kind of h.kinds) {
        // A statement here is one for the checker; a function, one of the codes from 80h.
        if (kind === "statement") assert.ok(pcG850Dialect.statements.has(k), `${k} statement`);
        if (kind === "function") assert.ok(pcG850Dialect.functions.has(k), `${k} function`);
      }
    }
    for (const k of pcG850Dialect.statements) assert.ok(BASIC_HELP[k].kinds.includes("statement"), k);
    // The operators have codes from 80h too, but are not functions.
    assert.deepEqual([...pcG850Dialect.functions].filter(k => !BASIC_HELP[k].kinds.includes("function")).sort(), ["AND", "MOD", "NOT", "OR", "XOR"]);
  });
  it("says which models lack a keyword, in both languages", () => {
    assert.deepEqual(Object.keys(BASIC_HELP).filter(k => BASIC_HELP[k].lacking).sort(), ["AUTO", "BLOAD", "BSAVE"]);
    assert.match(notes(BASIC_HELP.BLOAD), /PC-G850S にはない/);
    setLanguage("en");
    try {
      assert.match(notes(BASIC_HELP.BLOAD), /Not on the PC-G850S/);
      assert.ok(forms(BASIC_HELP.LINE).every(f => !/[ぁ-んァ-ヶ一-龯]/.test(f)), forms(BASIC_HELP.LINE).join(" "));
    } finally { setLanguage("ja"); }
  });
  it("offers and explains the keywords of other models, saying which models have them", () => {
    assert.deepEqual(Object.keys(BASIC_HELP).filter(k => BASIC_HELP[k].only).sort(), ["CLOAD", "CSAVE", "ROT"]);
    assert.ok(keywordsFor("statement").includes("CLOAD") && keywordsFor("statement").includes("CSAVE"));
    assert.ok(keywordsFor("value").includes("ROT") && !keywordsFor("statement").includes("ROT"));
    assert.equal(keywordOf("cload?"), "CLOAD");
    assert.equal(keywordOf(basicWordAt("10 A=8 ROT 3", 9)!.word), "ROT");
    assert.ok(BASIC_HELP.CLOAD.directOnly && !BASIC_HELP.CSAVE.directOnly);
    assert.match(notes(BASIC_HELP.CSAVE), /PC-E200、PC-E220、PC-G802、PC-G813、PC-G815、PC-G850S にある（PC-G850、PC-G850V、PC-G850VS にはない）/);
    assert.match(notes(BASIC_HELP.ROT), /PC-E220 にある/);
    assert.match(notes(BASIC_HELP.CLOAD), /働きは確かめていない/);
    assert.deepEqual([...basicNames("10 A=8 ROT 3").variables], ["A"]);
    setLanguage("en");
    try {
      assert.match(notes(BASIC_HELP.CLOAD), /On the PC-E200, PC-E220, PC-G802, PC-G813, PC-G815, PC-G850S only \(not on the PC-G850/);
      assert.ok(forms(BASIC_HELP.CSAVE).every(f => !/[ぁ-んァ-ヶ一-龯]/.test(f)), forms(BASIC_HELP.CSAVE).join(" "));
    } finally { setLanguage("ja"); }
  });
  it("knows where a statement, a value and a line to go to are typed", () => {
    assert.equal(at("10 PR"), "statement \"PR\"@3");
    assert.equal(at("10 "), "statement \"\"@3");
    assert.equal(at("10PR"), "statement \"PR\"@2");
    assert.equal(at("10 A=1:pr"), "statement \"pr\"@7");
    assert.equal(at("10 *LOOP:PR"), "statement \"PR\"@9");
    assert.equal(at("10 IF A=1 THEN PR"), "statement \"PR\"@15");
    assert.equal(at("10 PRINT CH"), "value \"CH\"@9");
    assert.equal(at("10 PRINT LEFT$"), "value \"LEFT$\"@9");
    assert.equal(at("10 A=S"), "value \"S\"@5");
    assert.equal(at("10 GOTO "), "target \"\"@8");
    assert.equal(at("10 GOTO 1"), "target \"1\"@8");
    assert.equal(at("10 GOSUB *L"), "target \"*L\"@9");
    assert.equal(at("10 ON A GOTO 100,2"), "target \"2\"@17");
    assert.equal(at("10 IF A THEN 1"), "target \"1\"@13");
    assert.equal(at("10 IF A THEN B=1 ELSE 2"), "target \"2\"@22");
    assert.equal(at("10 RESTORE "), "target \"\"@11");
    assert.equal(at("10 A=B*C"), "value \"C\"@7");
    assert.equal(at("10 PRINT \"A\":PR"), "statement \"PR\"@13");
    for (const line of ["10 PRINT \"PR", "10 REM PR", "10 A=1:REM PR", "10 ' PR", "10 DATA PR", "10 POKE &H1", "10 CALL &H1", "10", "10 A=12"]) assert.equal(at(line), "none", line);
  });
  it("finds the lines, labels and variables", () => {
    const n = basicNames("10 *START:A=1:B$=\"X Y\"\n20 DIM T(5),N$(3)*10\n30 FOR I=1 TO 10 STEP 2:T(I)=A*C:NEXT I\n40 GOTO *START\n50 REM ZZ\n60 DATA QQ,WW\n70 PRINT &H1F;1.5E3;CHR$ 65\n");
    assert.deepEqual([...n.lines.keys()], [10, 20, 30, 40, 50, 60, 70]);
    assert.deepEqual([...n.labels], [["START", 0]]);
    assert.deepEqual([...n.variables].sort(), ["A", "B$", "C", "I", "N$(", "T("]);
  });
  it("finds the word under the mouse", () => {
    const word = (line: string, column: number): string | undefined => basicWordAt(line, column)?.word;
    assert.equal(word("10 PRINT CHR$ 65", 5), "PRINT");
    assert.equal(word("10 PRINT CHR$ 65", 10), "CHR$");
    assert.equal(word("10 INPUT#1,A", 5), "INPUT#");
    assert.equal(word("10 GOTO 100", 9), "100");
    assert.equal(word("10 GOTO *LOOP", 10), "*LOOP");
    assert.equal(word("10 A=B*SIN 1", 8), "SIN");
    assert.equal(word("10 PRINT \"GOTO\"", 11), undefined);
    assert.equal(word("10 REM GOTO", 8), undefined);
    assert.equal(keywordOf("bload?"), "BLOAD");
    assert.equal(keywordOf("print#"), "PRINT");
    assert.equal(keywordOf("A$"), undefined);
    assert.equal(keywordOf("toString"), undefined);
  });
  it("gives statements where one starts, and the rest inside", () => {
    assert.ok(keywordsFor("statement").includes("PRINT") && !keywordsFor("statement").includes("SIN"));
    assert.ok(keywordsFor("value").includes("SIN") && keywordsFor("value").includes("TO") && !keywordsFor("value").includes("CLS"));
  });
});
