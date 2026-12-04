// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/linter.test.ts (2026-12-02) and made over for the PC-G850.
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";
import { pcG850Dialect } from "../dialects/pcG850";
import { lint } from "../linter/parser";

const options = { requireLineNumbers: true, checkMissingTargets: true };
const issues = (source: string): string[] => lint(source, pcG850Dialect, options).map(i => `${i.code} ${i.severity}`);

describe("PC-G850 linter", () => {
  it("accepts representative programs", () => {
    const source = [
      "10 CLEAR",
      "20 FOR I=1 TO 10",
      "30 PRINT I",
      "40 NEXT I",
      "50 GOSUB *SUB:END",
      "100 *SUB:A=A+1:RETURN"
    ].join("\n");
    assert.deepEqual(issues(source), []);
  });

  it("reports lexical, structural and reference errors", () => {
    const source = [
      "10 FOR I=1",
      "20 PRONT \"oops",
      "30 GOTO 999",
      "40 WEND"
    ].join("\n");
    assert.deepEqual(issues(source).sort(), ["G850010 warning", "G850021 error", "G850022 error", "G850030 error", "G850031 warning", "G850040 warning"]);
  });

  it("ignores colons and keywords inside strings and comments", () => {
    assert.deepEqual(issues("10 PRINT \"GOTO 999:REM\":' GOTO 888"), []);
    assert.deepEqual(issues("10 REM 5\" DISK\n20 ' SAY \"\n30PRINT \"A\""), [], "quotes in comments, and a line number with no space after it");
  });

  it("does not take ordinary numeric arguments or DATA for a line to go to", () => {
    assert.deepEqual(issues("10 LOCATE 12,3:BEEP 2,50,100\n20 DATA text,(,1,2\n30 END"), []);
  });

  // Each of these runs on the machine (PC-G850V, the emulator): it ends without an error.
  it("takes what the machine takes", () => {
    for (const source of [
      "10FORI=1TO3:PRINTI:NEXTI", "10 ON 2 GOTO 20,30\n20 END\n30 PRINT \"OK\"", "10 DIM A(5),B(5)\n20 A(B(1)+1)=3\n30 PRINT A(1)",
      "10 A=1:GOTO30\n30 DIMA(3):BEEP1,10,10:PRINT \"OK\"", "10 REM \"((\"\n20 REM\"UNCLOSED\n30 PRINT \"OK\"", "10 IF A=0 THEN FOR I=1 TO 3:PRINT I:NEXT I",
      "10 A=0\n20 WHILE A=0\n30 A=1\n40 WEND\n50 REPEAT:A=A+1:UNTIL A=3\n60 PRINT A", "10 PRINT \"OK\":DATA A(B,C",
      "10 A=2\n20 SWITCH A\n30 CASE 1:PRINT \"ONE\"\n40 CASE 2:PRINT \"TWO\"\n50 DEFAULT:PRINT \"?\"\n60 ENDSWITCH", "10 GOSUB *SUB:END\n20 *SUB:PRINT \"S\":RETURN",
      "10 A$=\"X\"\n20 IF A$=\"X\" THEN\n30 PRINT \"IN\"\n40 ELSE\n50 PRINT \"OUT\"\n60 ENDIF", "10 PRINT \"A\":' GOTO 999", "10 LOCATE 2,1:PRINT \"B\";:BEEP 1,50,100",
      "10 X=&H1F+&HA:PRINT X", "10 X$=INKEY$:IF X$=\"\" THEN 20\n20 PRINT \"OK\"", "10 LOCATE 12,3:BEEP 2,50,100\n20 RESTORE 30:READ A,B$,C:PRINT A;B$;C\n30 DATA 1,\"TO\",3",
      "10 CLS:LINE (0,0)-(143,47),S,B:PRINT \"OK\"", "10 CLS:LINE (0,24)-(143,24),S,&HF0F0:PRINT \"OK\"", "10 CLS:GPRINT \"FF00FF\":PSET (1,2):PRESET (1,2):PRINT \"OK\"", "10 CLS:CIRCLE (72,24),20:PRINT \"OK\""
    ]) assert.deepEqual(issues(source), [], source);
  });

  it("refuses what the machine does not take", () => {
    for (const [source, issue] of [["10 PRINT A×3", "G850008 error"], ["10 ?5", "G850020 error"], ["10 PRNT 1", "G850021 error"], ["10 LIST", "G850024 error"], ["10 A=1:CASE 1", "G850025 error"]])
      assert.deepEqual(issues(source), [issue], source);
    for (const [source, issue] of [["10 PRINT \"A", "G850010 warning"], ["10 PRINT 1\n15\n20 END", "G850006 warning"], ["10 GOTO 30\n20 END", "G850040 warning"]])
      assert.deepEqual(issues(source), [issue], source);
  });

  // Each tried on the PC-G850V ROM (2026-12-02): typed in PRO mode and LISTed, or run.
  it("reads cut words as typing does, and the arguments of LINE, PSET and PRESET as the machine does", () => {
    for (const source of ["10 P.\"HI\"", "10 F.I=1TO2:BE.1:N.I", "10 RA.:CL.:E.", "10 G.20\n20 W.0", "10 I.A:PRINT A"]) assert.deepEqual(issues(source), [], source);
    assert.deepEqual(issues("10 C."), ["G850024 error"], "C. is CONT, typed directly only");
    assert.ok(issues("10 L.(0,0)-(9,9)").includes("G850024 error"), "L. is LIST, not LINE");
    for (const source of ["LINE (0,0)-(9,9),B", "LINE (0,0)-(9,9),BF", "LINE (0,0)-(9,9),X,B", "LINE (0,0)-(9,9),R", "LINE (0,0)-(9,9),S,&HF0F0,BF", "LINE (0,0)-(9,9),&HF0F0", "LINE -(9,9)", "LINE (0,0)-(9,9),1", "PSET (1,2),X", "PSET (X,INT (Y/2))", "PRESET (1,2)"])
      assert.deepEqual(issues(`10 ${source}`), [], source);
    for (const source of ["LINE (0,0)-(9,9),PSET,BF", "LINE (0,0)-(9,9),PSET", "LINE (0,0)-(9,9),PRESET", "LINE (0,0)-(9,9),S,B,&HF0F0", "PSET (1,2),S", "PSET (1,2),R", "PRESET (1,2),X"])
      assert.deepEqual(issues(`10 ${source}`), ["G850022 error"], source);
  });

  // g850 bin leaves such a character out; g850 run and F5 stop at its line (src/emu/basic.ts).
  it("warns of a character the machine lacks in a string or a comment, and refuses it in code", () => {
    for (const source of ["10 PRINT \"A♥B\"", "10 REM A♥B", "10 PRINT 1:' ♥", "10 A$=\"漢\""]) assert.deepEqual(issues(source), ["G850008 warning"], source);
    assert.deepEqual(issues("10 PRINT ♥"), ["G850008 error"]);
  });

  it("finds no mistakes in the BASIC of the examples and the samples", () => {
    const extensionRoot = path.resolve(__dirname, "..", "..");
    const found: string[] = [];
    const walk = (folder: string): void => {
      if (!fs.existsSync(folder)) return;
      for (const e of fs.readdirSync(folder, { withFileTypes: true })) {
        const file = path.join(folder, e.name);
        if (e.isDirectory()) walk(file);
        else if (/\.bas$/i.test(e.name)) found.push(file);
      }
    };
    walk(path.join(extensionRoot, "examples"));
    walk(path.resolve(extensionRoot, "..", "..", "Samples"));
    assert.ok(found.length >= 1);
    for (const file of found) assert.deepEqual(issues(fs.readFileSync(file, "utf8")), [], file);
  });
});
