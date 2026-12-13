// The built-in assembler (2ndF BASIC, A): telling its syntax from the source, its sources as lines of TEXT, its screens,
// the editor's help on numbered lines, and, on a real ROM, each sample of Samples/Assembler/BuiltinAsm assembled by the
// machine into the same bytes as g850asm's (--syntax builtin), its mistakes at the lines of the file, and the tests
// and g850 run with the machine's assembler (skipped without the server, core and ROM; see src/test/places.ts).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { after, before, describe, it } from "node:test";
import { assemble, AsmHost } from "../asm/assembler";
import { chooseSyntax, detectSyntax } from "../asm/builtinSyntax";
import { completionContext } from "../asm/completion";
import { definitions, maskLineNumber } from "../asm/definition";
import { asmWordAt } from "../asm/hover";
import { assembleOnMachine, assembleProgram, asmSourceFile, firstDifference, readAsmScreen } from "../emu/builtinAsm";
import { EmulatorClient } from "../emu/client";
import { startMachine } from "../emu/prepare";
import { Program } from "../emu/program";
import { parseTestFile, runTests } from "../emu/testfile";
import { installVscode } from "./fakeVscode";
import { core, extensionRoot, repo, rom, server, skipReason } from "./places";

installVscode({});

const samples = path.join(repo, "Samples", "Assembler", "BuiltinAsm");
const host: AsmHost = {
  readText: f => { try { return fs.readFileSync(f, "utf8"); } catch { return undefined; } },
  readBinary: f => { try { return fs.readFileSync(f); } catch { return undefined; } }
};
/** A message of the machine without the place added to it ("（本体のアセンブラ、行番号 20）"). */
const bare = (message: string): string => message.replace(/（本体のアセンブラ.*$| \(the built-in assembler.*$/, "");
const build = (file: string, text: string): Program => Program.build(file, text, { host, syntax: "builtin" });

describe("the built-in assembler's sources", () => {
  it("are told from the source (docs/tools/33_BUILTIN_ASM.md)", () => {
    assert.equal(detectSyntax("10 ORG 0100H\n20START: NOP\n\n30 END\n").syntax, "builtin");
    assert.equal(detectSyntax("; syntax: builtin\n ORG 0100H\nSTART: NOP\n").syntax, "builtin");
    assert.equal(detectSyntax("10;SYNTAX = G850ASM\n20 NOP\n").syntax, "g850asm");
    assert.equal(detectSyntax("        ORG 0100H\nSTART:  NOP\n").syntax, "g850asm");
    assert.equal(detectSyntax("").syntax, "g850asm");
    // A name defined further on is 0 on the first pass: dividing by it is the machine's error, not a shifted label.
    const shifted = assemble("10 ORG 100H\n20 LD A,10/X\n30 JP LBL\n40LBL: NOP\n50X EQU 2\n", { syntax: "builtin" });
    assert.ok(shifted.issues.some(i => i.severity === "error" && /0 で割/.test(i.message)), JSON.stringify(shifted.issues));
    assert.equal(chooseSyntax("10 NOP\n", "g850asm").syntax, "g850asm");
    assert.equal(chooseSyntax(" NOP\n", "builtin").syntax, "builtin");
    // assemble() takes g850asm's syntax unless told; "auto" judges.
    assert.equal(assemble("10 NOP\n", { syntax: "auto" }).syntax, "builtin");
    assert.notEqual(assemble("10 NOP\n").syntax, "builtin");
  });

  it("go into TEXT with their own line numbers, or numbered there", () => {
    const numbered = asmSourceFile("a.asm", "10 ORG 0100H\n20START:\tLD B,10\n\n30 END\n");
    assert.equal(numbered.source.numbered, true);
    assert.deepEqual(numbered.source.lines.map(l => [l.index, l.number, Buffer.from(l.bytes).toString("latin1")]), [[0, 10, " ORG 0100H"], [1, 20, "START:\tLD B,10"], [3, 30, " END"]]);
    const plain = asmSourceFile("b.asm", "\uFEFF; syntax: builtin\nSTART: NOP\n\n  RET\n");
    assert.equal(plain.source.numbered, false);
    assert.deepEqual(plain.source.lines.map(l => [l.index, l.number, Buffer.from(l.bytes).toString("latin1")]), [[0, undefined, "; syntax: builtin"], [1, undefined, "START: NOP"], [3, undefined, "  RET"]]);
    assert.deepEqual(plain.issues, []);
    const bad = asmSourceFile("c.asm", "10 DB 'あ'\n20 DB 'ｱ'\n10 NOP\n");
    assert.deepEqual(bad.issues.map(i => [i.line, i.column, i.severity]).sort(), [[1, 8, "error"], [3, 1, "error"]]);
  });

  it("reads the screens of the assembler", () => {
    assert.equal(readAsmScreen(" Assembler  Casl  Pic\n").state, "select");
    assert.equal(readAsmScreen(" ***** ASSEMBLER *****\n user area=0100H-04FFH\n work area=29032bytes\n\n< Asm  Display  Print >\n").state, "menu");
    assert.equal(readAsmScreen(" ***** ASSEMBLER *****\n\n").state, "assembling");
    assert.deepEqual(readAsmScreen(" ***** ASSEMBLER *****\n\n*FORMAT ERROR        (3)\n0102 ****             30\n        ADD B\n"), { state: "error", message: "FORMAT ERROR (3)", address: 0x102, line: 30 });
    assert.deepEqual(readAsmScreen(" ***** ASSEMBLER *****\n\n*QUESTIONABLE OPERAND(4)\n0102 ****             40\n").message, "QUESTIONABLE OPERAND (4)");
    assert.deepEqual(readAsmScreen(" ***** ASSEMBLER *****\n\n*USER AREA OVER\n0100 ****             20\n        DS 10\n"), { state: "error", message: "USER AREA OVER", address: 0x100, line: 20 });
    assert.deepEqual(readAsmScreen("object:0100H-010AH\nsize  :000BH(   11)bytes\nlabel :   3\nerror :   0   complete !\n"),
      { state: "result", errors: 0, complete: true, object: { start: 0x100, end: 0x10a }, labels: 3 });
    assert.equal(readAsmScreen("object:0100H-0102H\nsize  :0003H(    3)bytes\nlabel :   0\nerror :   3\n").complete, false);
    assert.equal(readAsmScreen("RUN MODE\n>\n").state, "other");
  });

  it("have their labels found, hovered and completed after the line number", () => {
    assert.equal(maskLineNumber("20START: LD B,10"), "  START: LD B,10");
    const file = path.join(samples, "syntax.asm");
    const found = definitions(file, { host });
    assert.deepEqual(found.get("LOOP")?.map(d => [d.line, d.start, d.end]), [[9, 3, 7]]);
    assert.equal(found.get("COUNT")?.[0].value, "3");
    assert.equal(asmWordAt(maskLineNumber("100LOOP: ADD A,(HL)"), 10)?.kind, "instruction");
    assert.equal(asmWordAt(maskLineNumber("80 LD B,SIZE"), 4)?.name, "LD");
    assert.equal(completionContext(maskLineNumber("70START: L"))?.kind, "op");
    assert.equal(completionContext(maskLineNumber("80 LD B,S"))?.kind, "operand");
  });
});

describe("the built-in assembler on the ROM", { skip: skipReason }, () => {
  let client: EmulatorClient, base = "";
  before(async () => {
    client = await startMachine({ rom, core, server });
    base = await client.saveState();
  });
  after(() => client?.dispose());

  it("assembles each sample into the bytes g850asm makes (--syntax builtin)", async () => {
    const files = fs.readdirSync(samples).filter(f => /\.asm$/i.test(f));
    assert.ok(files.length >= 4, String(files.length));
    for (const f of files) {
      await client.loadState(base);
      const file = path.join(samples, f), text = fs.readFileSync(file, "utf8");
      const program = build(file, text);
      assert.deepEqual(program.errors, [], f);
      const logs: string[] = [];
      const done = await assembleProgram(client, program, text, t => logs.push(t));
      assert.deepEqual(done.mistakes, [], f);
      assert.equal(done.result?.complete, true, f);
      assert.deepEqual(done.result?.object, { start: program.origin, end: program.end - 1 }, f);
      assert.equal(await firstDifference(client, program), undefined, `${f}: ${logs.join(" / ")}`);
      assert.ok((await client.mode()).run, `${f}: back to RUN mode`);
    }
  });

  it("tells the machine's mistakes at the lines of the file, numbered or not", async () => {
    await client.loadState(base);
    const numbered = "10 ORG 0100H\n20 LD A,FOO\n30 ADD B\n40 NOP\n";
    let issues: ReadonlyArray<{ line: number; message: string }> = [];
    await assert.rejects(assembleProgram(client, build("n.asm", numbered), numbered, undefined, found => { issues = found; }), /2/);
    assert.deepEqual(issues.map(i => [i.line, bare(i.message)]), [[2, "UNDEFINED SYMBOL"], [3, "FORMAT ERROR (3)"]]);

    // Without line numbers: the blank lines are left out of TEXT, the mistakes are still at their lines.
    await client.loadState(base);
    const plain = "; syntax: builtin\n\n ORG 0100H\n\nSTART: LD A,0FFFFFH\n NOP\n\n END START\n";
    await assert.rejects(assembleProgram(client, build("p.asm", plain), plain, undefined, found => { issues = found; }));
    assert.deepEqual(issues.map(i => [i.line, bare(i.message)]), [[5, "QUESTIONABLE OPERAND (6)"], [8, "FORMAT ERROR (3)"]]);
  });

  it("stops at USER AREA OVER and goes back to BASIC", async () => {
    await client.loadState(base);
    const { source } = asmSourceFile("o.asm", "10 ORG 0100H\n20 DS 10\n30 NOP\n");
    await client.reserve(4);
    const done = await assembleOnMachine(client, source);
    assert.equal(done.result, undefined);
    assert.deepEqual(done.mistakes.map(m => [m.where.line, m.message, m.fatal]), [[2, "USER AREA OVER", true]]);
    assert.ok((await client.mode()).run);
  });

  it("runs the tests of a sample after the machine has assembled it", async () => {
    await client.loadState(base);
    const testFile = path.join(samples, "sum.g850test.json");
    const spec = parseTestFile(fs.readFileSync(testFile, "utf8"));
    assert.equal(spec.assembler, "builtin");
    const file = path.join(samples, spec.program);
    const logs: string[] = [];
    const results = await runTests(client, build(file, fs.readFileSync(file, "utf8")), spec, { folder: samples, log: t => logs.push(t) });
    assert.deepEqual(results.filter(r => !r.passed), []);
    assert.ok(logs.some(l => /TEXT/.test(l)) && logs.some(l => /complete/.test(l)), logs.join("\n"));
  });

  it("is used by g850 run --assembler builtin", () => {
    const r = spawnSync(process.execPath, [path.join(extensionRoot, "out", "cli", "main.js"), "run", path.join(samples, "hello.asm"), "--assembler", "builtin", "--seconds", "1"],
      { encoding: "utf8", env: { ...process.env, G850_LANG: "en", G850_CORE: core, G850_ROM: rom }, timeout: 300000 });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stderr, /The built-in assembler: 0100-0125/);
    assert.match(r.stdout, /HELLO, BUILT-IN!/);
    const bad = path.join(extensionRoot, "out", "test", "builtin-bad.asm");
    fs.writeFileSync(bad, "10 ORG 0100H\n20 LD A,FOO\n30 RET\n");
    try {
      const b = spawnSync(process.execPath, [path.join(extensionRoot, "out", "cli", "main.js"), "run", bad, "--assembler", "builtin", "--json"],
        { encoding: "utf8", env: { ...process.env, G850_LANG: "en", G850_CORE: core, G850_ROM: rom }, timeout: 300000 });
      assert.equal(b.status, 1, b.stdout + b.stderr);
      const out = JSON.parse(b.stdout) as { state: string; issues: Array<{ line: number; message: string }> };
      assert.equal(out.state, "mistakes");
      assert.deepEqual(out.issues.map(i => i.line), [2]);
      assert.match(out.issues[0].message, /^UNDEFINED SYMBOL/);
    } finally { fs.rmSync(bad, { force: true }); }
  });
});
