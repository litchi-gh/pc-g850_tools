// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/cli.test.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The command line (bin/g850): run as its users run it, a process of its own. What needs
// the emulator is skipped where there is none.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import { lookup, words } from "../cli/lookup";
import { defines, parseArguments, UsageError } from "../cli/options";
import { lcdPng } from "../cli/png";
import { parseTestFile } from "../emu/testfile";
import { core, extensionRoot, repo, rom, skipReason } from "./places";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "g850cli-"));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const put = (name: string, text: string): string => { const f = path.join(root, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
const g850 = (...args: string[]): { code: number | null; out: string; err: string } => {
  const r = spawnSync(process.execPath, [path.join(extensionRoot, "out", "cli", "main.js"), ...args], { encoding: "utf8", cwd: root, env: { ...process.env, G850_LANG: "ja", G850_CORE: core, G850_ROM: rom } });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
const json = (r: { out: string }): any => JSON.parse(r.out);
/** g850asm as the repository builds it (Assembler/app), to compare with. */
const g850asm = path.join(repo, "Assembler", "app", process.platform === "win32" ? "g850asm.exe" : "g850asm");

describe("command line", () => {
  it("takes options with and without values, and refuses unknown ones", () => {
    const a = parseArguments(["a.asm", "--rom", "G815", "--seconds=3", "--json", "-o", "x.bin", "--define", "N=$10", "--", "--b"], new Set(["rom", "seconds", "json", "out", "define"]));
    assert.deepEqual(a.words, ["a.asm", "--b"]);
    assert.deepEqual([...a.options], [["rom", ["G815"]], ["seconds", ["3"]], ["json", [""]], ["out", ["x.bin"]], ["define", ["N=$10"]]]);
    assert.deepEqual(defines(a), { N: 16 });
    assert.deepEqual(defines(parseArguments(["-D", "N=&H10"], new Set(["define"]))), { N: 16 });
    assert.throws(() => parseArguments(["--nope"], new Set()), UsageError);
    assert.throws(() => parseArguments(["--rom"], new Set(["rom"])), UsageError);
    assert.throws(() => parseArguments(["--rom", "--json"], new Set(["rom", "json"])), UsageError);
    assert.deepEqual([...parseArguments(["--type", "--x"], new Set(["type"])).options], [["type", ["--x"]]]);
    assert.throws(() => defines(parseArguments(["--define", "N=x"], new Set(["define"]))), UsageError);
  });

  it("says what is wrong with the command itself with code 2", () => {
    for (const args of [[], ["nope"], ["lint"], ["lint", "missing.asm"], ["lint", "--nope", "a.asm"], ["bin"], ["asm", "a.asm", "--org", "12345"], ["dis", "x", "--page", "a"]]) assert.equal(g850(...args).code, 2, args.join(" "));
    assert.equal(g850("--help").code, 0);
    assert.match(g850("--version").out, /^\d+\.\d+\.\d+/);
  });

  it("finds mistakes in assembly and BASIC, of files and folders", () => {
    put("lint/ok.asm", "        ORG 100H\n        INCLUDE \"g850.inc\"\nstart:  LD A,5\n        RET\n");
    put("lint/bad.asm", "        ORG 100H\nstart:  LD A,IZ\n");
    put("lint/node_modules/x.asm", "nonsense");
    put("lint/bad.bas", "10 PRNT 1\n");
    const r = g850("lint", "lint", "--json");
    assert.equal(r.code, 1);
    const { files, errors, issues } = json(r);
    assert.deepEqual([files, errors], [3, 2]);
    assert.deepEqual(issues.map((i: any) => [path.basename(i.file), i.line, i.code]), [["bad.asm", 2, "ASM031"], ["bad.bas", 1, "G850021"]]);
    const one = g850("lint", "lint/ok.asm");
    assert.equal(one.code, 0);
    assert.match(one.out, /1 ファイル、エラー 0 件/);
    assert.match(g850("lint", "lint/bad.bas").out, /bad\.bas:1:4: error G850021/);
  });

  it("has a batch file that takes parentheses and gives the exit code on", { skip: process.platform !== "win32" }, () => {
    // As PowerShell starts it: quotes it finds needless are gone.
    const system = process.env.SystemRoot ?? "C:\\Windows";
    const batch = (line: string, env: NodeJS.ProcessEnv): number | null =>
      spawnSync(process.env.ComSpec ?? "cmd.exe", ["/d", "/c", `""${path.join(extensionRoot, "bin", "g850.cmd")}" ${line}"`], { cwd: root, windowsVerbatimArguments: true, env }).status;
    put("batch/ok.asm", "        ORG 100H\nstart:  RET\n");
    put("batch/bad.bas", "10 PRNT 1\n");
    const env = { ...process.env, G850_LANG: "ja", Path: undefined, PATH: `${path.dirname(process.execPath)};${path.join(system, "System32")}` };
    assert.equal(batch("lint batch/ok.asm", env), 0);
    assert.equal(batch("lint batch/bad.bas", env), 1);
    assert.equal(batch("lint missing.asm", env), 2);
    assert.equal(batch("lint (x):2", env), 2);
    assert.equal(batch("lint batch/ok.asm --define (x):2", env), 2);
  });

  it("assembles as g850asm does, and disassembles back to the same bytes", () => {
    put("asm/inc.inc", "twice:  ADD A,A\n        RET\n");
    const source = put("asm/a.asm", "; a test\n        ORG 100H\nStart:  LD A,N\n        CALL twice\n        RET\n        INCLUDE \"inc.inc\"\ndata:   DB \"HELLO\",0\n        ORG 120H\nfar:    DW data,-1\nbig     EQU 70000\n        END\n");
    const r = g850("asm", source, "-o", "asm/a.bin", "-l", "asm/a.lst", "-s", "asm/a.sym", "-D", "N=$21");
    assert.equal(r.code, 0, r.err);
    const bytes = fs.readFileSync(path.join(root, "asm", "a.bin"));
    assert.equal(bytes.subarray(0, 6).toString("hex"), "3e21cd0601c9");
    const nl = process.platform === "win32" ? "\r\n" : "\n";
    assert.ok(fs.readFileSync(path.join(root, "asm", "a.lst"), "utf8").startsWith(`Address  Machine code              Source${nl}0000                               a.asm(1): ; a test${nl}`));
    assert.equal(fs.readFileSync(path.join(root, "asm", "a.sym"), "utf8"), ["big EQU 70000", "data EQU $0108", "far EQU $0120", "N EQU $0021", "Start EQU $0100", "twice EQU $0106", ""].join(nl));
    assert.equal(g850("asm", source, "-D", "N=$21", "-f", "hex", "-o", "asm/a.hex").code, 0);
    assert.match(fs.readFileSync(path.join(root, "asm", "a.hex"), "utf8"), /^:0E010000[0-9A-F]+\r?\n:04012000[0-9A-F]+\r?\n:00000001FF\r?\n$/);
    assert.equal(g850("dis", "asm/a.bin", "--org", "100", "-o", "asm/d.asm").code, 0);
    assert.equal(g850("asm", "asm/d.asm", "-o", "asm/d.bin").code, 0);
    assert.deepEqual(fs.readFileSync(path.join(root, "asm", "d.bin")), bytes);
    // Intel HEX says where it goes.
    assert.match(g850("dis", "asm/a.hex", "-o", "asm/h.asm").out, /origin=0100h/);
    assert.equal(g850("asm", source, "-D", "N=1", "-o", source).code, 2);
    assert.equal(g850("asm", "lint/bad.asm").code, 1);
    assert.equal(g850("dis", "asm/a.bin").code, 2); // asm/a.asm is a source
    assert.equal(g850("dis", "asm/a.bin", "--force").code, 1); // raw without --org
  });

  it("writes the same files as g850asm, byte for byte", { skip: fs.existsSync(g850asm) ? false : "Assembler/app/g850asm not built" }, () => {
    const source = put("same/s.asm", "; same\n        ORG 100H\nN       EQU -5\nstart:  LD A,5\n        LD (data),A\n        CALL sub\n        RET\n\n        ORG 120H\nsub:    LD HL,1234H\n        DB \"HELLO WORLD 0123456789\",0\nbig     EQU 70000\ndata:   DS 3\n");
    for (const format of ["bin", "hex"]) {
      const theirs = spawnSync(g850asm, [source, "-f", format, "-o", path.join(root, "same", `t.${format}`), "-l", path.join(root, "same", "t.lst"), "-s", path.join(root, "same", "t.sym")], { encoding: "utf8" });
      assert.equal(theirs.status, 0, theirs.stderr);
      const ours = g850("asm", source, "-f", format, "-o", `same/o.${format}`, "-l", "same/o.lst", "-s", "same/o.sym");
      assert.equal(ours.code, 0, ours.err);
      for (const [a, b] of [[`t.${format}`, `o.${format}`], ["t.lst", "o.lst"], ["t.sym", "o.sym"]]) assert.deepEqual(fs.readFileSync(path.join(root, "same", b)), fs.readFileSync(path.join(root, "same", a)), b);
    }
  });

  it("never loses a file of the user's", () => {
    const main = put("keep/main.asm", "        ORG 100H\nstart:  RET\n        INCLUDE \"part.inc\"\n        INCBIN \"main.bin\"\n");
    put("keep/part.inc", "part:   NOP\n");
    put("keep/main.bin", "data");
    const all = (): string[] => fs.readdirSync(path.join(root, "keep")).sort().map(f => f + "=" + fs.readFileSync(path.join(root, "keep", f), "latin1"));
    const before = all();
    for (const target of ["keep/part.inc", "keep/main.asm", "keep/main.bin"]) {
      assert.equal(g850("asm", main, "-o", target).code, 2, target);
      assert.equal(g850("asm", main, "-o", "keep/x.bin", "-l", target).code, 2, target);
      assert.equal(g850("bin", main, "-o", target).code, 2, target);
      assert.equal(g850("run", main, "--png", target).code, 2, target);
    }
    assert.equal(g850("bin", main).code, 2); // main.bin is in the program
    assert.deepEqual(all(), before);
    // All of the outputs, or none.
    fs.mkdirSync(path.join(root, "keep", "dir"));
    assert.equal(g850("asm", main, "-o", "keep/new.bin", "-l", "keep/dir").code, 2);
    assert.ok(!fs.existsSync(path.join(root, "keep", "new.bin")));
    assert.ok(!fs.readdirSync(path.join(root, "keep")).some(f => f.endsWith(".tmp")));
  });

  it("makes BIN files and says what to type, and answers in JSON when it fails", () => {
    const made = json(g850("bin", put("out/app.asm", "        ORG 100H\nstart:  LD A,1\n        RET\n"), "--json"));
    assert.deepEqual([made.origin, made.end, made.reserve, made.call, made.outside], ["0100", "0102", "MON  USER0102", "CALL &H0100", false]);
    assert.equal(fs.statSync(path.join(root, "out", "app.bin")).size, 3);
    const low = g850("bin", put("out/low.asm", "        ORG 7800H\nstart:  RET\n"), "--json");
    assert.match(low.err, /機械語の領域/);
    assert.equal(json(low).outside, true);
    assert.ok(json(g850("bin", "missing.asm", "--json")).error);
    assert.ok(Array.isArray(json(g850("run", put("out/bad.asm", "        LD A,IZ\n"), "--json")).issues));
    assert.equal(g850("asm", "out/low.asm", "--out", "--force").code, 2); // an option is no value
    // BASIC as the machine's text.
    const bas = put("out/kana.bas", "10 PRINT \"ｱｲ¥\"\n\nno number\n20 END");
    const text = g850("bin", bas, "-o", "out/K.TXT");
    assert.equal(text.code, 0, text.err);
    assert.equal(fs.readFileSync(path.join(root, "out", "K.TXT")).toString("hex"), Buffer.from("10 PRINT \"").toString("hex") + "b1b25c22" + "0d0a" + Buffer.from("20 END\r\n").toString("hex"));
    assert.equal(g850("bin", bas, "-o", bas).code, 2);
  });

  it("writes the address of END as a start record only with --start-record", () => {
    put("start/p.asm", "        ORG 100H\nMSG:    DB 1,2\nGO:     RET\n        END GO\n");
    assert.equal(g850("asm", "start/p.asm", "-f", "hex").code, 0);
    assert.doesNotMatch(fs.readFileSync(path.join(root, "start", "p.ihx"), "utf8"), /^:04000005/m, "the monitor's R refuses type 05");
    assert.equal(g850("asm", "start/p.asm", "-f", "hex", "--start-record").code, 0);
    assert.match(fs.readFileSync(path.join(root, "start", "p.ihx"), "utf8"), /^:0400000500000102F4\r?\n:00000001FF/m);
    assert.equal(g850("asm", "start/p.asm", "--start-record").code, 2, "only with -f hex");
    put("start/q.asm", "        ORG 100H\n        RET\n        END\n");
    const none = g850("asm", "start/q.asm", "-f", "hex", "--start-record");
    assert.equal(none.code, 1);
    assert.match(none.err + none.out, /END/);
  });

  it("refuses test files that would check nothing", () => {
    const t = (body: string): string => `{ "program": "x.asm", "tests": [ ${body} ] }`;
    parseTestFile(t('{ "name": "a", "call": "x", "registers": { "HL": 1, "B": 2, "CY": 1, "AF\'": 0 }, "expect": { "registers": { "A": 1, "Z": 0 }, "memory": { "x": [1, 255], "y": "AB" } } }'));
    parseTestFile(t('{ "name": "a", "basic": "PRINT 1", "keys": [] }'));
    const b = (body: string): string => `{ "program": "x.bas", "tests": [ ${body} ] }`;
    parseTestFile(b('{ "name": "a", "call": 100, "variables": { "A": 1, "B$": "x", "P(1)": 2 }, "expect": { "variables": { "AB": 1.5 }, "state": "ended" } }'));
    for (const bad of ['{ "name": "a", "registers": { "A": 1 } }', '{ "name": "a", "call": "x+1" }', '{ "name": "a", "variables": { "A": "x" } }', '{ "name": "a", "variables": { "A B": 1 } }', '{ "name": "a", "expect": { "state": "done" } }', '{ "name": "a", "expect": { "registers": { "A": 1 } } }', '{ "name": "a", "return": "near" }']) assert.throws(() => parseTestFile(b(bad)), Error, bad);
    for (const bad of ['{ "name": "a", "registers": 5 }', '{ "name": "a", "expect": { "registers": { "Q": 1 } } }', '{ "name": "a", "registers": { "IL": 1 } }', '{ "name": "a", "keys": ["A"] }', '{ "name": "a", "basic": "CLS", "call": "x" }', '{ "name": "a", "basic": 5 }', '{ "name": "a", "maxCycles": 1.5 }']) assert.throws(() => parseTestFile(t(bad)), Error, bad);
    for (const bad of ['{ "name": "a", "call": 100 }', '{ "name": "a", "type": "x" }', '{ "name": "a", "call": "x", "expect": { "variables": { "A": 1 } } }']) assert.throws(() => parseTestFile(t(bad)), Error, bad);
    for (const bad of ['{ "name": "a", "expects": {} }', '{ "name": "a", "expect": { "register": {} } }', '{ "name": "a", "expect": { "memory": { "x": [256] } } }', '{ "name": "a", "expect": { "memory": { "x": [] } } }', '{ "name": "a" }, { "name": "a" }', '{ "name": "a", "maxCycles": 0 }', '{ "name": "a", "expect": { "screen": 5 } }']) assert.throws(() => parseTestFile(t(bad)), Error, bad);
  });

  it("looks words up", () => {
    assert.match(lookup("ldir").join("\n"), /\[命令\] LDIR/);
    assert.match(lookup("ORG").join("\n"), /疑似命令/);
    assert.match(lookup("HL").join("\n"), /\[レジスタ\] HL/);
    assert.match(lookup("PRINT").join("\n"), /\[BASIC\] PRINT/);
    assert.deepEqual(lookup("NOSUCHWORD"), []);
    for (const [kind, list] of words()) for (const w of list.slice(0, 50)) assert.ok(lookup(w).length > 0, `${kind} ${w}`);
    const rom = words().find(([kind]) => kind === "g850.inc")?.[1] ?? [];
    assert.ok(rom.length > 50, "the names of the ROM");
    assert.match(lookup(rom[0]).join("\n"), /\[g850\.inc\]/);
    assert.equal(g850("help", "NOSUCHWORD").code, 1);
    assert.equal(g850("help", "LDIR").code, 0);
  });

  it("writes PNG files of the screen", () => {
    const bits = new Uint8Array(144 * 48 / 8);
    bits[0] = 0x80;
    const png = lcdPng(bits, 144, 48, 2);
    assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [288, 96]);
    assert.deepEqual([lcdPng(new Uint8Array(576), 144, 32, 1).readUInt32BE(16), lcdPng(new Uint8Array(576), 144, 32, 1).readUInt32BE(20)], [144, 32]);
  });
});

describe("command line with the emulator", { skip: skipReason }, () => {
  it("runs assembly programs and says how they ended", () => {
    const run = (name: string, body: string, ...more: string[]): any => { const r = g850("run", put(`run/${name}.asm`, `        ORG 100H\n${body}`), "--json", ...more); return { ...json(r), code: r.code }; };
    const ended = run("ok", "start:  LD A,5\n        LD (data),A\n        RET\ndata:   DB 0\n", "--memory", "data:1", "--png", path.join(root, "screens", "a", "s.png"));
    assert.deepEqual([ended.state, ended.code, ended.memory], ["ended", 0, { "data:1": "05" }]);
    assert.ok(fs.statSync(path.join(root, "screens", "a", "s.png")).size > 60);
    const loop = run("loop", "start:  LD A,7\n        LD (data),A\nspin:   JR spin\ndata:   DB 0\n", "--seconds", "1", "--memory", "data:1");
    assert.deepEqual([loop.state, loop.code, loop.memory], ["running", 0, { "data:1": "07" }]);
    assert.match(loop.screen, /CALL 256/);
    // A routine that leaves a value on the stack does not come back to BASIC.
    const crash = run("crash", "start:  LD HL,0\n        PUSH HL\n        RET\n");
    assert.deepEqual([crash.state, crash.code], ["menu", 1], JSON.stringify(crash));
  });

  it("runs BASIC programs: errors, input, variables", () => {
    const error = g850("run", put("run/e.bas", "10 A=3\n20 PRINT 1/0\n"));
    assert.equal(error.code, 1);
    assert.match(error.out, /BASIC のエラー: ERROR 21 IN 20[\s\S]*state: error\s*$/);
    const input = json(g850("run", put("run/i.bas", "10 INPUT \"N=\";N\n20 PRINT N*2\n"), "--type", "21\\n", "--seconds", "2", "--json"));
    assert.equal(input.state, "ended");
    assert.match(input.screen, /42/);
    assert.ok(input.variables.includes("N=21"));
    const state = (name: string, text: string, ...more: string[]): string => json(g850("run", put(`run/${name}.bas`, text), "--seconds", "2", "--json", ...more)).state;
    assert.equal(state("go", "10 PRINT \"> GO\":GOTO 10\n"), "running");
    assert.equal(state("goerr", "10 CLS:PRINT \"> GO\":PRINT 1/0\n"), "error");
    // Text that only looks like an error, and what is typed after the end.
    assert.equal(state("text", "10 PRINT \"ERROR 5 IN 10\"\n"), "ended");
    assert.equal(state("calc", "10 END\n", "--type", "1+2\\n"), "ended");
    put("run/keys.txt", "PRINT \"A>B&C\"\n");
    assert.match(json(g850("run", put("run/f.bas", "10 END\n"), "--type-file", "run/keys.txt", "--seconds", "2", "--json")).screen, /^A>B&C$/m);
    assert.equal(state("break", "10 GOTO 10\n", "--keys", "ON/BRK"), "ended");
    assert.equal(state("stop", "10 PRINT \"A\":STOP\n"), "error");
    assert.equal(state("key", "10 INPUT A\n20 PRINT 1/A\n", "--keys", "0,ENTER"), "error");
    // On another ROM, by a part of its name.
    if (fs.existsSync(path.join(path.dirname(rom), "PC-G815.ROM"))) {
      const g815 = json(g850("run", "run/e.bas", "--rom", path.join(path.dirname(rom), "PC-G815.ROM"), "--json"));
      assert.deepEqual([g815.state, g815.error], ["error", "ERROR 21 IN 20"]);
    }
  });

  it("runs the tests of a folder", () => {
    put("tests/add.asm", "        ORG 100H\nadd2:   ADD A,B\n        RET\n");
    const spec = (a: number): string => `{ "program": "add.asm", "tests": [ { "name": "one", "call": "add2", "registers": { "A": 1, "B": 2 }, "expect": { "registers": { "A": ${a} } } }, { "name": "two", "call": "add2" } ] }`;
    put("tests/add.g850test.json", spec(3));
    const good = g850("test", "tests");
    assert.equal(good.code, 0, good.out + good.err);
    assert.match(good.out, /成功 2 件、失敗 0 件/);
    put("tests/add.g850test.json", spec(4));
    const bad = json(g850("test", "tests", "--json"));
    assert.deepEqual([bad.passed, bad.failed], [1, 1]);
    assert.match(bad.tests[0].messages[0], /A: 期待 4/);
    assert.equal(g850("test", "tests", "--only", "two").code, 0);
    assert.equal(g850("test", "tests", "--only", "nope").code, 2);
    // A line longer than the time to type it in five seconds, and one that does not end.
    put("tests/in.asm", "        ORG 100H\nv:      DB 0,0\ntwice:  LD A,(v)\n        ADD A,A\n        LD (v+1),A\n        RET\nspin:   JR spin\n");
    put("tests/in.g850test.json", `{ "program": "in.asm", "tests": [ { "name": "in", "call": "twice", "memory": { "v": [21] }, "expect": { "memory": { "v+1": [42] } } },
      { "name": "long", "basic": "A=${"1+".repeat(40)}1\\nPRINT \\"N=\\";A", "expect": { "screen": "N=41" } },
      { "name": "busy", "basic": "CALL &H10A", "maxCycles": 9000000, "expect": { "screen": "nope" } } ] }`);
    const more = json(g850("test", "tests/in.g850test.json", "--json"));
    assert.deepEqual(more.tests.map((t: any) => t.passed), [true, true, false], JSON.stringify(more.tests));
    assert.match(more.tests[2].messages[0], /まだ実行中/);
    // BASIC, and what a test says when it fails.
    put("bas/p.bas", "10 INPUT \"N=\";N\n20 GOSUB 100\n30 PRINT \"R=\";R\n40 END\n100 R=N*2:B$=\"hi\":RETURN\n200 PRINT 1/0\n210 RETURN\n300 END\n");
    put("bas/p.g850test.json", JSON.stringify({ program: "p.bas", tests: [
      { name: "ok", type: "21\n", expect: { state: "ended", screen: "R=42", variables: { R: 42, B$: "hi" } } },
      { name: "wrong", call: 100, variables: { N: 4 }, expect: { variables: { R: 9 } } },
      { name: "error", call: "200" },
      { name: "error wanted", call: 200, expect: { error: "ERROR 21 IN 200" } },
      { name: "waits", expect: { state: "running" } },
      { name: "wrong state", expect: { state: "ended" } },
      { name: "no such", call: 100, expect: { variables: { "Q1": 1 } } },
      { name: "no return", call: 300 },
      { name: "returns", call: 100, variables: { N: 5, AB$: "ｱa\"" }, expect: { variables: { R: 10, AB$: "ｱa\"" } } }
    ] }));
    const own = json(g850("test", "bas", "--json"));
    assert.deepEqual(own.tests.map((t: any) => t.passed), [true, false, false, true, true, false, false, false, true], JSON.stringify(own.tests));
    assert.match(own.tests[1].messages[0], /R: 期待 9、実際 8/);
    assert.match(own.tests[7].messages[0], /RETURN で戻りませんでした/);
    put("bas/p.bas", "10 PRNT 1\n");
    assert.match(json(g850("test", "bas", "--json")).tests[0].messages[0], /PRNT/);
    // What cannot be run is a failure of that file, and not of the command.
    put("tests/none.g850test.json", `{ "program": "gone.asm", "tests": [ { "name": "x", "call": "y" } ] }`);
    put("tests/empty.g850test.json", `{ "program": "in.asm", "tests": [] }`);
    for (const f of ["none", "empty"]) { const r = json(g850("test", `tests/${f}.g850test.json`, "--json")); assert.deepEqual([r.passed, r.failed], [0, 1], f); }
  });

  it("checks the setup", () => {
    const r = g850("check", "--json");
    assert.equal(r.code, 0, r.out + r.err);
    assert.match(json(r).started, /^G850V\/VS, ROM 352 KB, LCD 144x48/);
  });
});
