// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/basic.test.ts (2026-12-01) and made over for the PC-G850 (Z80).
// PC-G850 BASIC: the keywords (checked against a ROM's own table when one is at hand), the syntax check, the help
// and the completion. (BASIC in RAM, and running it, are tested with the emulator in phase 2.)
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";
import { basicContext, basicNames, basicWordAt, keywordsFor } from "../basic/completion";
import { BASIC_HELP, forms, keywordOf, notes } from "../basic/help";
import { LintIssue } from "../core";
import { encodeNumber, formatNumber } from "../emu/basic";
import { errorOnScreen } from "../emu/basicState";
import { checkedAbbreviation, DIRECT_ONLY, KEYWORD_CODES, keywordAt, OTHER_MODEL_STATEMENTS, pcG850Dialect } from "../dialects/pcG850";
import { setLanguage } from "../l10n";
import { encodedLength, lint } from "../linter/parser";

const check = (source: string, options = { requireLineNumbers: true, checkMissingTargets: true }): LintIssue[] => lint(source, pcG850Dialect, options);
const codes = (source: string): string[] => check(source).map(i => i.code);

// A ROM to read the keyword table of, at test time only (nothing of it is kept): G850_ROM, or the emulator's beside this repository.
const romFile = process.env.G850_ROM ?? path.resolve(__dirname, "..", "..", "..", "..", "..", "Emulator", "app", "rom", "PC-G850V.ROM");

/** The ROM's keyword table: a length, the name, the code, and 00h between initials (as the emulator's BasicImage reads it). */
function romKeywords(rom: Uint8Array): Map<string, number> {
  const words = new Map<string, number>();
  const at = Buffer.from(rom).indexOf(Buffer.from("\x03ABS", "latin1"));
  for (let i = at; at >= 0 && i < rom.length;) {
    const n = rom[i];
    if (n === 0) { i++; continue; }
    if (n > 12 || i + n + 1 >= rom.length) break;
    const name = Buffer.from(rom.subarray(i + 1, i + 1 + n)).toString("latin1");
    if (!/^[A-Z$#]+$/.test(name)) break;
    if (rom[i + 1 + n] !== 0) words.set(name, rom[i + 1 + n]);
    i += n + 2;
  }
  return words;
}

describe("keywords", () => {
  it("are those of the ROM, with their codes", { skip: fs.existsSync(romFile) ? false : "no ROM (set G850_ROM)" }, () => {
    const rom = romKeywords(fs.readFileSync(romFile));
    assert.deepEqual([...rom.keys()].sort(), [...KEYWORD_CODES.keys()].sort());
    for (const [word, code] of rom) assert.equal(KEYWORD_CODES.get(word), code, word);
  });

  it("are all explained, and nothing else is", () => {
    assert.equal(KEYWORD_CODES.size, 142);
    // And the keywords of other models that the PC-G850 does not have (CLOAD, CSAVE, ROT).
    assert.deepEqual(Object.keys(BASIC_HELP).sort(), [...KEYWORD_CODES.keys(), ...OTHER_MODEL_STATEMENTS, "ROT"].sort());
    for (const [word, help] of Object.entries(BASIC_HELP)) {
      assert.ok(help.forms.some(f => f.includes(word.replace(/\$$/, ""))), word);
      assert.equal(help.noteJa === undefined, help.noteEn === undefined, word);
      setLanguage("en");
      assert.ok(!/[ぁ-んァ-ヶ一-龯]/.test(forms(help).join(" ") + notes(help)), `${word}: ${forms(help).join(" ")} ${notes(help)}`);
      setLanguage("ja");
      assert.ok(/[ぁ-んァ-ヶ一-龯]/.test(notes(help)), word);
    }
    for (const word of DIRECT_ONLY) assert.ok(BASIC_HELP[word].directOnly, word);
    assert.deepEqual(["print#", "INPUT#", "chr$", "FOO", "PRINT$"].map(keywordOf), ["PRINT", "INPUT", "CHR$", undefined, undefined]);
  });

  it("are found as the machine finds them, the longest first", () => {
    assert.equal(keywordAt("PRINTA", 0), "PRINT");
    assert.equal(keywordAt("ENDIF", 0), "ENDIF");
    assert.equal(keywordAt("PIX", 0), "PI");
    assert.equal(keywordAt("SCORE", 2), "OR");
    assert.equal(keywordAt("A=1", 0), undefined);
  });

  it("are counted as the machine keeps them (a keyword is 2 bytes)", () => {
    assert.equal(encodedLength("PRINT A", pcG850Dialect), 3);
    assert.equal(encodedLength("GOTO 100", pcG850Dialect), 5);
    assert.equal(encodedLength("ON A GOTO 10,20", pcG850Dialect), 2 + 1 + 2 + 3 + 1 + 3);
    assert.equal(encodedLength("REM HELLO", pcG850Dialect), 7);
    assert.equal(encodedLength("PRINT \"A B\"", pcG850Dialect), 7);
  });
});

describe("syntax check", () => {
  it("lets a good program be", () => {
    const program = [
      "10 *START:CLS:PRINT \"HELLO\";",
      "20 FORI=1TO10:PRINTI:NEXTI",
      "30 FOR J=1 TO 3 STEP 2",
      "40   IF J>1 THEN LET K=J ELSE GOSUB 200",
      "50 NEXT J",
      "60 WHILE A<5:A=A+1:WEND",
      "70 REPEAT:B=B+1:UNTIL B>3",
      "80 IF A=5 THEN",
      "90   P.\"FIVE\"",
      "100 ELSE",
      "110   PRINT \"OTHER\"",
      "120 ENDIF",
      "130 SWITCH A",
      "140 CASE 1:PRINT \"ONE\"",
      "150 DEFAULT:PRINT \"?\"",
      "160 ENDSWITCH",
      "170 ON A GOTO 10,200",
      "180 GOTO *START ' again",
      "190 X$=INKEY$:IF X$=\"\" THEN 190",
      "200 RETURN:REM done",
      "210 AB(1)=2:DATA 1,\"TO\",ORANGE",
      "220 PRINT \"ｱｲｳ¥\":CALL &H100:END"
    ].join("\n");
    assert.deepEqual(check(program), []);
  });

  it("reports what the machine does not take", () => {
    const cases: Array<[string, string, LintIssue["severity"]?]> = [
      ["PRINT 1", "G850001"], ["65280 END", "G850002"], ["10 END\n10 END", "G850003", "warning"], ["20 END\n10 END", "G850004", "warning"],
      ["10", "G850006", "warning"], [`10 PRINT "${"A".repeat(260)}"`, "G850007"], ["10 *A:END\n20 *A:END", "G850005"],
      ["10 PRINT \"漢\"", "G850008", "warning"], ["10 PRINT 漢", "G850008"], ["10 PRINT \"A", "G850010", "warning"],
      ["10 PRINT (1))", "G850011"], ["10 PRINT ((1)", "G850012"],
      ["10 FOO 1", "G850021"], ["10 SIN 1", "G850021"], ["10 TOTAL=1", "G850021"], ["10 FOR I=1", "G850022"], ["10 ON A PRINT", "G850022"],
      ["10 IF A THEN B=1", "G850023", "warning"], ["10 LIST", "G850024"], ["10 A=1:CASE 1", "G850025"], ["10 ON ERROR GOTO 100\n100 END", "G850026", "warning"],
      ["10 NEXT I", "G850030", "warning"], ["10 WEND", "G850030"], ["10 ENDIF", "G850030"], ["10 WHILE A", "G850031"], ["10 FOR I=1 TO 2", "G850031", "warning"],
      ["10 IF A THEN\n20 END", "G850031"], ["10 GOTO 99", "G850040", "warning"], ["10 GOSUB *NONE", "G850041", "warning"], ["10 RESTORE \"DATA1\"", "G850041", "warning"]
    ];
    for (const [source, code, severity] of cases) {
      const found = check(source).filter(i => i.code === code);
      assert.equal(found.length > 0, true, `${source}: ${JSON.stringify(check(source))}`);
      assert.equal(found[0].severity, severity ?? "error", source);
    }
    assert.deepEqual(codes("10 \"DATA1\":DATA 1\n20 RESTORE \"DATA1\""), []);
    assert.deepEqual(codes("PRINT 1"), ["G850001"]);
    assert.deepEqual(check("PRINT 1", { requireLineNumbers: false, checkMissingTargets: false }), []);
    assert.deepEqual(check("10 GOTO 99", { requireLineNumbers: true, checkMissingTargets: false }), []);
  });

  it("takes the statements of other models that the PC-G850 does not have", () => {
    // Forms the PC-E200, PC-E220, G802, G813, G815 and G850S ROMs took in the emulator (2026-12-02).
    const program = [
      "10 CSAVE \"PROG\"",
      "20 CSAVE M \"MC\";&H100,&H1FF:PRINT \"OK\"",
      "30 IF A THEN CSAVE",
      "40 A=8 ROT 3:PRINT A",
      "50 CS.\"X\""
    ].join("\n");
    assert.deepEqual(check(program), []);
    // CLOAD is typed directly only (ERROR 12 in a program on those ROMs).
    assert.deepEqual(codes("10 CLOAD"), ["G850024"]);
    assert.deepEqual(codes("10 CLOAD? \"A\""), ["G850024"]);
    assert.deepEqual(check("CLOAD M \"MC\";&H100\nCLOAD", { requireLineNumbers: false, checkMissingTargets: true }), []);
    // What the PC-G850 reads is not changed: CLO. is CLOSE on its table, and ROT is a variable's name there.
    assert.equal(checkedAbbreviation("CLO"), "CLOSE");
    assert.equal(checkedAbbreviation("CLOA"), "CLOAD");
    assert.equal(checkedAbbreviation("CS"), "CSAVE");
    assert.equal(checkedAbbreviation("Q"), undefined);
    assert.deepEqual(codes("10 ROT=1:PRINT ROT"), []);
  });

  it("shows where", () => {
    const [issue] = check("10 PRINT 1\n20 GOTO 999");
    assert.deepEqual([issue.code, issue.range], ["G850040", { line: 1, start: 8, end: 11 }]);
    // The ROM reads SCORE as a name (no OR inside it): nothing to say.
    assert.deepEqual(check("10 SCORE=1:LET STOTAL=2"), []);
  });
});

describe("BASIC editing", () => {
  it("knows what can be typed", () => {
    assert.equal(basicContext("10 PRI")?.kind, "statement");
    assert.equal(basicContext("10 A=SI")?.kind, "value");
    assert.equal(basicContext("10 GOTO ")?.kind, "target");
    assert.equal(basicContext("10 GOSUB *S")?.kind, "target");
    assert.equal(basicContext("10 IF A THEN PR")?.kind, "statement");
    assert.equal(basicContext("10 PRINT \"AB"), undefined);
    assert.equal(basicContext("10 ' PRI"), undefined);
    assert.equal(basicContext("10 REM PRI"), undefined);
    assert.ok(keywordsFor("statement").includes("PRINT") && !keywordsFor("statement").includes("SIN"));
    assert.ok(keywordsFor("value").includes("SIN"));
  });

  it("finds the lines, labels and variables of a program", () => {
    const names = basicNames("10 *MAIN:A=1:B$=\"X\"\n20 DIM C(3):PRINT A;C(1)\n30 GOTO *MAIN");
    assert.deepEqual([...names.lines.keys()], [10, 20, 30]);
    assert.deepEqual([...names.labels], [["MAIN", 0]]);
    assert.deepEqual([...names.variables].sort(), ["A", "B$", "C("]);
  });

  it("finds the word under the cursor", () => {
    assert.deepEqual(basicWordAt("10 PRINT#1,A", 5), { word: "PRINT#", start: 3, end: 9, ahead: "10 " });
    assert.equal(keywordOf(basicWordAt("10 PRINT#1,A", 5)!.word), "PRINT");
    assert.equal(basicWordAt("10 GOTO *MAIN", 10)?.word, "*MAIN");
    assert.equal(basicWordAt("10 PRINT \"GOTO\"", 11), undefined);
  });

  it("has snippets that pass the check", () => {
    const file = path.resolve(__dirname, "..", "..", "snippets", "basic.json");
    const snippets = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, { prefix: string; body: string[] }>;
    for (const { prefix, body } of Object.values(snippets)) {
      // ${1:text} is its text (placeholders inside placeholders too), \$ a dollar, $0 nothing.
      let text = body.join("\n");
      while (/\$\{\d+:([^{}]*)\}/.test(text)) text = text.replace(/\$\{\d+:([^{}]*)\}/g, "$1");
      text = text.replace(/\\\$/g, "$").replace(/\$0/g, "").trim();
      assert.deepEqual(check(text), [], `${prefix}: ${text}`);
    }
  });
});

// Without a ROM: numbers as BASIC keeps them, and the error a stopped program has left on the screen.
describe("basic numbers and errors", () => {
  it("keeps a number as exponent, sign and ten BCD digits, rounded to ten", () => {
    assert.equal(Buffer.from(encodeNumber("0.0012")).toString("hex"), "9970120000000000");
    assert.equal(formatNumber(encodeNumber("-1.5")), "-1.5");
    assert.equal(formatNumber(encodeNumber("9999999999.5")), "1E+10");
    assert.throws(() => encodeNumber("1E100"));
  });

  it("finds the error, but not one a prompt follows (shown by the program)", () => {
    assert.equal(errorOnScreen("ERROR 21 IN 20\n>", false), undefined);
    assert.equal(errorOnScreen("X\nERROR 21 IN 20", false), "ERROR 21 IN 20");
    assert.equal(errorOnScreen("BREAK IN 30", true), undefined);
    assert.equal(errorOnScreen("BREAK IN 30", false), "BREAK IN 30");
  });
});
