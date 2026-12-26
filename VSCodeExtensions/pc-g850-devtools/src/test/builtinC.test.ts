// The built-in C (the C menu's G): choosing the compiler, the files as TEXT and the RAM disk take them, and, on a
// real ROM, a program of three files (#include "…" nested, half-width kana in a Shift_JIS file) put in, compiled,
// run and tested (skipped without the server, core and ROM; see src/test/places.ts). The programs are written here.
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, before, describe, it } from "node:test";
import {
  buildBuiltinProgram, chooseCCompiler, decodeSource, flatImage, guessCCompiler, nameText, programFiles, putFile, ramDiskName, ramLayout,
  readCScreen, readFromDisk, readSourceFile, textImage
} from "../c/builtin";
import { BuiltinCSession } from "../emu/builtinC";
import { EmulatorClient } from "../emu/client";
import { loadText } from "../emu/textArea";
import { startMachine } from "../emu/prepare";
import { builtinCTarget, parseTestFile, runTests } from "../emu/testfile";
import { templates } from "../project/templates";
import { installVscode } from "./fakeVscode";
import { core, repo, rom, server, skipReason } from "./places";

installVscode({});

/** Half-width kana as Shift_JIS (A1h-DFh), the rest as ASCII. */
const sjis = (text: string): Buffer => Buffer.from([...text].map(c => {
  const u = c.charCodeAt(0);
  return u >= 0xff61 && u <= 0xff9f ? u - 0xff61 + 0xa1 : u;
}));

const MAIN = [
  "#include \"g8lib.h\"",
  "",
  "main()",
  "{",
  "\tint n;",
  "\tclrscr();",
  "\tn = twice(21);",
  "\tprintf(\"ｶﾅ OK %d\\n\", n);",
  "\tshow();",
  "}",
  ""
].join("\n");
const LIB = "/* ﾗｲﾌﾞﾗﾘ */\r\n#include \"g8sub.h\"\r\nint twice(int x)\r\n{\r\n    return x * 2;\r\n}\r\n";
const SUB = "show()\n{\n    printf(\"ﾃｽﾄ END\\n\");\n}\n";
const SUB_BAD = "show()\n{\n    printf(\"A\") printf(\"B\");\n}\n";

/** A folder with the program: main.c (UTF-8), g8lib.h (Shift_JIS, CRLF), g8sub.h (UTF-8). */
function writeProgram(sub = SUB): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "g850-cbuiltin-"));
  fs.writeFileSync(path.join(dir, "main.c"), MAIN);
  fs.writeFileSync(path.join(dir, "g8lib.h"), sjis(LIB));
  fs.writeFileSync(path.join(dir, "g8sub.h"), sub);
  return dir;
}

describe("choosing the compiler of a .c", () => {
  it("judges from the source (docs/tools/32_BUILTIN_C.md)", () => {
    assert.equal(guessCCompiler("10 main()\n20 {\n30 }\n").compiler, "builtin");
    assert.equal(guessCCompiler("#include <stdio.h>\nmain(){ gotoxy(1,1); }\n").compiler, "z88dk");
    assert.equal(guessCCompiler("#pragma output REGISTER_SP = 0\nmain(){}\n").compiler, "z88dk");
    assert.equal(guessCCompiler("int f(int a) __z88dk_fastcall;\n#include \"a.h\"\n").compiler, "z88dk");
    assert.equal(guessCCompiler("#include \"lib.h\"\nmain(){}\n").compiler, "builtin");
    assert.equal(guessCCompiler("main(){ clrscr(); getch(); }\n").compiler, "builtin");
    assert.equal(guessCCompiler("/* #include <stdio.h> */\nmain(){ getch(); }\n").compiler, "builtin");
    assert.equal(guessCCompiler("int main(void) { return 0; }\n").compiler, "z88dk");
    assert.equal(chooseCCompiler("main(){ getch(); }", "z88dk").compiler, "z88dk");
    assert.equal(chooseCCompiler("#include <stdio.h>", "builtin").compiler, "builtin");
    assert.equal(chooseCCompiler("main(){ getch(); }", "auto").compiler, "builtin");
  });
  it("takes the samples for z88dk to z88dk", () => {
    for (const f of ["hello.c", "sum.c"]) assert.equal(guessCCompiler(fs.readFileSync(path.join(repo, "Samples", "C", f), "utf8")).compiler, "z88dk", f);
  });
  // A game for the built-in C beside this repository, read where it is (it is someone else's: not copied).
  const mole = path.join(path.dirname(repo), "pc-g850_games", "c", "mole-main", "mole.c");
  it("takes a game written for the built-in C to the built-in C", { skip: fs.existsSync(mole) ? false : "mole.c not beside the repository" }, () => {
    assert.equal(guessCCompiler(decodeSource(fs.readFileSync(mole)).text).compiler, "builtin");
  });
});

describe("files for the built-in C", () => {
  it("reads Shift_JIS and UTF-8", () => {
    assert.deepEqual(decodeSource(sjis("ｱｲｳ\"ﾃｽﾄ\"")), { text: "ｱｲｳ\"ﾃｽﾄ\"", encoding: "shift_jis" });
    assert.deepEqual(decodeSource(Buffer.from("printf(\"ｶﾅ\");", "utf8")), { text: "printf(\"ｶﾅ\");", encoding: "utf8" });
  });
  it("names files as the RAM disk does", () => {
    assert.equal(Buffer.from(ramDiskName("extlib.h")!).toString("latin1"), "extlib  h  ");
    assert.equal(Buffer.from(ramDiskName("STAGE")!).toString("latin1"), "STAGE      ");
    assert.equal(nameText(ramDiskName("ｹﾞｰﾑ.h")!), "ｹﾞｰﾑ.h");
    assert.equal(ramDiskName("toolongname.h"), undefined);
    assert.equal(ramDiskName("a.long"), undefined);
    assert.equal(ramDiskName("sub/a.h"), undefined);
    assert.equal(ramDiskName("a b.h"), undefined);
  });
  it("replaces a file on the RAM disk with a shorter or longer one and keeps what follows", async () => {
    // RAM with the RAM disk at 1000h (files from 1020h), TEXT and BASIC empty after it.
    const ram = new Uint8Array(0x10000);
    const w16 = (a: number, v: number): void => { ram[a] = v & 0xff; ram[a + 1] = v >> 8; };
    w16(0x7ffe, 0x1000); w16(0x1012, 0x20);
    const p = 0x1020;
    w16(0x77b9, p); ram[p] = 0xff; w16(0x7973, p); ram[p + 1] = 0xff; w16(0x7975, p + 1);
    ram[p + 2] = 0xff; w16(0x79e1, p + 2); ram[p + 3] = 0xff; w16(0x79e3, p + 3); w16(0x79fc, 0x7000);
    const read = async (a: number, n: number): Promise<Uint8Array> => ram.slice(a, a + n);
    const write = async (a: number, d: Uint8Array): Promise<void> => { ram.set(d, a); };
    const lines = (n: number, c: string): Uint8Array => Buffer.from(`\x00\x0a\x0b${c.repeat(10)}\r`.repeat(n), "latin1");
    const files = async (): Promise<string[]> => (await programFiles(read)).map(f => `${nameText(f.name)} ${f.length}`);
    const a = ramDiskName("a.h")!, b = ramDiskName("b.h")!;
    await putFile(read, write, a, lines(5, "A"));
    await putFile(read, write, b, lines(1, "B"));
    const before = await ramLayout(read);
    await putFile(read, write, a, lines(1, "A"));
    assert.deepEqual(await files(), ["a.h 48", "b.h 48"]);
    const shorter = await ramLayout(read);
    assert.deepEqual([shorter.textTop, shorter.basicEnd, ram[shorter.textTop], ram[shorter.basicEnd]], [before.textTop - 56, before.basicEnd - 56, 0xff, 0xff]);
    // b.h's lines after its 34-byte header are still there.
    const bAt = (await programFiles(read))[1].address + 34;
    assert.equal(Buffer.from(ram.slice(bAt, bAt + 4)).toString("latin1"), "\x00\x0a\x0bB");
    await putFile(read, write, a, lines(3, "A"));
    assert.deepEqual(await files(), ["a.h 76", "b.h 48"]);
    assert.equal((await ramLayout(read)).textTop, before.textTop - 28);
  });
  it("puts what shrinks first, so a TEXT that shrinks makes the room for a file that grows", async () => {
    // TEXT holds 200 bytes and 50 are free: the new TEXT is 1 line, the new file 5 lines (84 bytes with its header).
    const ram = new Uint8Array(0x10000);
    const w16 = (a: number, v: number): void => { ram[a] = v & 0xff; ram[a + 1] = v >> 8; };
    const p = 0x1020, end = p + 1 + 200;
    w16(0x7ffe, 0x1000); w16(0x1012, 0x20); w16(0x77b9, p); ram[p] = 0xff; w16(0x7973, p);
    ram.fill(0x41, p + 1, end); ram[end] = 0xff; w16(0x7975, end);
    ram[end + 1] = 0xff; w16(0x79e1, end + 1); ram[end + 2] = 0xff; w16(0x79e3, end + 2); w16(0x79fc, end + 2 + 51);
    const client = {
      mode: async () => ({ busy: false, run: true, pro: false }), saveState: async () => "",
      read: async (a: number, n: number) => ram.slice(a, a + n), write: async (a: number, d: Uint8Array) => { ram.set(d, a); },
    } as unknown as EmulatorClient;
    const main = readSourceFile("m.c", "main(){}\n", "utf8").source;
    const file = readSourceFile("a.h", "int a;\n".repeat(5), "utf8", "a.h").source;
    await loadText(client, main, [file]);
    assert.deepEqual((await programFiles(async (a, n) => ram.slice(a, a + n))).map(f => `${nameText(f.name)} ${f.length}`), ["a.h 84"]);
  });
  it("numbers lines as SIO does, empty lines left out, and keeps line numbers written", () => {
    const { source, issues } = readSourceFile("x.c", "main()\n\n{\n\tputs(\"ﾃｽﾄ\");\n}\n", "utf8");
    assert.deepEqual(issues, []);
    assert.equal(Buffer.from(textImage(source, 10).bytes).toString("hex"),
      "000a076d61696e28290d" + "0014027b0d" + "001e0e09707574732822c3bdc422293b0d" + "0028027d0d");
    assert.deepEqual([...textImage(source, 10).map].map(([n, p]) => [n, p.index]), [[10, 0], [20, 2], [30, 3], [40, 4]]);
    const numbered = readSourceFile("y.c", "100 main()\n110 {\n0120 }\n", "utf8").source;
    assert.equal(numbered.numbered, true);
    assert.deepEqual([...textImage(numbered, 10).map.keys()], [100, 110, 120]);
    assert.equal(Buffer.from(numbered.lines[0].bytes).toString("latin1"), " main()");
  });
  it("tells characters the machine lacks and lines too long", () => {
    const { issues } = readSourceFile("x.c", "main(){ puts(\"日本\"); }\nmain(){ puts(\"�\"); }\n" + "x".repeat(255) + "\n", "utf8");
    assert.deepEqual(issues.map(i => [i.line, i.column, i.severity]), [[1, 15, "error"], [1, 16, "error"], [2, 15, "error"], [3, 1, "error"]]);
  });
  it("finds the files #included, nested, and flattens them", () => {
    const dir = writeProgram();
    try {
      const { program, issues } = buildBuiltinProgram(path.join(dir, "main.c"), readFromDisk);
      assert.deepEqual(issues, []);
      assert.deepEqual(program!.includes.map(f => [f.name, f.encoding, f.lines.length]), [["g8lib.h", "shift_jis", 6], ["g8sub.h", "utf8", 4]]);
      const flat = flatImage(program!, 10);
      assert.equal(flat.lines, 6 - 1 + 4 + 9 - 1);
      assert.deepEqual(flat.map.get(30), { file: path.join(dir, "g8sub.h"), index: 1 });
      // A name that is not there is left for the machine; one it cannot have is a mistake.
      fs.writeFileSync(path.join(dir, "other.c"), "#include \"none.h\"\n#include \"sub/x.h\"\nmain(){}\n");
      const other = buildBuiltinProgram(path.join(dir, "other.c"), readFromDisk);
      assert.equal(other.program, undefined);
      assert.deepEqual(other.issues.map(i => [i.line, i.severity]), [[1, "warning"], [2, "error"]]);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
  it("makes a template that goes into the machine as it is, under a name the RAM disk can have", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "g850-cbuiltin-"));
    try {
      for (const name of ["sq", "squares-table", "ﾃｽﾄ a b"]) {
        const files = templates().find(t => t.id === "cbuiltin")!.files(name);
        for (const f of files) fs.writeFileSync(path.join(dir, f.name), f.content);
        assert.deepEqual(files.map(f => f.name), [`${name}.c`, { sq: "sq.h", "squares-table": "squares-.h", "ﾃｽﾄ a b": "ﾃｽﾄab.h" }[name]]);
        const main = path.join(dir, `${name}.c`);
        const { program, issues } = buildBuiltinProgram(main, readFromDisk);
        assert.deepEqual(issues, []);
        assert.equal(program!.includes.length, 1);
        assert.equal(guessCCompiler(fs.readFileSync(main, "utf8")).compiler, "builtin");
      }
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
  it("reads the screens of the C menu and of a run", () => {
    assert.deepEqual(readCScreen("       *** C ***\n\n Compile Trace Go Stdout\n"), { state: "menu" });
    assert.deepEqual(readCScreen("       *** C ***\n\n Compile Trace Go Stdout\n\n(10) can't find include\nfile"), { state: "compileError", line: 10, message: "can't find include file" });
    assert.deepEqual(readCScreen("       *** C ***\n\n Compile Trace Go Stdout\n\n(10) newline in string c\nonstant"), { state: "compileError", line: 10, message: "newline in string constant" });
    assert.deepEqual(readCScreen("ｶﾅ OK 42\nﾃｽﾄ END\n*EXIT (90)"), { state: "ended", line: 90, message: "*EXIT (90)" });
    assert.equal(readCScreen("*DIVISION BY 0 (60)").state, "runtimeError");
    assert.deepEqual(readCScreen("SCORE 10\n"), { state: "running" });
  });
  it("adds its configuration to c_cpp_properties.json and keeps the others", () => {
    const { cppProperties, CONFIGURATION_NAME } = require("../project/cIntelliSense") as typeof import("../project/cIntelliSense.js");
    const fresh = JSON.parse(cppProperties().text);
    assert.equal(fresh.configurations[0].name, CONFIGURATION_NAME);
    assert.equal(fresh.configurations[0].cStandard, "c89");
    const mine = "{\n  // mine\n  \"configurations\": [{ \"name\": \"Win32\", \"cStandard\": \"c17\" }],\n  \"version\": 4\n}\n";
    const added = cppProperties(mine);
    assert.equal(added.added, true);
    assert.equal(added.others, 1);
    assert.deepEqual(JSON.parse(added.text).configurations.map((c: { name: string }) => c.name), ["Win32", CONFIGURATION_NAME]);
    const again = cppProperties(added.text);
    assert.equal(again.added, false);
    assert.equal(again.text, added.text);
    assert.throws(() => cppProperties("{ not json"));
  });
});

describe("the built-in C on the ROM", { skip: skipReason }, () => {
  let dir = "";
  before(() => { dir = writeProgram(); });
  after(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("puts the files on the RAM disk and the main file into TEXT, compiles with G and runs", async () => {
    const client = await startMachine({ server, core, rom });
    try {
      const { program } = buildBuiltinProgram(path.join(dir, "main.c"), readFromDisk);
      await BuiltinCSession.load(client, program!);
      // Again: the files of the same names are replaced, not added.
      const session = await BuiltinCSession.load(client, program!);
      const files = await programFiles((a, n) => client.read(a, n));
      assert.deepEqual(files.map(f => [nameText(f.name), f.kind, f.length]), [["g8lib.h", 0xfb, 34 + 89], ["g8sub.h", 0xfb, 34 + 48]]);
      assert.equal(await session.compileAndRun(), undefined);
      await client.run(8000000);
      const now = await session.look();
      assert.equal(now.screen.state, "ended", now.text);
      assert.match(now.text, /ｶﾅ OK 42\nﾃｽﾄ END\n\*EXIT \(90\)/);
      assert.deepEqual(now.where, { file: path.join(dir, "main.c"), line: 10 });
    } finally { client.dispose(); }
  });

  it("finds the line of a mistake in a file #included, and in the main file", async () => {
    const bad = writeProgram(SUB_BAD);
    const client = await startMachine({ server, core, rom });
    try {
      const base = await client.saveState();
      const { program } = buildBuiltinProgram(path.join(bad, "main.c"), readFromDisk);
      const mistake = await (await BuiltinCSession.load(client, program!)).compileAndRun();
      assert.deepEqual(mistake && { where: mistake.where, message: mistake.message, line: mistake.line }, { where: { file: path.join(bad, "g8sub.h"), line: 3 }, message: "syntax error", line: 10 });
      await client.loadState(base);
      fs.writeFileSync(path.join(bad, "main.c"), MAIN.replace("n = twice(21);", "n = twice(21) + ;"));
      fs.writeFileSync(path.join(bad, "g8sub.h"), SUB);
      const second = await (await BuiltinCSession.load(client, buildBuiltinProgram(path.join(bad, "main.c"), readFromDisk).program!)).compileAndRun();
      assert.equal(second?.where.file, path.join(bad, "main.c"));
      assert.equal(second?.where.line, 7);
    } finally { client.dispose(); fs.rmSync(bad, { recursive: true, force: true }); }
  });

  it("stops when the memory is not enough", async () => {
    const big = fs.mkdtempSync(path.join(os.tmpdir(), "g850-cbuiltin-"));
    const client = await startMachine({ server, core, rom });
    try {
      fs.writeFileSync(path.join(big, "big.c"), "main()\n{\n" + "    puts(\"0123456789012345678901234567890123456789\");\n".repeat(1200) + "}\n");
      const { program } = buildBuiltinProgram(path.join(big, "big.c"), readFromDisk);
      await assert.rejects(BuiltinCSession.load(client, program!), /空きが足りません|Not enough free memory/);
    } finally { client.dispose(); fs.rmSync(big, { recursive: true, force: true }); }
  });

  it("runs the tests of a *.g850test.json", async () => {
    const spec = parseTestFile(JSON.stringify({
      program: "main.c",
      tests: [
        { name: "prints", expect: { state: "ended", screen: ["ｶﾅ OK 42", "ﾃｽﾄ END"] } },
        { name: "wrong", expect: { screen: "NOT THERE" } }
      ]
    }), { builtinC: () => true });
    const client = await startMachine({ server, core, rom });
    try {
      const results = await runTests(client, builtinCTarget(path.join(dir, "main.c")), spec, { folder: dir });
      assert.deepEqual(results.map(r => [r.name, r.passed]), [["prints", true], ["wrong", false]]);
      assert.throws(() => parseTestFile(JSON.stringify({ program: "main.c", tests: [{ name: "x", call: "start" }] }), { builtinC: () => true }));
    } finally { client.dispose(); }
  });
});
