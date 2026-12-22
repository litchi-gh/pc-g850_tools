// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/basicDap.test.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The BASIC debug adapter driven by Debug Adapter Protocol messages, as VS Code sends them,
// with a stand-in for the few parts of the vscode module it uses. Needs the same
// server, core and ROM as emulator.test.ts (skipped without them).
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, it } from "node:test";
import { installVscode, Msg } from "./fakeVscode";
import { core, extensionRoot, rom, server, skipReason } from "./places";

installVscode({ "pcG850.corePath": core, "pcG850.romPath": rom, "pcG850.serverPath": server, "pcG850.openPanelOnDebug": false, "pcG850.speed": 0 });

/** An adapter and the messages it sends. */
function start(): { adapter: { handleMessage(m: unknown): void; dispose(): void }; hub: import("../emu/hub.js").MachineHub; until: (match: (m: Msg) => boolean) => Promise<Msg>; request: (command: string, args?: unknown) => Promise<Msg>; seq: () => number } {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { BasicDebugAdapter } = require("../debug/basicAdapter") as typeof import("../debug/basicAdapter.js");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { MachineHub } = require("../emu/hub") as typeof import("../emu/hub.js");
  const messages: Msg[] = [];
  const hub = new MachineHub();
  const adapter = new BasicDebugAdapter(hub as never, extensionRoot, () => undefined);
  adapter.onDidSendMessage(m => messages.push(m as Msg));
  let seq = 1;
  const until = async (match: (m: Msg) => boolean): Promise<Msg> => {
    for (let i = 0; i < 1200; i++) { const k = messages.findIndex(match); if (k >= 0) return messages.splice(k, 1)[0]; await new Promise(r => setTimeout(r, 25)); }
    throw new Error("no answer");
  };
  const request = async (command: string, args: unknown = {}): Promise<Msg> => {
    const id = seq++;
    adapter.handleMessage({ seq: id, type: "request", command, arguments: args });
    return until(m => m.type === "response" && m.request_seq === id);
  };
  return { adapter, hub, until, request, seq: () => seq++ };
}

describe("BASIC debug adapter (DAP), at the first line", { skip: skipReason }, () => {
  it("stops at a breakpoint there, and shows a large array in parts", async () => {
    const file = path.join(os.tmpdir(), `g850-dap1-${process.pid}.bas`);
    fs.writeFileSync(file, "10 DIM P(150)\r\n20 P(120)=7\r\n30 GOTO 30\r\n");
    const { adapter, until, request, seq } = start();
    const line = async (): Promise<string> => { await until(m => m.event === "stopped"); return (await request("stackTrace", { threadId: 1 })).body.stackFrames[0].name; };
    try {
      await request("initialize");
      adapter.handleMessage({ seq: seq(), type: "request", command: "launch", arguments: { program: file, speed: 0 } });
      await request("setBreakpoints", { source: { path: file }, breakpoints: [{ line: 1 }, { line: 3 }] });
      await request("configurationDone");
      assert.equal(await line(), "10 行");
      await request("continue", { threadId: 1 });
      assert.equal(await line(), "30 行");
      const array = (await request("variables", { variablesReference: 1 })).body.variables.find((v: { name: string }) => v.name.startsWith("P"));
      const part = (await request("variables", { variablesReference: array.variablesReference, filter: "indexed", start: 100, count: 51 })).body.variables;
      assert.deepEqual([part.length, part[0].name, part[20].value], [51, "P(100)", "7"]);
    } finally { adapter.dispose(); fs.rmSync(file, { force: true }); }
  });
  it("goes on from the panel as from the debugger: past the line stopped at, to the next breakpoint", async () => {
    const file = path.join(os.tmpdir(), `g850-dap2-${process.pid}.bas`);
    fs.writeFileSync(file, "10 A=1\r\n20 B=2\r\n30 C=3\r\n40 GOTO 40\r\n");
    const { adapter, hub, until, request, seq } = start();
    const line = async (): Promise<string> => { await until(m => m.event === "stopped"); return (await request("stackTrace", { threadId: 1 })).body.stackFrames[0].name; };
    try {
      await request("initialize");
      adapter.handleMessage({ seq: seq(), type: "request", command: "launch", arguments: { program: file, speed: 0 } });
      await request("setBreakpoints", { source: { path: file }, breakpoints: [{ line: 2 }, { line: 4 }] });
      await request("configurationDone");
      assert.equal(await line(), "20 行");
      // The panel's run: not line 20 again (the ROM reads a line's first token twice).
      assert.ok(hub.current?.resume);
      await hub.current.resume();
      assert.equal(await line(), "40 行");
    } finally { adapter.dispose(); fs.rmSync(file, { force: true }); }
  });
});

describe("BASIC debug adapter (DAP)", { skip: skipReason }, () => {
  it("runs a .bas file, stops on entry, steps, breaks on a line and shows the variables", async () => {
    const file = path.join(os.tmpdir(), `g850-dap-${process.pid}.bas`);
    fs.writeFileSync(file, ["10 A=0:B$=\"HI\"", "20 FOR I=1 TO 3", "", "30 A=A+I", "40 NEXT I", "50 DIM P(2):P(1)=A", "60 GOTO 60"].join("\r\n"));
    const { adapter, until, request: ask, seq } = start();
    const request = async (command: string, args: unknown = {}): Promise<Msg> => {
      const response = await ask(command, args);
      assert.ok(response.success, `${command}: ${response.message}`);
      return response;
    };
    const stopped = () => until(m => m.type === "event" && m.event === "stopped");
    try {
      await request("initialize", {});
      adapter.handleMessage({ seq: seq(), type: "request", command: "launch", arguments: { program: file, speed: 0, stopOnEntry: true } });
      // A breakpoint on the blank line 3 goes to line 30 (the 4th editor line).
      const bp = await request("setBreakpoints", { source: { path: file }, breakpoints: [{ line: 3 }] });
      assert.deepEqual(bp.body.breakpoints.map((b: { verified: boolean; line: number }) => [b.verified, b.line]), [[true, 4]]);
      await request("configurationDone");
      assert.equal((await stopped()).body.reason, "entry");
      let trace = await request("stackTrace", { threadId: 1 });
      assert.equal(trace.body.stackFrames[0].name, "10 行");
      assert.equal(trace.body.stackFrames[0].line, 1);
      await request("next", { threadId: 1 });
      assert.equal((await stopped()).body.reason, "step");
      trace = await request("stackTrace", { threadId: 1 });
      assert.equal(trace.body.stackFrames[0].name, "20 行");
      await request("continue", { threadId: 1 });
      assert.equal((await stopped()).body.reason, "breakpoint");
      trace = await request("stackTrace", { threadId: 1 });
      assert.equal(trace.body.stackFrames[0].line, 4);
      await request("continue", { threadId: 1 });
      await stopped();
      await request("continue", { threadId: 1 });
      await stopped();
      const vars = await request("variables", { variablesReference: 1 });
      const by = new Map(vars.body.variables.map((v: { name: string; value: string }) => [v.name, v.value]));
      assert.equal(by.get("B$"), "\"HI\"");
      assert.equal(by.has("Z"), false, "a letter the program does not use is not listed");
      assert.equal(by.get("A"), "3");
      const set = await request("setVariable", { variablesReference: 1, name: "A", value: "10" });
      assert.equal(set.body.value, "10");
      assert.equal((await request("evaluate", { expression: "A", context: "watch" })).body.result, "10");
      assert.equal((await request("setExpression", { expression: "b$", value: "AB" })).body.value, "\"AB\"");
      await request("setVariable", { variablesReference: 1, name: "A", value: "3" });
      await request("setBreakpoints", { source: { path: file }, breakpoints: [] });
      await request("continue", { threadId: 1 });
      await new Promise(r => setTimeout(r, 400));
      // Running: no changing then.
      assert.equal((await ask("setVariable", { variablesReference: 1, name: "A", value: "1" })).success, false);
      await request("pause", { threadId: 1 });
      assert.equal((await stopped()).body.reason, "pause");
      trace = await request("stackTrace", { threadId: 1 });
      assert.equal(trace.body.stackFrames[0].name, "60 行");
      assert.equal((await request("evaluate", { expression: "p(1)", context: "watch" })).body.result, "6");
      await request("terminate", {});
      await until(m => m.type === "event" && m.event === "terminated");
    } finally {
      adapter.dispose();
      fs.rmSync(file, { force: true });
    }
  });
});
