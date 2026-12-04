// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/setup.test.ts (2026-12-01) and made over for the PC-G850 (Z80).
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import { Check, checkSetup, romShape, Settings, summary, Tools } from "../setup/check";
import { assemblerInWorkspace, assemblerOnPath, emulatorByItself, emulatorInWorkspace, emulatorOnPath, hasRuntime, inEmulatorFolder, pathFolders, Places } from "../setup/find";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "g850setup-"));
after(() => fs.rmSync(root, { recursive: true, force: true }));
let count = 0;
const folder = (): string => { const d = path.join(root, `d${count++}`); fs.mkdirSync(d); return d; };
const put = (f: string, data: string | Buffer = "x"): string => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); return f; };
const ROM = Buffer.alloc(22 * 0x4000 + 64);
const emulator = (withDebugger = true): string => {
  const d = folder();
  put(path.join(d, "app", "g850core.dll"), withDebugger ? "..g850_debug_run.." : "..g850_run..");
  put(path.join(d, "app", "rom", "PC-G815.ROM"), Buffer.alloc(16 * 0x4000 + 64));
  put(path.join(d, "app", "rom", "PC-G850V.ROM"), ROM);
  return d;
};
const at = (...dirs: string[]): string => dirs.join(";");
const places = (p: Partial<Places> = {}): Places => ({ path: "", platform: "win32", workspace: [], ...p });
const tools: Tools = {
  assemblerVersion: () => Promise.resolve("g850asm 0.1.0 (Z80)"),
  runtimes: () => Promise.resolve("Microsoft.NETCore.App 8.0.32 [C:\\x]\nMicrosoft.NETCore.App 10.0.13 [C:\\x]\n"),
  start: () => Promise.resolve({ family: "G850V/VS", romKB: 352, width: 144, height: 48, ms: 5 })
};
const settings = (s: Partial<Settings> = {}): Settings => ({ assembler: "", emulator: "", core: "", rom: "", server: "", ownServer: put(path.join(root, "own", "g850dbg.exe")), ...s });
const states = (checks: Check[]): Record<string, string> => Object.fromEntries(checks.map(c => [c.id, c.state]));
const of = (checks: Check[], id: string): Check => checks.find(c => c.id === id)!;

describe("setup check", () => {
  it("looks on PATH, in quotes and order, not in relative folders", () => {
    const a = folder(), b = folder();
    const first = put(path.join(a, "g850asm.cmd")), second = put(path.join(b, "g850asm.exe"));
    assert.equal(assemblerOnPath(places({ path: at("", ".", `"${a}"`, b) })), first);
    assert.equal(assemblerOnPath(places({ path: at(b, a) })), second);
    assert.equal(assemblerOnPath(places({ path: at("relative", folder()) })), undefined);
    assert.deepEqual(pathFolders(places({ path: at("x", ` ${a} `, "..\\y") })), [a]);
    const e = emulator();
    assert.equal(emulatorOnPath(places({ path: at(a, path.join(e, "app")) })), path.join(e, "app"));
  });
  it("finds what a folder of the emulator has", () => {
    const e = emulator();
    const f = inEmulatorFolder(e, { platform: "win32" });
    assert.equal(f.core, path.join(e, "app", "g850core.dll"));
    assert.equal(path.basename(f.rom!), "PC-G850V.ROM", "the PC-G850V before other names");
    // The newest model first: PC-G850VS, PC-G850V, PC-G850S, PC-G850.
    const order = (names: string[]): string => {
      const d = folder();
      for (const n of names) put(path.join(d, "rom", n), ROM);
      return path.basename(inEmulatorFolder(d, { platform: "win32" }).rom!);
    };
    assert.equal(order(["PC-G850.ROM", "PC-G850S.ROM", "PC-G850V.ROM", "PC-G850VS.ROM"]), "PC-G850VS.ROM");
    assert.equal(order(["PC-G850.ROM", "PC-G850S.ROM", "PC-G850V.ROM"]), "PC-G850V.ROM");
    assert.equal(order(["PC-G850.ROM", "PC-G850S.ROM", "A.ROM"]), "PC-G850S.ROM");
    assert.equal(order(["PC-G850.ROM", "A.ROM"]), "PC-G850.ROM");
    assert.equal(order(["B.ROM", "A.ROM"]), "A.ROM");
    // The one with the debugger, though another comes first.
    const both = emulator(false);
    put(path.join(both, "bin", "g850core.dll"), "g850_debug_run");
    assert.equal(inEmulatorFolder(both, { platform: "win32" }).core, path.join(both, "bin", "g850core.dll"));
    // An installed copy: its ROMs are the user's.
    const local = folder(), programs = folder(), installed = path.join(programs, "PockeComG850");
    put(path.join(installed, "g850core.dll"), "g850_debug_run"); put(path.join(installed, "PockeComG850.installed"));
    const rom = put(path.join(local, "PockeComG850", "rom", "A.ROM"));
    assert.equal(inEmulatorFolder(installed, { platform: "win32", localAppData: local }).rom, rom);
    assert.equal(emulatorByItself(places({ programFiles: programs })), installed);
    assert.equal(emulatorByItself(places({ programFiles: folder() })), undefined);
  });
  it("knows a ROM image by its size", () => {
    assert.ok(romShape(22 * 0x4000 + 64) && romShape(16 * 0x4000) && romShape(8 * 0x4000 + 64));
    assert.ok(!romShape(1000) && !romShape(0x4000 + 16) && !romShape(65 * 0x4000));
  });
  it("says everything is there", async () => {
    const e = emulator(), tool = put(path.join(folder(), "g850asm.exe"));
    const checks = await checkSetup(settings({ emulator: e, assembler: tool }), places(), tools);
    assert.deepEqual(new Set(Object.values(states(checks))), new Set(["ok"]), JSON.stringify(checks));
    assert.equal(summary(checks).state, "ok");
    assert.ok(of(checks, "assembler").lines.some(l => l.includes("0.1.0")));
    assert.ok(of(checks, "start").lines[0].includes("G850V/VS"));
  });
  it("uses PATH when the settings are empty, and says where", async () => {
    const e = emulator(), dir = folder(), tool = put(path.join(dir, "g850asm.exe"));
    const onPath = path.join(e, "app");
    const checks = await checkSetup(settings(), places({ path: at(dir, onPath) }), tools);
    assert.equal(summary(checks).state, "ok", JSON.stringify(checks));
    assert.ok(of(checks, "assembler").lines.includes(`PATH: ${tool}`));
    assert.ok(of(checks, "folder").lines.includes(`PATH: ${onPath}`));
  });
  it("asks for nothing that is not needed, and suggests what the workspace has", async () => {
    const work = folder(), tool = put(path.join(work, "Assembler", "app", "g850asm.exe"));
    put(path.join(work, "Emulator", "app", "g850core.dll"), "g850_debug_run");
    put(path.join(work, "Emulator", "app", "rom", "A.ROM"), ROM);
    const where = places({ workspace: [work] });
    assert.equal(assemblerInWorkspace(where), tool);
    assert.equal(emulatorInWorkspace(where), path.join(work, "Emulator"));
    const checks = await checkSetup(settings(), where, tools);
    assert.equal(of(checks, "assembler").state, "info");
    assert.deepEqual(of(checks, "assembler").fixes[0], { kind: "use", setting: "pcG850.asm.assemblerPath", value: tool, label: "これを設定に入れる" });
    assert.equal(of(checks, "folder").state, "error");
    assert.ok(of(checks, "folder").fixes.some(f => f.kind === "use" && f.value === path.join(work, "Emulator")));
    assert.equal(of(checks, "start").state, "info");
    assert.equal(summary(checks).state, "error");
  });
  it("says what is wrong", async () => {
    const old = emulator(false), good = emulator();
    const checks = await checkSetup(settings({ emulator: old, assembler: path.join(root, "none.exe"), rom: put(path.join(root, "short.rom"), Buffer.alloc(1000)) }), places({ path: path.join(good, "app") }), {
      ...tools, runtimes: () => Promise.resolve("Microsoft.NETCore.App 8.0.1 [x]"), start: () => Promise.reject(new Error("no such function\nmore"))
    });
    assert.deepEqual(states(checks), { builtin: "ok", assembler: "error", folder: "ok", core: "error", rom: "error", server: "ok", runtime: "error", start: "error" });
    // One with the debugger is offered.
    assert.ok(of(checks, "folder").fixes.some(f => f.kind === "use" && f.value === path.join(good, "app")));
    assert.deepEqual(of(checks, "start").lines, ["no such function"]);
    const gone = await checkSetup(settings({ emulator: path.join(root, "gone"), ownServer: path.join(root, "none.exe") }), places(), { ...tools, runtimes: () => Promise.reject(new Error("ENOENT")) });
    assert.deepEqual(states(gone), { builtin: "ok", assembler: "info", folder: "error", core: "error", rom: "error", server: "error", runtime: "error", start: "info" });
    const broken = await checkSetup(settings({ assembler: put(path.join(root, "bad.exe")) }), places(), { ...tools, assemblerVersion: () => Promise.reject(new Error("bad")) });
    assert.equal(of(broken, "assembler").state, "error");
    const linux = await checkSetup(settings({ emulator: good }), places({ platform: "linux" }), tools);
    assert.equal(of(linux, "platform").state, "error");
    assert.ok(!linux.some(c => c.id === "start"));
  });
  it("reads the list of runtimes", () => {
    assert.ok(hasRuntime("Microsoft.AspNetCore.App 10.0.1 [x]\r\nMicrosoft.NETCore.App 10.0.13 [x]\r\n"));
    assert.ok(!hasRuntime("Microsoft.AspNetCore.App 10.0.1 [x]\nMicrosoft.NETCore.App 8.0.13 [x]"));
  });
});
