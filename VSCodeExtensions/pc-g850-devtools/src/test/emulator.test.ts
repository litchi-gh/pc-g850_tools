// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/emulator.test.ts (2026-12-01) and made over for the PC-G850 (Z80).
// Runs g850dbg with a real ROM. Skipped unless the server is built (npm run build:server),
// and the emulator core and a ROM are found (src/test/places.ts).
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, before, describe, it } from "node:test";
import { AsmHost } from "../asm/assembler";
import { EmulatorClient, LcdMode, Screen, Stopped } from "../emu/client";
import { Inspector } from "../emu/inspector";
import { basicCall, loadProgram, startMachine } from "../emu/prepare";
import { Program } from "../emu/program";
import { parseTestFile, runTests } from "../emu/testfile";
import { core, repo, rom, server, skipReason } from "./places";

const host: AsmHost = {
  readText: f => { try { return fs.readFileSync(f, "utf8"); } catch { return undefined; } },
  readBinary: f => { try { return fs.readFileSync(f); } catch { return undefined; } }
};

const build = (source: string, name = "test.asm"): Program => {
  const program = Program.build(path.join(repo, name), source, { host });
  assert.deepEqual(program.errors, []);
  return program;
};

const HZ = 8000000;

describe("emulator (g850dbg)", { skip: skipReason }, () => {
  let client: EmulatorClient;
  let base: string;
  before(async () => {
    client = await startMachine({ server, core, rom });
    base = await client.saveState();
  });
  after(() => client?.dispose());

  it("boots to BASIC's prompt", async () => {
    await client.loadState(base);
    const mode = await client.mode();
    assert.ok(mode.run && !mode.busy);
    assert.match((await client.screen()).text ?? "", />/);
    assert.deepEqual([client.info?.width, client.info?.height, client.info?.cpuHz], [144, 48, HZ]);
  });

  it("stops at a breakpoint mapped from a source line, and returns a call", async () => {
    await client.loadState(base);
    const program = build("        ORG 100H\nstart:  LD A,0\n        LD B,10\nloop:   ADD A,B\n        DJNZ loop\n        RET\n");
    await loadProgram(client, program);
    assert.deepEqual(await client.area(), { start: 0x100, size: program.end - 0x100 });
    const line = program.codeAtOrAfter(program.file, 5)[0];
    assert.equal(line.address, 0x107);
    await client.breakpoints([line.address]);
    await client.call(program.entry());
    const stop = await client.run(100000);
    assert.equal(stop.reason, "breakpoint");
    assert.equal(program.lineAt(stop.pc)?.line, 5);
    assert.equal((await client.registers()).A, 55);
    const frames = await client.callstack();
    assert.equal(frames.at(-1)?.target, 0x100);
    const back = await client.run(100000);
    assert.equal(back.reason, "return");
    assert.equal(back.registers?.A, 55);
    await client.breakpoints([]);
  });

  it("runs a routine from BASIC's CALL and comes back to the prompt", async () => {
    await client.loadState(base);
    const program = build("        ORG 100H\nstart:  LD A,7\n        LD (data),A\n        RET\ndata:   DB 0\n");
    await loadProgram(client, program);
    await client.breakpoints([program.entry()]);
    await client.tap("CLS");
    await client.type(basicCall(program.entry()) + "\n");
    const hit = await client.run(HZ * 5);
    assert.equal(hit.reason, "breakpoint");
    assert.equal(hit.pc, 0x100);
    await client.step();
    assert.equal((await client.registers()).A, 7);
    await client.breakpoints([]);
    await client.run(HZ * 2, { untilTyped: true, settle: HZ / 2 });
    assert.equal((await client.read(program.resolve("data"), 1))[0], 7);
    assert.ok(!(await client.mode()).busy);
    assert.match((await client.screen()).text ?? "", /^>$/m);
  });

  it("runs the tests of a test file", async () => {
    await client.loadState(base);
    const program = build([
      "        ORG 100H",
      "add2:   LD A,(arg)",
      "        LD B,A",
      "        LD A,(arg+1)",
      "        ADD A,B",
      "        LD (sum),A",
      "        RET",
      "spin:   JR spin",
      "twice:  ADD HL,HL",
      "        RET",
      "arg:    DB 0,0",
      "sum:    DB 0"
    ].join("\n"));
    const spec = parseTestFile(`{
      // comments are allowed
      "program": "test.asm",
      "tests": [
        { "name": "3+4", "call": "add2", "memory": { "arg": [3, 4] }, "expect": { "registers": { "A": 7, "CY": 0 }, "memory": { "sum": [7] } } },
        { "name": "wrong on purpose", "call": "add2", "memory": { "arg": [1, 1] }, "expect": { "registers": { "A": 3 } } },
        { "name": "never returns", "call": "spin", "maxCycles": 20000 },
        { "name": "registers in and out", "call": "twice", "registers": { "H": 1, "L": 2, "CY": 1 }, "expect": { "registers": { "HL": 516, "H": 2, "L": 4, "CY": 0 } } },
        { "name": "from BASIC", "basic": "POKE &H${program.resolve("arg").toString(16)},20,22\\nCALL 256\\nPRINT PEEK &H${program.resolve("sum").toString(16)}", "expect": { "screen": "42" } },
      ]
    }`);
    const results = await runTests(client, program, spec);
    assert.deepEqual(results.map(r => r.passed), [true, false, false, true, true], JSON.stringify(results, null, 1));
    assert.match(results[1].messages[0], /A: 期待 3/);
    assert.match(results[2].messages[0], /戻りませんでした/);
  });

  it("takes a step past the end of a direct call for its return", async () => {
    await client.loadState(base);
    const program = build("        ORG 100H\nstart:  LD A,7\n        RET\n");
    await loadProgram(client, program);
    const before = await client.registers();
    for (const how of ["step", "stepOver", "stepOut"] as const) {
      await client.call(program.entry());
      const stopped = async (go: () => Promise<void>): Promise<Stopped> => {
        const wait = new Promise<Stopped>(resolve => client.once("stopped", resolve));
        await go();
        return wait;
      };
      assert.equal((await stopped(() => client.step())).reason, "step");
      const last = await stopped(() => client[how]());
      assert.equal(last.reason, "return", how);
      assert.equal(last.registers?.A, 7);
      assert.equal((await client.registers()).PC, before.PC);
      assert.equal((await client.registers()).SP, before.SP);
    }
  });

  it("lets a comma before a bracket go, but not inside strings", () => {
    const spec = parseTestFile(`{ "program": "a.asm", "tests": [ { "name": "A,]B", "expect": { "screen": "1,}2", }, }, /* x */ ], }`);
    assert.equal(spec.tests[0].name, "A,]B");
    assert.equal(spec.tests[0].expect?.screen, "1,}2");
  });

  it("shows registers, labels and expressions of an assembly program to the panel", async () => {
    await client.loadState(base);
    const program = build("        ORG 100H\nstart:  LD A,7\n        LD (data),A\n        RET\ndata:   DB 0,0\n");
    await loadProgram(client, program);
    await client.call(program.entry());
    assert.equal((await client.run(10000)).reason, "return");
    const inspector = new Inspector(client, program);
    assert.ok((await inspector.groups()).some(g => g.title === "ラベル" && g.rows.some(r => r.name === "DATA" && /: 07 00/.test(r.value))));
    assert.match(await inspector.evaluate("[data]"), /^07h（7）/);
    assert.match(await inspector.evaluate("(data)"), /^07h（7）/);
    // LD A,7 (2) + LD (nn),A (3) + RET (1): data is at 0106h.
    assert.match(await inspector.evaluate("data+1"), /^0107h（263）$/);
    assert.match(await inspector.evaluate("SP"), /^[0-9A-F]{4}h/);
    // Changing what the panel shows, while stopped.
    await inspector.set("label DATA", "AB 01");
    assert.match(await inspector.evaluate("[data]:2"), /^01ABh/);
    await inspector.set("[data]:2", "&H1234");
    assert.match(await inspector.evaluate("[data]:2"), /^1234h（4660）  @0106$/);
    await inspector.set("HL", "data+1");
    assert.match(await inspector.evaluate("HL"), /^0107h/);
    await inspector.set("H", "12h");
    assert.match(await inspector.evaluate("HL"), /^1207h/);
    assert.match(await inspector.evaluate("L"), /^07h/);
    await inspector.set("CY", "1");
    assert.equal(await inspector.evaluate("CY"), "1");
    await inspector.set("CY", "0");
    // What a register points at, as the assembler writes it.
    await inspector.set("HL", "data");
    await inspector.set("(HL)", "ABh");
    await inspector.set("(HL+1)", "CDh");
    assert.match(await inspector.evaluate("(data):2"), /^CDABh/);
    await inspector.set("[data]", "01 02 03");
    await inspector.set("[data+3]", "\"AB\"");
    assert.deepEqual([...await client.read(0x106, 5)], [1, 2, 3, 0x41, 0x42]);
    assert.deepEqual([(await inspector.watch("HL")).edit, (await inspector.watch("[data]")).edit, (await inspector.watch("data")).edit], ["asm", "memory", undefined]);
    await assert.rejects(inspector.set("data", "1"), /\[data\]/);
    await client.continue(0);
    await assert.rejects(inspector.set("HL", "1"), /止めているとき/);
    await client.pause();
  });

  it("goes on running after RESET, and says so when a request stops it", async () => {
    await client.loadState(base);
    await client.continue(0);
    await client.reset(false);
    assert.equal(client.running, true);
    const cycles = async (): Promise<number> => (await client.request<{ cycles: number }>("status")).cycles;
    const before = await cycles();
    await new Promise(r => setTimeout(r, 200));
    assert.ok(await cycles() > before);
    const stop = new Promise<Stopped>(resolve => client.once("stopped", resolve));
    await client.loadState(base);
    assert.equal((await stop).reason, "pause");
    assert.equal(client.running, false);
  });

  it("stops at a breakpoint on the first instruction of a direct call", async () => {
    await client.loadState(base);
    const program = build("        ORG 100H\nstart:  LD A,1\n        RET\n");
    await loadProgram(client, program);
    await client.breakpoints([0x100]);
    const stop = new Promise<Stopped>(resolve => client.once("stopped", resolve));
    await client.call(0x100);
    await client.continue(0);
    assert.deepEqual([(await stop).reason, (await client.registers()).PC], ["breakpoint", 0x100]);
    await client.breakpoints([]);
  });

  it("steps over a call that moves its return address to skip data", async () => {
    await client.loadState(base);
    const program = build("        ORG 100H\nstart:  CALL skip\n        DB 1,2\n        NOP\n        RET\nskip:   POP HL\n        INC HL\n        INC HL\n        PUSH HL\n        RET\n");
    await loadProgram(client, program);
    await client.call(0x100);
    const stop = new Promise<Stopped>(resolve => client.once("stopped", resolve));
    await client.stepOver();
    assert.equal((await stop).pc, 0x105);
  });

  for (const [name, back] of [["JP (HL)", "        JP (HL)\n"], ["PUSH HL and RET", "        PUSH HL\n        RET\n"]]) {
    it(`steps over a routine that takes its return address off, calls another and goes back with ${name}`, async () => {
      await client.loadState(base);
      const program = build(`        ORG 100H\nstart:  CALL prs\n        DB 1,2,0\nafter:  LD A,5\n        RET\nprs:    POP HL\nl1:     LD A,(HL)\n        INC HL\n        CALL sub\n        OR A\n        JR NZ,l1\n${back}sub:    RET\n`);
      await loadProgram(client, program);
      await client.call(0x100);
      const stop = new Promise<Stopped>(resolve => client.once("stopped", resolve));
      await client.stepOver();
      const got = await stop;
      assert.deepEqual([got.reason, got.pc], ["step", program.resolve("after")]);
    });
  }

  it("steps over a routine that takes its return address off and calls a helper that takes its own off too", async () => {
    await client.loadState(base);
    const program = build("        ORG 100H\nstart:  CALL rr\nafter:  NOP\n        RET\nrr:     POP IX\n        CALL getb\n        DB 5\n        JP (IX)\ngetb:   POP HL\n        LD B,(HL)\n        INC HL\n        PUSH HL\n        RET\n");
    await loadProgram(client, program);
    await client.call(0x100);
    const stop = new Promise<Stopped>(resolve => client.once("stopped", resolve));
    await client.stepOver();
    const got = await stop;
    assert.deepEqual([got.reason, got.pc], ["step", program.resolve("after")]);
  });

  it("steps over a routine that takes its return address off and makes a call longer than a time slice", async () => {
    await client.loadState(base);
    const program = build("        ORG 100H\nstart:  CALL prt\n        DB 1,2,0\nafter:  NOP\n        RET\nprt:    POP HL\nl1:     LD A,(HL)\n        INC HL\n        OR A\n        JR Z,done\n        CALL delay\n        JR l1\ndone:   JP (HL)\ndelay:  LD BC,30000\nd1:     DEC BC\n        LD A,B\n        OR C\n        JR NZ,d1\n        RET\n");
    await loadProgram(client, program);
    await client.call(0x100);
    const stop = new Promise<Stopped>(resolve => client.once("stopped", resolve));
    await client.stepOver();
    const got = await stop;
    assert.deepEqual([got.reason, got.pc], ["step", program.resolve("after")]);
  });

  it("stops at a breakpoint on the way of a step over, also after the return address is taken off", async () => {
    await client.loadState(base);
    const program = build("        ORG 100H\nstart:  CALL put\n        DB 1,2,0\n        RET\nput:    POP HL\np1:     LD A,(HL)\n        INC HL\nbp:     OR A\n        JR NZ,p1\n        PUSH HL\n        RET\n");
    await loadProgram(client, program);
    const at = program.resolve("bp");
    await client.breakpoints([at]);
    await client.call(0x100);
    const stop = new Promise<Stopped>(resolve => client.once("stopped", resolve));
    await client.stepOver();
    const got = await stop;
    assert.deepEqual([got.reason, got.pc], ["breakpoint", at]);
    await client.breakpoints([]);
  });

  it("types lines of BASIC at the prompt, a statement a line as the machine takes them", async () => {
    await client.loadState(base);
    await client.tap("CLS");
    await client.type("a=5\nb$=\"abc\"\nprint b$;a\n");
    await client.run(HZ * 20, { untilTyped: true, settle: HZ / 2 });
    const screen = (await client.screen()).text ?? "";
    assert.match(screen, /^B\$="ABC"$/m);
    assert.match(screen, /^ABC5\.$/m);
  });

  it("starts from a state file of the emulator", async () => {
    await client.loadState(base);
    await client.write(0x7000, Uint8Array.of(0x5a, 0xa5));
    const state = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "g850state-")), "a.g850state");
    fs.writeFileSync(state, JSON.stringify({ Data: await client.saveState() }));
    const started = await startMachine({ server, core, rom, state });
    try {
      assert.deepEqual([...await started.read(0x7000, 2)], [0x5a, 0xa5]);
      assert.equal(started.info?.family, client.info?.family);
    } finally {
      started.dispose();
      fs.rmSync(path.dirname(state), { recursive: true });
    }
  });

  it("breaks on every copy of a line of a file included twice", () => {
    const files = new Map([[path.join(repo, "twice.inc"), "        INC A\n        INC A\n"]]);
    const program = Program.build(path.join(repo, "t.asm"), "        ORG 100H\n        INCLUDE \"twice.inc\"\n        NOP\n        INCLUDE \"twice.inc\"\n        RET\n", { host: { readText: f => files.get(f), readBinary: () => undefined } });
    assert.deepEqual(program.codeAtOrAfter(path.join(repo, "twice.inc"), 0).map(l => l.address), [0x100, 0x103]);
  });

  it("sends with each frame how dark each dot was, for the panel's afterimage", async () => {
    const modes = client.info?.lcdModes ?? [];
    assert.ok(modes.includes("none") && modes.includes("smooth"));
    const frames: Screen[] = [];
    const onFrame = (screen: Screen): void => { frames.push(screen); };
    client.on("frame", onFrame);
    try {
      for (const mode of modes) {
        assert.equal((await client.lcd(mode)).mode, mode);
        frames.length = 0;
        await client.loadState(base);
        // At rest the frame has no shades: the glass is what is in it, not the share of a time gone by.
        assert.ok(frames.length > 0 && frames.every(f => f.shades === undefined), mode);
        frames.length = 0;
        await client.continue(0);
        // The cursor blinks, so frames come while it runs.
        for (let i = 0; i < 50 && !frames.some(f => f.shades); i++) await new Promise(r => setTimeout(r, 20));
        await client.pause();
        const frame = frames.find(f => f.shades);
        if (mode === "none") { assert.equal(frame, undefined); assert.ok(frames.length > 0); continue; }
        assert.ok(frame, mode);
        const shades = Buffer.from(frame.shades ?? "", "base64");
        assert.equal(shades.length, 144 * 48, mode);
        // The prompt's ">" is dark; the corner below it is not.
        assert.ok(shades.some(v => v > 0) && shades[144 * 47 + 143] === 0, mode);
        // The frame sent as it stopped has none.
        assert.equal(frames.at(-1)?.shades, undefined, mode);
      }
      await assert.rejects(client.lcd("dim" as LcdMode));
      // A core before g850_pixels_scan (the emulator 0.2.0) cannot give "real".
      if (!modes.includes("real")) await assert.rejects(client.lcd("real"));
    } finally {
      client.off("frame", onFrame);
      await client.lcd("none");
    }
  });

  it("disassembles around an address", async () => {
    await client.loadState(base);
    const program = build("        ORG 100H\nstart:  LD A,0\n        LD B,10\n        ADD A,B\n        RET\n");
    await loadProgram(client, program);
    const lines = await client.disassemble(0x104, 2, 2);
    assert.deepEqual(lines.map(l => l.address), [0x100, 0x102, 0x104, 0x105]);
    assert.match(lines[2].text, /^ADD A,B$/);
  });
});
