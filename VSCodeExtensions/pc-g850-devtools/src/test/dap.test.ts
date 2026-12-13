// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/dap.test.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The debug adapter driven by Debug Adapter Protocol messages, as VS Code sends them,
// with a stand-in for the few parts of the vscode module it uses. Needs the same
// server, core and ROM as emulator.test.ts (skipped without them).
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, before, describe, it } from "node:test";
import { installVscode, Msg } from "./fakeVscode";
import { core, extensionRoot, rom, server, skipReason } from "./places";

installVscode({ "pcG850.corePath": core, "pcG850.romPath": rom, "pcG850.serverPath": server, "pcG850.openPanelOnDebug": false, "pcG850.speed": 0 });

const SOURCE = [
  "; Adds up the letters of a text.",
  "        ORG 100H",
  "start:  LD A,0",
  "        LD HL,msg",
  "        LD B,msg_end-msg",
  "loop:   ADD A,(HL)",
  "        INC HL",
  "        DJNZ loop",
  "        LD (work),A",
  "        CALL add2",
  "        LD (work+1),A",
  "        RET",
  "add2:   ADD A,2",
  "        RET",
  "msg:    DB \"HELLO\"",
  "msg_end:",
  "work:   DB 0,0",
  ""
].join("\n");

describe("debug adapter (DAP)", { skip: skipReason }, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "g850dap-"));
  const program = path.join(folder, "sum.asm");
  fs.writeFileSync(program, SOURCE);
  const lines = SOURCE.split("\n");
  const lineOf = (text: string): number => lines.findIndex(l => l.includes(text)) + 1;
  let adapter: { handleMessage(m: unknown): void; onDidSendMessage: (l: (m: unknown) => void) => unknown; dispose(): void };
  const received: Msg[] = [];
  let seq = 1;
  const waiters: Array<{ match: (m: Msg) => boolean; resolve: (m: Msg) => void }> = [];

  const waitFor = (match: (m: Msg) => boolean, timeout = 30000): Promise<Msg> => {
    const index = received.findIndex(match);
    if (index >= 0) return Promise.resolve(received.splice(index, 1)[0]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timed out waiting")), timeout);
      waiters.push({ match, resolve: m => { clearTimeout(timer); resolve(m); } });
    });
  };
  const request = async (command: string, args: unknown = {}): Promise<Msg> => {
    const id = seq++;
    adapter.handleMessage({ seq: id, type: "request", command, arguments: args });
    const response = await waitFor(m => m.type === "response" && m.request_seq === id);
    assert.ok(response.success, `${command}: ${response.message}`);
    return response;
  };
  const refuse = async (command: string, args: unknown): Promise<string> => {
    const id = seq++;
    adapter.handleMessage({ seq: id, type: "request", command, arguments: args });
    const response = await waitFor(m => m.type === "response" && m.request_seq === id);
    assert.equal(response.success, false, `${command} ${JSON.stringify(args)}`);
    return response.message ?? "";
  };
  const stopped = () => waitFor(m => m.type === "event" && m.event === "stopped");

  before(async () => {
    // Loaded only now, after the stand-in for vscode is in place.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { G850DebugAdapter } = require("../debug/adapter") as typeof import("../debug/adapter.js");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { MachineHub } = require("../emu/hub") as typeof import("../emu/hub.js");
    adapter = new G850DebugAdapter({} as never, new MachineHub() as never, extensionRoot, () => undefined) as never;
    adapter.onDidSendMessage(m => {
      const msg = m as Msg;
      const w = waiters.findIndex(x => x.match(msg));
      if (w >= 0) waiters.splice(w, 1)[0].resolve(msg); else received.push(msg);
    });
  });
  after(() => { adapter?.dispose(); fs.rmSync(folder, { recursive: true, force: true }); });

  it("launches, stops on entry, steps, breaks on a line and shows the machine", async () => {
    await request("initialize", { adapterID: "pc-g850", linesStartAt1: true });
    await waitFor(m => m.event === "initialized");
    adapter.handleMessage({ seq: seq++, type: "request", command: "launch", arguments: { program, mode: "basic", stopOnEntry: true } });
    // As VS Code does: breakpoints and configurationDone while the launch is going on.
    const bp = await request("setBreakpoints", { source: { path: program }, breakpoints: [{ line: lineOf("CALL add2") }, { line: lineOf("msg_end:") }] });
    assert.equal(bp.body.breakpoints[0].verified, true);
    assert.equal(bp.body.breakpoints[0].line, lineOf("CALL add2"));
    assert.equal(bp.body.breakpoints[1].verified, false);
    await request("configurationDone");
    await waitFor(m => m.type === "response" && m.command === "launch");

    const entry = await stopped();
    assert.equal(entry.body.reason, "entry");
    let trace = await request("stackTrace", { threadId: 1 });
    assert.equal(trace.body.stackFrames[0].name, "START");
    assert.equal(trace.body.stackFrames[0].line, lineOf("start:"));
    assert.ok(trace.body.stackFrames.length >= 2, "the ROM's frames under the program");
    assert.match(trace.body.stackFrames.at(-1).name, /^ROM [0-9A-F]{4}/);

    await request("next", { threadId: 1 });
    await stopped();
    trace = await request("stackTrace", { threadId: 1 });
    assert.equal(trace.body.stackFrames[0].line, lineOf("LD HL,msg"));

    await request("continue", { threadId: 1 });
    const hit = await stopped();
    assert.equal(hit.body.reason, "breakpoint");
    trace = await request("stackTrace", { threadId: 1 });
    assert.equal(trace.body.stackFrames[0].line, lineOf("CALL add2"));

    const scopes = await request("scopes", { frameId: 1 });
    const registers = await request("variables", { variablesReference: scopes.body.scopes[0].variablesReference });
    // H + E + L + L + O = 372: 74h in A.
    assert.match(registers.body.variables.find((v: { name: string }) => v.name === "A").value, /^74h/);
    const symbols = await request("variables", { variablesReference: scopes.body.scopes[1].variablesReference });
    assert.ok(symbols.body.variables.some((v: { name: string }) => v.name === "ADD2"));

    await request("setVariable", { variablesReference: 1, name: "A", value: "&H5A" });
    assert.match((await request("evaluate", { expression: "A", context: "watch" })).body.result, /^5Ah/);
    assert.match((await request("evaluate", { expression: "msg_end-msg", context: "watch" })).body.result, /（5）/);
    assert.match((await request("evaluate", { expression: "[msg]", context: "watch" })).body.result, /^48h/);
    assert.match((await request("evaluate", { expression: "(HL-1)", context: "watch" })).body.result, /^4Fh/, "the last letter, O");
    const memory = await request("readMemory", { memoryReference: "0x0100", count: 4 });
    // LD A,0 is 3E 00, LD HL,msg 21 18 01.
    assert.equal(Buffer.from(memory.body.data, "base64").toString("hex"), "3e002118");
    // Every register, the flags, and RAM can be changed while stopped; ROM cannot.
    const value = async (name: string): Promise<string> => (await request("variables", { variablesReference: 1 })).body.variables.find((v: { name: string }) => v.name === name).value;
    const before = new Map<string, string>();
    for (const name of ["A", "F", "BC", "DE", "HL", "IX", "IY", "SP"]) before.set(name, (await value(name)).replace(/h.*/, "h"));
    for (const [name, typed, want] of [["BC", "&H1234", "1234h"], ["DE", "0A0Bh", "0A0Bh"], ["HL", "msg+1", "01"], ["IX", "0x1234", "1234h"], ["IY", "$7123", "7123h"], ["SP", "30000", "7530h"], ["CY", "1", "1"], ["Z", "0", "0"]]) {
      await request("setVariable", { variablesReference: 1, name, value: typed });
      assert.ok((await value(name)).startsWith(want), `${name}: ${await value(name)}`);
    }
    for (const [name, v] of before) await request("setVariable", { variablesReference: 1, name, value: "0" + v });
    // Typed over as the list shows it, and what does not fit or is not there.
    await request("setVariable", { variablesReference: 1, name: "A", value: "FFh（64）" });
    assert.match(await value("A"), /^FFh/);
    await request("setVariable", { variablesReference: 1, name: "A", value: "-1" });
    assert.match(await value("A"), /^FFh/);
    assert.match(await refuse("setVariable", { variablesReference: 1, name: "A", value: "256" }), /8 ビット/);
    await refuse("setVariable", { variablesReference: 1, name: "CY", value: "2" });
    await refuse("setVariable", { variablesReference: 1, name: "HL", value: "nosuch" });
    const pc = await value("PC");
    await request("setVariable", { variablesReference: 1, name: "PC", value: "add2" });
    assert.equal((await request("stackTrace", { threadId: 1 })).body.stackFrames[0].name, "ADD2");
    await request("setVariable", { variablesReference: 1, name: "PC", value: pc.replace(/h.*/, "h") });
    // Labels (bytes or text), [memory].
    const label = async (name: string): Promise<string> => (await request("variables", { variablesReference: 2 })).body.variables.find((v: { name: string }) => v.name === name).value;
    const msg = await label("MSG");
    assert.match((await request("setVariable", { variablesReference: 2, name: "MSG", value: "\"JELL\"" })).body.value, /: 4A 45 4C 4C$/);
    await request("setVariable", { variablesReference: 2, name: "MSG", value: msg });
    assert.equal(await label("MSG"), msg, "the shown text can be put back");
    await refuse("setVariable", { variablesReference: 2, name: "MSG", value: "123" });
    await refuse("setVariable", { variablesReference: 2, name: "NOSUCH", value: "1" });
    assert.match((await request("setExpression", { expression: "[WORK]:2", value: "&H1234" })).body.value, /^1234h/);
    const work = (await request("evaluate", { expression: "work", context: "watch" })).body.result.replace(/h.*/, "");
    assert.equal(Buffer.from((await request("readMemory", { memoryReference: "0x" + work, count: 2 })).body.data, "base64").toString("hex"), "3412");
    await refuse("setExpression", { expression: "[$8000]", value: "0" });
    await refuse("setExpression", { expression: "WORK", value: "0" });
    assert.match((await request("evaluate", { expression: "(1+2)*3", context: "watch" })).body.result, /（9）/);
    await request("writeMemory", { memoryReference: "0x" + work, data: Buffer.from([1, 2]).toString("base64") });
    assert.equal(Buffer.from((await request("readMemory", { memoryReference: "0x" + work, count: 2 })).body.data, "base64").toString("hex"), "0102");
    await refuse("writeMemory", { memoryReference: "0x8000", data: "AA==" });
    const dis = await request("disassemble", { memoryReference: "0x0100", instructionOffset: -2, instructionCount: 6 });
    assert.equal(dis.body.instructions.length, 6);
    assert.ok(dis.body.instructions.some((i: { symbol?: string }) => i.symbol === "START"));

    // Step over the CALL: the next line, with A two more.
    const a = await value("A");
    await request("next", { threadId: 1 });
    await stopped();
    trace = await request("stackTrace", { threadId: 1 });
    assert.equal(trace.body.stackFrames[0].line, lineOf("LD (work+1),A"));
    assert.equal(parseInt(await value("A"), 16), (parseInt(a, 16) + 2) & 0xff);

    await request("setBreakpoints", { source: { path: program }, breakpoints: [] });
    await request("stepOut", { threadId: 1 });
    const out = await stopped();
    assert.equal(out.body.reason, "step");
    trace = await request("stackTrace", { threadId: 1 });
    assert.match(trace.body.stackFrames[0].name, /^ROM /);

    // Stopped once: the session ends by itself.
    await request("terminate", {});
    await waitFor(m => m.type === "event" && m.event === "terminated");
  });

  it("calls a routine directly with registers set, and stops when it returns", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { G850DebugAdapter } = require("../debug/adapter") as typeof import("../debug/adapter.js");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { MachineHub } = require("../emu/hub") as typeof import("../emu/hub.js");
    const messages: Msg[] = [];
    const second = new G850DebugAdapter({} as never, new MachineHub() as never, extensionRoot, () => undefined);
    second.onDidSendMessage(m => messages.push(m as Msg));
    const until = async (match: (m: Msg) => boolean): Promise<Msg> => {
      for (let i = 0; i < 1200; i++) { const k = messages.findIndex(match); if (k >= 0) return messages.splice(k, 1)[0]; await new Promise(r => setTimeout(r, 25)); }
      throw new Error("no answer");
    };
    try {
      second.handleMessage({ seq: 1, type: "request", command: "initialize", arguments: {} });
      second.handleMessage({ seq: 2, type: "request", command: "launch", arguments: { program, mode: "direct", entry: "add2", registers: { A: 40 }, stopOnReturn: true } });
      second.handleMessage({ seq: 3, type: "request", command: "configurationDone", arguments: {} });
      assert.equal((await until(m => m.request_seq === 2)).success, true);
      const stop = await until(m => m.event === "stopped");
      assert.equal(stop.body.reason, "step");
      const said = await until(m => m.event === "output" && /戻りました/.test(m.body.output));
      assert.match(said.body.output, /A=2Ah/);
    } finally { second.dispose(); }
  });

  it("launches an Intel HEX file as it is", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { G850DebugAdapter } = require("../debug/adapter") as typeof import("../debug/adapter.js");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { MachineHub } = require("../emu/hub") as typeof import("../emu/hub.js");
    const ihx = path.join(folder, "ret7.ihx");
    fs.writeFileSync(ihx, ":030100003E07C9EE\n:00000001FF\n");
    const messages: Msg[] = [];
    const second = new G850DebugAdapter({} as never, new MachineHub() as never, extensionRoot, () => undefined);
    second.onDidSendMessage(m => messages.push(m as Msg));
    const until = async (match: (m: Msg) => boolean): Promise<Msg> => {
      for (let i = 0; i < 1200; i++) { const k = messages.findIndex(match); if (k >= 0) return messages.splice(k, 1)[0]; await new Promise(r => setTimeout(r, 25)); }
      throw new Error("no answer");
    };
    try {
      second.handleMessage({ seq: 1, type: "request", command: "initialize", arguments: {} });
      second.handleMessage({ seq: 2, type: "request", command: "launch", arguments: { program: ihx, mode: "direct", stopOnReturn: true } });
      second.handleMessage({ seq: 3, type: "request", command: "configurationDone", arguments: {} });
      assert.equal((await until(m => m.request_seq === 2)).success, true);
      const said = await until(m => m.event === "output" && /戻りました/.test(m.body.output));
      assert.match(said.body.output, /A=07h/);
    } finally { second.dispose(); }
  });

  it("fails the launch on an assembly error and still answers the breakpoints", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { G850DebugAdapter } = require("../debug/adapter") as typeof import("../debug/adapter.js");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { MachineHub } = require("../emu/hub") as typeof import("../emu/hub.js");
    const bad = path.join(folder, "bad.asm");
    fs.writeFileSync(bad, "        ORG 100H\nstart:  NOSUCH A\n");
    const messages: Msg[] = [];
    const second = new G850DebugAdapter({} as never, new MachineHub() as never, extensionRoot, () => undefined);
    second.onDidSendMessage(m => messages.push(m as Msg));
    const until = async (match: (m: Msg) => boolean): Promise<Msg> => {
      for (let i = 0; i < 200; i++) { const m = messages.find(match); if (m) return m; await new Promise(r => setTimeout(r, 25)); }
      throw new Error("no answer");
    };
    second.handleMessage({ seq: 1, type: "request", command: "initialize", arguments: {} });
    second.handleMessage({ seq: 2, type: "request", command: "launch", arguments: { program: bad } });
    second.handleMessage({ seq: 3, type: "request", command: "setBreakpoints", arguments: { source: { path: bad }, breakpoints: [{ line: 2 }] } });
    const launch = await until(m => m.request_seq === 2);
    assert.equal(launch.success, false);
    assert.match(launch.message ?? "", /アセンブルでエラー/);
    const bps = await until(m => m.request_seq === 3);
    assert.equal(bps.success, true);
    second.dispose();
  });
});
