// The debug adapter on a source for the built-in assembler (line numbers), assembled by the machine's own assembler
// ("assembler": "builtin"): breakpoints, steps and the variables at the lines of the file, and the machine's mistakes
// in the Problems. Needs the same server, core and ROM as dap.test.ts (skipped without them).
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import { installVscode, Msg } from "./fakeVscode";
import { core, extensionRoot, rom, server, skipReason } from "./places";

installVscode({ "pcG850.corePath": core, "pcG850.romPath": rom, "pcG850.serverPath": server, "pcG850.openPanelOnDebug": false, "pcG850.speed": 0 });

const SOURCE = [
  "10;ADD UP THE LETTERS OF A TEXT",
  "20 ORG 0100H",
  "30START: XOR A",
  "40 LD HL,MSG",
  "50 LD B,MSGE-MSG",
  "60LOOP: ADD A,(HL)",
  "70 INC HL",
  "80 DJNZ LOOP",
  "90 LD (WORK),A",
  "100 RET",
  "110MSG: DB 'HELLO'",
  "120MSGE:",
  "130WORK: DB 0",
  "140 END",
  ""
].join("\n");

type Adapter = { handleMessage(m: unknown): void; onDidSendMessage: (l: (m: unknown) => void) => unknown; dispose(): void };

/** An adapter and a way to talk to it as VS Code does. */
function connect(report?: (issues: ReadonlyArray<{ file: string; line: number; message: string }>) => void) {
  // Loaded only now, after the stand-in for vscode is in place.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { G850DebugAdapter } = require("../debug/adapter") as typeof import("../debug/adapter.js");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { MachineHub } = require("../emu/hub") as typeof import("../emu/hub.js");
  const adapter = new G850DebugAdapter({} as never, new MachineHub() as never, extensionRoot, () => undefined, undefined, report) as unknown as Adapter;
  const received: Msg[] = [], waiters: Array<{ match: (m: Msg) => boolean; resolve: (m: Msg) => void }> = [];
  let seq = 1;
  adapter.onDidSendMessage(m => {
    const msg = m as Msg;
    const w = waiters.findIndex(x => x.match(msg));
    if (w >= 0) waiters.splice(w, 1)[0].resolve(msg); else received.push(msg);
  });
  const waitFor = (match: (m: Msg) => boolean, timeout = 60000): Promise<Msg> => {
    const index = received.findIndex(match);
    if (index >= 0) return Promise.resolve(received.splice(index, 1)[0]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timed out waiting")), timeout);
      waiters.push({ match, resolve: m => { clearTimeout(timer); resolve(m); } });
    });
  };
  const send = (command: string, args: unknown = {}): number => { const id = seq++; adapter.handleMessage({ seq: id, type: "request", command, arguments: args }); return id; };
  const request = async (command: string, args: unknown = {}): Promise<Msg> => {
    const id = send(command, args);
    const response = await waitFor(m => m.type === "response" && m.request_seq === id);
    assert.ok(response.success, `${command}: ${response.message}`);
    return response;
  };
  return { adapter, waitFor, send, request };
}

describe("debug adapter with the built-in assembler", { skip: skipReason }, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "g850basm-"));
  const program = path.join(folder, "letters.asm");
  fs.writeFileSync(program, SOURCE);
  const lines = SOURCE.split("\n");
  const lineOf = (text: string): number => lines.findIndex(l => l.includes(text)) + 1;
  after(() => fs.rmSync(folder, { recursive: true, force: true }));

  it("assembles in the machine, then stops at the lines of the numbered source", async () => {
    const { adapter, waitFor, send, request } = connect();
    try {
      await request("initialize", { adapterID: "pc-g850", linesStartAt1: true });
      const launch = send("launch", { program, mode: "basic", stopOnEntry: true, assembler: "builtin" });
      const bp = await request("setBreakpoints", { source: { path: program }, breakpoints: [{ line: lineOf("90 LD (WORK)") }] });
      assert.equal(bp.body.breakpoints[0].verified, true);
      await request("configurationDone");
      const done = await waitFor(m => m.type === "response" && m.request_seq === launch);
      assert.ok(done.success, done.message);
      const entry = await waitFor(m => m.event === "stopped");
      assert.equal(entry.body.reason, "entry");
      let trace = await request("stackTrace", { threadId: 1 });
      assert.equal(trace.body.stackFrames[0].name, "START");
      assert.equal(trace.body.stackFrames[0].line, lineOf("30START:"));
      await request("next", { threadId: 1 });
      await waitFor(m => m.event === "stopped");
      trace = await request("stackTrace", { threadId: 1 });
      assert.equal(trace.body.stackFrames[0].line, lineOf("40 LD HL"));
      await request("continue", { threadId: 1 });
      const hit = await waitFor(m => m.event === "stopped");
      assert.equal(hit.body.reason, "breakpoint");
      trace = await request("stackTrace", { threadId: 1 });
      assert.equal(trace.body.stackFrames[0].line, lineOf("90 LD (WORK)"));
      // H + E + L + L + O = 372: 74h in A.
      assert.match((await request("evaluate", { expression: "A", context: "watch" })).body.result, /^74h/);
      const symbols = await request("variables", { variablesReference: 2 });
      assert.ok(symbols.body.variables.some((v: { name: string }) => v.name === "MSGE"));
      assert.match((await request("evaluate", { expression: "MSGE-MSG", context: "watch" })).body.result, /（5）/);
      // What the console said: the machine assembled it, into g850asm's bytes.
      const said: string[] = [];
      for (let m; (m = await waitFor(x => x.event === "output", 100).catch(() => undefined));) said.push(m.body.output);
      assert.ok(said.some(s => /complete !/.test(s)), said.join(""));
      assert.ok(said.some(s => /g850asm（--syntax builtin）と同じ|same as g850asm/.test(s)), said.join(""));
      await request("terminate", {});
      await waitFor(m => m.event === "terminated");
    } finally { adapter.dispose(); }
  });

  it("fails the launch with the machine's mistakes at the lines of the file", async () => {
    const bad = path.join(folder, "bad.asm");
    fs.writeFileSync(bad, "10 ORG 0100H\n20START: LD A,FOO\n30 ADD B\n40 RET\n");
    let reported: ReadonlyArray<{ file: string; line: number; message: string }> = [];
    const { adapter, waitFor, send, request } = connect(issues => { if (issues.length > 0) reported = issues; });
    try {
      await request("initialize", { adapterID: "pc-g850", linesStartAt1: true });
      const launch = send("launch", { program: bad, assembler: "builtin" });
      await request("configurationDone");
      const done = await waitFor(m => m.type === "response" && m.request_seq === launch);
      assert.equal(done.success, false);
      assert.match(done.message ?? "", /UNDEFINED SYMBOL/);
      assert.deepEqual(reported.map(i => [path.basename(i.file), i.line]), [["bad.asm", 2], ["bad.asm", 3]]);
      assert.match(reported[1].message, /^FORMAT ERROR \(3\)/);
    } finally { adapter.dispose(); }
  });
});
