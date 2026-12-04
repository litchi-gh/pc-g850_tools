// Machine code that is not assembled here: an Intel HEX as other tools write it (z88dk's zcc +g800 writes .ihx).
// g850 run, g850 test and g850 dis take it as it is (docs/tools/30_Z88DK.md). The tests with z88dk itself build a
// small C program of their own and are skipped when zcc is not found (G850_ZCC, else zcc on PATH). z88dk is not
// part of this repository (another licence), and nothing it puts out is kept here: the expected values are what
// the C program does.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import { readImage } from "../asm/disassembler";
import { HEX_FILE, Program } from "../emu/program";
import { core, extensionRoot, rom, skipReason } from "./places";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "g850ihx-"));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const put = (name: string, text: string): string => { const f = path.join(root, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
const g850 = (...args: string[]): { code: number | null; out: string; err: string } => {
  const r = spawnSync(process.execPath, [path.join(extensionRoot, "out", "cli", "main.js"), ...args], { encoding: "utf8", cwd: root, env: { ...process.env, G850_LANG: "ja", G850_CORE: core, G850_ROM: rom } });
  return { code: r.status, out: r.stdout, err: r.stderr };
};

/** One Intel HEX record. */
const record = (address: number, type: number, data: readonly number[]): string => {
  const bytes = [data.length, address >> 8 & 255, address & 255, type, ...data];
  return ":" + [...bytes, -bytes.reduce((a, b) => a + b, 0) & 255].map(b => b.toString(16).toUpperCase().padStart(2, "0")).join("") + "\n";
};

/** z88dk's zcc: G850_ZCC, else zcc on PATH. */
function findZcc(): string | undefined {
  if (process.env.G850_ZCC) return fs.existsSync(process.env.G850_ZCC) ? process.env.G850_ZCC : undefined;
  for (const folder of (process.env.PATH ?? "").split(path.delimiter).filter(f => f))
    for (const name of process.platform === "win32" ? ["zcc.exe"] : ["zcc"]) if (fs.existsSync(path.join(folder, name))) return path.join(folder, name);
  return undefined;
}
const zcc = findZcc();

/** Builds a C file with zcc +g800 into NAME.ihx; the options after. Its tools are beside zcc, its lib/config next to its bin unless ZCCCFG says. */
function build(name: string, c: string, ...options: string[]): string {
  const folder = path.dirname(put(`c/${name}.c`, c)), bin = path.dirname(zcc!);
  const env = { ...process.env, PATH: bin + path.delimiter + (process.env.PATH ?? ""), ZCCCFG: process.env.ZCCCFG ?? path.join(bin, "..", "lib", "config") };
  const r = spawnSync(zcc!, ["+g800", "-create-app", ...options, `-o${name}.ihx`, `${name}.c`], { cwd: folder, encoding: "utf8", env });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  return path.join(folder, `${name}.ihx`);
}

describe("Intel HEX as machine code", () => {
  it("is read as it is: the bytes where the records put them, run at the start record or the first byte", () => {
    assert.ok(HEX_FILE.test("a.ihx") && HEX_FILE.test("A.HEX") && !HEX_FILE.test("a.asm"));
    const plain = Program.fromHex("p.ihx", record(0x100, 0, [0x3e, 0x05, 0xc9]) + record(0, 1, []));
    assert.deepEqual([plain.errors, plain.origin, plain.end, [...plain.binary], plain.entry(), plain.areaSize()], [[], 0x100, 0x103, [0x3e, 0x05, 0xc9], 0x100, 3]);
    // g850asm --start-record writes type 05; blocks apart are written apart.
    const two = Program.fromHex("t.hex", record(0x100, 0, [1]) + record(0x110, 0, [2, 3]) + record(0, 5, [0, 0, 0x01, 0x10]) + record(0, 1, []));
    assert.equal(two.entry(), 0x110);
    assert.equal(two.entry("100h"), 0x100);
    assert.deepEqual(two.segments.map(s => [s.origin, [...s.data]]), [[0x100, [1]], [0x110, [2, 3]]]);
    assert.deepEqual([two.origin, two.end], [0x100, 0x112]);
    assert.equal(readImage(Buffer.from(record(0x200, 0, [0xc9]) + record(0, 3, [0, 0, 0x02, 0x00])), "hex").start, 0x200);
    const bad = Program.fromHex("b.ihx", ":0101000000FF\n");
    assert.match(bad.errors[0], /^b\.ihx\(1\): Intel HEX line 1: checksum error/);
  });
});

describe("Intel HEX on the emulator", { skip: skipReason }, () => {
  it("is run and tested by g850 run and g850 test", () => {
    // LD A,42; LD (0106h),A; RET; DB 0: the byte it writes is its own, in the machine-code area.
    const hex = put("hex/p.ihx", record(0x100, 0, [0x3e, 42, 0x32, 0x06, 0x01, 0xc9, 0x00]) + record(0, 1, []));
    const r = g850("run", hex, "--json", "--memory", "106h:1");
    assert.equal(r.code, 0, r.out + r.err);
    const run = JSON.parse(r.out);
    assert.deepEqual([run.state, run.memory], ["ended", { "106h:1": "2A" }]);
    assert.match(run.screen, /CALL 256/);
    put("hex/p.g850test.json", JSON.stringify({ program: "p.ihx", tests: [{ name: "writes 42", basic: "CALL &H100", expect: { memory: { "0106h": [42] } } }] }));
    const test = g850("test", "hex");
    assert.equal(test.code, 0, test.out + test.err);
    assert.match(test.out, /成功 1 件、失敗 0 件/);
    // A broken HEX is a mistake of the program, before the emulator starts.
    assert.equal(g850("run", put("hex/bad.ihx", ":0101000000FF\n")).code, 1);
  });
});

describe("z88dk (zcc +g800)", { skip: zcc ? false : "z88dk's zcc not found (G850_ZCC or PATH)" }, () => {
  const sum = `/* Puts 42 and 1+2+...+10 into result, then comes back to BASIC. */
unsigned char result[2];

int main(void)
{
    int i, s = 0;
    for (i = 1; i <= 10; i++) s += i;
    result[0] = 42;
    result[1] = s;
    return 0;
}
`;

  it("puts out an Intel HEX that g850 dis turns into source g850 asm gives back byte for byte", () => {
    const ihx = build("sum", sum, "-clib=g850b");
    const program = Program.fromHex(ihx, fs.readFileSync(ihx, "latin1"));
    assert.deepEqual(program.errors, []);
    assert.equal(program.origin, 0x100);
    assert.equal(program.segments.length, 1);
    const asm = path.join(root, "c", "sum_dis.asm"), bin = path.join(root, "c", "sum_dis.bin");
    assert.equal(g850("dis", ihx, "-o", asm).code, 0);
    assert.equal(g850("asm", asm, "-o", bin).code, 0);
    assert.ok(fs.readFileSync(bin).equals(Buffer.from(program.binary)));
  });

  it("runs at 0100h and comes back to BASIC", { skip: skipReason }, () => {
    const ihx = build("sum", sum, "-clib=g850b", "-m");
    // Where result is: the map (-m) has "_result = $hhhh ; addr, ...". It lies in the program's bytes (its zeros).
    const at = /^_result\s*=\s*\$([0-9A-F]{4})/im.exec(fs.readFileSync(ihx.replace(/\.ihx$/, ".map"), "latin1"));
    assert.ok(at, "_result is not in the map");
    const where = `${at[1]}h:2`;
    const run = JSON.parse(g850("run", ihx, "--json", "--memory", where).out);
    assert.deepEqual([run.state, run.memory], ["ended", { [where]: "2A 37" }], JSON.stringify(run));
  });

  it("with printf, runs with the stack below the program (0100h-01FFh) and BASIC goes on", { skip: skipReason }, () => {
    const ihx = build("hello", "#include <stdio.h>\n\nint main(void)\n{\n    printf(\"HELLO C\\n\");\n    return 0;\n}\n",
      "-clib=g850b", "-pragma-define:CRT_ORG_CODE=0x200", "-pragma-define:REGISTER_SP=0x200");
    const r = g850("run", ihx, "--json", "--type", "PRINT 6*7\\n");
    const run = JSON.parse(r.out);
    assert.equal(run.state, "ended", r.out + r.err);
    assert.match(run.screen, /HELLO C/);
    assert.match(run.screen, /^ +42\.$/m);
  });
});
