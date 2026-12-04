// The examples of the extension (examples/) and the samples of the repository (Samples/): they
// assemble and pass the check, and their tests (*.g850test.json) pass on the PC-G850V's ROM
// (those including e200.inc or g815.inc on the ROM of that machine, when it is there; those of C when z88dk's
// zcc is there, G850_ZCC or PATH: g850 test skips them without it).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";
import { AsmHost, assemble } from "../asm/assembler";
import { romForMachine } from "../emu/machineGuess";
import { parseTestFile } from "../emu/testfile";
import { core, extensionRoot, repo, rom, romFolder, skipReason } from "./places";

const examples = path.join(extensionRoot, "examples");
const samples = path.join(repo, "Samples");
const inc = path.join(extensionRoot, "inc");
const host: AsmHost = {
  readText: f => { try { return fs.readFileSync(f, "utf8"); } catch { return undefined; } },
  readBinary: f => { try { return fs.readFileSync(f); } catch { return undefined; } }
};

/** The files under a folder whose names match. */
function files(folder: string, name: RegExp): string[] {
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter(e => e.isFile() && name.test(e.name)).map(e => path.join(e.parentPath, e.name)).sort();
}

const g850 = (...args: string[]): { code: number | null; out: string; err: string } => {
  const r = spawnSync(process.execPath, [path.join(extensionRoot, "out", "cli", "main.js"), ...args], { encoding: "utf8", cwd: repo, env: { ...process.env, G850_LANG: "ja", G850_CORE: core, G850_ROM: rom }, timeout: 600000 });
  return { code: r.status, out: r.stdout, err: r.stderr };
};

describe("examples and samples", () => {
  it("assemble without mistakes, and have UTF-8 with LF", () => {
    const sources = [...files(examples, /\.asm$/i), ...files(samples, /\.asm$/i)];
    assert.ok(sources.length >= 4, String(sources.length));
    for (const file of sources) {
      const text = fs.readFileSync(file, "utf8");
      assert.ok(!text.includes("\r"), `${file} has CR`);
      // A file that another one includes (show.asm, a program without END) assembles in it.
      // A source for the built-in assembler (Samples/Assembler/BuiltinAsm) is told from the source, as the extension does.
      const result = assemble(text, { filePath: file, host, includeDirectories: [inc], syntax: "auto" });
      assert.deepEqual(result.issues.filter(i => i.severity === "error"), [], file);
    }
  });
  it("have C sources in UTF-8 with LF (they are built with z88dk's zcc, when it is there: g850 test)", () => {
    for (const file of files(samples, /\.c$/i)) assert.ok(!fs.readFileSync(file, "utf8").includes("\r"), `${file} has CR`);
  });
  it("have test files that name a program that is there", () => {
    const tests = [...files(examples, /\.g850test\.json$/), ...files(samples, /\.g850test\.json$/)];
    assert.ok(tests.length >= 1);
    for (const file of tests) {
      const spec = parseTestFile(fs.readFileSync(file, "utf8"));
      assert.ok(fs.existsSync(path.resolve(path.dirname(file), spec.program)), `${file}: ${spec.program}`);
      assert.ok(spec.tests.length > 0, file);
      for (const t of spec.tests) if (t.expect?.picture) assert.ok(fs.existsSync(path.resolve(path.dirname(file), t.expect.picture)), `${file}: ${t.expect.picture}`);
    }
  });
  it("pass the check of g850 lint", () => {
    const r = g850("lint", examples, ...(fs.existsSync(samples) ? [samples] : []));
    assert.equal(r.code, 0, r.out + r.err);
  });
  it("pass their tests on the ROM", { skip: skipReason }, () => {
    const r = g850("test", examples, ...(fs.existsSync(samples) ? [samples] : []), "--json");
    const result = JSON.parse(r.out) as { passed: number; failed: number; tests: Array<{ name: string; passed: boolean; messages: string[]; file: string }> };
    // The samples of the PC-E200 / E220 and the PC-G815 run on their ROMs (told by the INCLUDE); without the ROM they are left out.
    const without = (["E200", "G815"] as const).filter(m => !romForMachine(m, [romFolder])).map(m => path.join(samples, "Assembler", m) + path.sep);
    const failed = result.tests.filter(t => !t.passed && !without.some(f => path.resolve(repo, t.file).startsWith(f))).map(t => `${path.basename(t.file)}: ${t.name}: ${t.messages.join(" / ")}`);
    assert.deepEqual(failed, []);
    assert.ok(result.passed >= (fs.existsSync(samples) ? 99 : 4), String(result.passed));
  });
});
