// C programs built with z88dk's zcc: the map read for lines and variables, zcc's messages read as mistakes, and
// the debug adapter on a C program (lines, steps, variables), with sccz80 and with sdcc. z88dk is not part of this
// repository: the tests are skipped without zcc (G850_ZCC, else PATH), and those that run the emulator without it
// too (places.ts). What is checked is what the C program below does.
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, before, describe, it } from "node:test";
import { installVscode, Msg } from "./fakeVscode";
import { core, repo, rom, server, skipReason } from "./places";
import { buildCSync, cProgram, findZcc, zccIssues, zccTemp } from "../c/zcc";
import { parseType, readDebugInfo, typeName, whereOf } from "../c/debugInfo";
import { cFrames } from "../c/values";
import { templates } from "../project/templates";
import { setLanguage } from "../l10n";

// The settings are read when they are asked for: a test changes them here.
const settings: Record<string, unknown> = { "pcG850.corePath": core, "pcG850.romPath": rom, "pcG850.serverPath": server, "pcG850.openPanelOnDebug": false, "pcG850.speed": 0 };
installVscode(settings);

const found = findZcc();
const zcc = found && fs.existsSync(found) ? found : undefined;
const noZcc = zcc ? false : "z88dk's zcc not found (G850_ZCC or PATH)";

const SOURCE = [
  "/* Adds up a table with a function. */",
  "struct point {",
  "    int x;",
  "    char tag;",
  "    long big;",
  "};",
  "",
  "int total;",
  "unsigned char table[4] = {1, 2, 3, 4};",
  "struct point spot = {3, 'P', 70000};",
  "char *name = \"G850\";",
  "",
  "int add(int a, int b)",
  "{",
  "    int c;",
  "    c = a + b;",
  "    return c;",
  "}",
  "",
  "int main(void)",
  "{",
  "    int i;",
  "    for (i = 0; i < 4; i++) {",
  "        total = add(total, table[i]);",
  "    }",
  "    spot.x = total;",
  "    return 0;",
  "}",
  ""
].join("\n");
const lines = SOURCE.split("\n");
const sample = path.join(repo, "Samples", "C", "sum.c");
const lineOf = (text: string): number => lines.findIndex(l => l.includes(text)) + 1;

describe("C: zcc's output read", () => {
  it("reads its messages as mistakes, the types of CDB records, and where symbols come from", () => {
    const issues = zccIssues([
      "bad.c:6:5: error: Missing token, expecting ; got t",
      "bad.c:7:28: fatal error: Unknown symbol: undefined_name",
      "bad.c:4: warning 154: converting integral to pointer without a cast",
      "from type 'const-int literal'",
      "link.c::main::0::1:3: error: undefined symbol: _nothere",
      "  ^---- _nothere",
      "Compilation aborted"
    ].join("\n"), path.join(os.tmpdir(), "nothere", "bad.c"));
    assert.deepEqual(issues.map(i => [path.basename(i.file), i.line, i.column, i.severity, i.message.split("\n")[0]]), [
      ["bad.c", 6, 5, "error", "Missing token, expecting ; got t"],
      ["bad.c", 7, 28, "error", "Unknown symbol: undefined_name"],
      ["bad.c", 4, 1, "warning", "converting integral to pointer without a cast"],
      ["link.c", 3, 1, "error", "undefined symbol: _nothere"]
    ]);
    assert.match(issues[2].message, /from type/);
    assert.equal(typeName(parseType("{6}DA3x,SI:S")), "int[3]");
    assert.equal(typeName(parseType("{2}DG,STpoint:S")), "struct point *");
    assert.equal(typeName(parseType("{1}SC:U")), "unsigned char");
    assert.equal(typeName(parseType("{4}SL:S")), "long");
    assert.deepEqual(whereOf("prog.c::add::1::1:10"), { file: "prog.c", func: "add", line: 10, level: 1, block: 1 });
    assert.deepEqual(whereOf("C:\\temp\\zcc1.i:0"), { file: "C:\\temp\\zcc1.i", func: undefined, line: 0, level: undefined, block: undefined });
  });

  it("shows the locals of the blocks the CPU is in, of a name two blocks have the inner one's, and an sdcc static local its own address", () => {
    // A map as zcc -m -debug writes it (the names of __CDBINFO__ escaped), made smaller.
    const escape = (s: string): string => s.replace(/[^A-Za-z0-9]/g, c => "_" + c.charCodeAt(0).toString(16).padStart(2, "0"));
    const record = (r: string): string => `__CDBINFO__${escape(r)} = $0001 ; const, public, , prog_c, code_compiler, prog.c::main::1::6:28`;
    const symbol = (name: string, at: number, section: string, where: string): string => `${name} = $${at.toString(16).toUpperCase().padStart(4, "0")} ; addr, public, , prog_c, ${section}, ${where}`;
    const map = [
      symbol("_blocks", 0x100, "code_compiler", "prog.c:8"), symbol("_tick", 0x140, "code_compiler", "prog.c:30"), symbol("_loop", 0x160, "code_compiler", "prog.c:40"),
      symbol("_spill", 0x180, "code_compiler", "prog.c:50"), symbol("_main", 0x1a0, "code_compiler", "prog.c:60"),
      symbol("_count", 0x0e82, "data_compiler", "prog.c:2"), symbol("_tick_count_10000_7", 0x0ef1, "data_compiler", "prog.c:31"),
      symbol("_tick_s_30000_11", 0x0ef3, "bss_compiler", "prog.c:33"), symbol("_tick_s_30000_13", 0x0ef5, "bss_compiler", "prog.c:35"),
      symbol("__C_LINE_9_x", 0x100, "code_compiler", "prog.c::blocks::1::2:9"),
      symbol("__C_LINE_13_x", 0x110, "code_compiler", "prog.c::blocks::2::3:13"),
      symbol("__C_LINE_16_x", 0x118, "code_compiler", "prog.c::blocks::1::2:16"),
      symbol("__C_LINE_20_x", 0x120, "code_compiler", "prog.c::blocks::2::4:20"),
      symbol("__C_LINE_22_x", 0x130, "code_compiler", "prog.c::blocks::1::2:22"),
      symbol("__C_LINE_33_x", 0x144, "code_compiler", "prog.c::tick::30000::11:33"),
      symbol("__C_LINE_35_x", 0x150, "code_compiler", "prog.c::tick::30000::13:35"),
      // for (int i ...) { int t ... }: the for's line is in the outer block, i's block has no line of its own.
      symbol("__C_LINE_41_x", 0x160, "code_compiler", "prog.c::loop::1::2:41"),
      symbol("__C_LINE_42_x", 0x168, "code_compiler", "prog.c::loop::3::4:42"),
      symbol("__C_LINE_44_x", 0x170, "code_compiler", "prog.c::loop::1::2:44"),
      symbol("__C_LINE_51_x", 0x180, "code_compiler", "prog.c::spill::10000::9:51"),
      symbol("__C_LINE_52_x", 0x188, "code_compiler", "prog.c::spill::20000::10:52"),
      record("S:Lprog.c.blocks$r$1_0$2({2}SI:S),B,1,-2"),
      record("S:Lprog.c.blocks$x$2_0$3({2}SI:S),B,1,-4"),
      record("S:Lprog.c.blocks$x$2_0$4({2}SI:S),B,1,-8"),
      record("S:Lprog.c.blocks$y$2_0$4({4}SL:S),B,1,-6"),
      record("S:G$count$0_0$0({2}SI:S),E,0,0"),
      record("S:Lprog.c.tick$count$1_0$1({2}SI:S),E,0,0"),
      record("S:Lprog.c.tick$s$3_0$11({2}SI:S),E,0,0"),
      record("S:Lprog.c.tick$s$3_0$13({2}SI:S),E,0,0"),
      record("S:Lprog.c.loop$i$2_0$3({2}SI:S),B,1,-4"),
      record("S:Lprog.c.loop$t$3_0$4({2}SI:S),B,1,-6"),
      record("S:Lprog.c.spill$a$1_0$9({2}SI:S),B,1,-2"),
      record("S:Lprog.c.spill$sloc0$0_1$0({2}SI:S),B,1,-2"),
      record("S:Lprog.c.spill$x$2_0$10({2}SI:S),B,1,-2")
    ].join("\n");
    const info = readDebugInfo(map, { source: path.join(os.tmpdir(), "prog.c"), origin: 0x100, binary: new Uint8Array(0xc0) });
    const seen = (func: string, at: number): string[] => info.localsAt(info.functionNamed(func)!, at)
      .map(v => `${v.name}${v.place.kind === "frame" ? v.place.offset : v.place.kind === "memory" ? "@" + v.place.address.toString(16) : ":" + v.place.kind}`);
    assert.deepEqual(seen("blocks", 0x120), ["r-2", "x-8", "y-6"]);
    // A variable of a block the CPU is not in is not shown (or written), even when no other block has its name.
    assert.deepEqual(seen("blocks", 0x110), ["r-2", "x-4"]);
    assert.deepEqual(seen("blocks", 0x118), ["r-2"]);
    assert.deepEqual(seen("blocks", 0x130), ["r-2"]);
    assert.deepEqual(seen("tick", 0x140), ["count@ef1"]);
    // sdcc's static locals of one name in two blocks: each its own (_tick_s_30000_11, _tick_s_30000_13).
    assert.deepEqual(seen("tick", 0x144), ["count@ef1", "s@ef3"]);
    assert.deepEqual(seen("tick", 0x150), ["count@ef1", "s@ef5"]);
    assert.deepEqual(seen("loop", 0x160), ["i-4"]);
    assert.deepEqual(seen("loop", 0x168), ["i-4", "t-6"]);
    assert.deepEqual(seen("loop", 0x170), []);
    // In a function with spill locations, sdcc's places of the inner blocks' variables are off: not shown as places.
    assert.deepEqual(seen("spill", 0x188), ["a-2", "x:none"]);
    assert.deepEqual(info.global("count")?.place, { kind: "memory", address: 0x0e82 });
  });

  it("builds in a folder of ASCII when the system's temporary folder is not (z88dk cannot open files there)", { skip: process.platform !== "win32" && "Windows" }, () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "g850temp-"));
    try {
      assert.equal(zccTemp({ ProgramData: base }, "C:\\Users\\x\\Temp"), "C:\\Users\\x\\Temp\\pc-g850-c");
      assert.equal(zccTemp({ ProgramData: base }, "C:\\Users\\山田\\AppData\\Local\\Temp"), path.join(base, "pc-g850-c"));
      assert.equal(zccTemp({ ProgramData: path.join(base, "日本"), PUBLIC: base }, "C:\\Users\\山田\\Temp"), path.join(base, "pc-g850-c"));
    } finally { fs.rmSync(base, { recursive: true, force: true }); }
  });

  it("takes the name of a C variable for the variable, not for a label of z88dk's library of that name", () => {
    const symbol = (name: string, at: number, scope: string, section: string, where: string): string => `${name} = $${at.toString(16).toUpperCase().padStart(4, "0")} ; addr, ${scope}, , ${section === "code_crt0" ? "g800_crt0" : "prog_c"}, ${section}, ${where}`;
    const map = [
      symbol("start", 0x200, "local", "code_crt0", "C:\\z88dk\\lib\\target\\g800\\classic\\g800_crt0.asm:40"),
      symbol("end", 0x204, "local", "code_crt0", "C:\\z88dk\\lib\\target\\g800\\classic\\g800_crt0.asm:50"),
      symbol("_main", 0x210, "public", "code_compiler", "prog.c:6"),
      symbol("_start", 0x1200, "public", "data_compiler", "prog.c:3"), symbol("_end", 0x1202, "public", "bss_compiler", "prog.c:4"),
      symbol("_Score", 0x1204, "public", "bss_compiler", "prog.c:5"), symbol("_score", 0x1206, "public", "bss_compiler", "prog.c:5")
    ].join("\n");
    const hex = ":1002000000000000000000000000000000000000EE\n:10021000C900000000000000000000000000000015\n:00000001FF\n";
    const program = cProgram(path.join(os.tmpdir(), "prog.c"), hex, map);
    assert.deepEqual(["start", "END", "main", "Score", "score", "_start"].map(n => program.resolve(n)), [0x1200, 0x1202, 0x210, 0x1204, 0x1206, 0x1200]);
  });

  it("counts the variables of a function with no frame from the SP its call left, not from the SP now", async () => {
    const symbol = (name: string, at: number, where: string): string => `${name} = $${at.toString(16).toUpperCase().padStart(4, "0")} ; addr, public, , prog_c, code_compiler, ${where}`;
    const map = [symbol("_lmul", 0x100, "prog.c:15"), symbol("_main", 0x120, "prog.c:22"), symbol("__C_LINE_18_x", 0x110, "prog.c::lmul::1::2:18"), symbol("__C_LINE_23_x", 0x124, "prog.c::main::1::4:23")].join("\n");
    const info = readDebugInfo(map, { source: path.join(os.tmpdir(), "prog.c"), origin: 0x100, binary: new Uint8Array(0x40) });
    assert.equal(info.functionNamed("lmul")?.frame, "none");
    // lmul at 110h has pushed 8 bytes of arguments for a call; main called it from 124h with the return address at 7F00h.
    const frames = await cFrames(info, [0x110, 0x124], { SP: 0x7ef8, IX: 0 }, async () => Buffer.alloc(2), [0x7f00, 0x7f10]);
    assert.deepEqual(frames.map(f => f?.base), [0x7efe, 0x7f0e]);
  });
});

describe("C: built with zcc", { skip: noZcc }, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "g850c-"));
  const program = path.join(folder, "prog.c");
  fs.writeFileSync(program, SOURCE);
  after(() => fs.rmSync(folder, { recursive: true, force: true }));

  for (const compiler of ["sccz80", "sdcc"]) {
    it(`gives the lines, functions and variables with -debug (${compiler})`, () => {
      const options = ["-clib=g850b", "-pragma-define:CRT_ORG_CODE=0x200", "-pragma-define:REGISTER_SP=0x200", ...(compiler === "sdcc" ? ["-compiler=sdcc"] : [])];
      const build = buildCSync(program, { zcc, debug: true, options });
      assert.ok(build.ok, build.output);
      const c = build.program!.c!;
      assert.deepEqual(c.functions.map(f => f.name), ["add", "main"]);
      // sdcc makes a frame (IX) only when a function needs one.
      assert.ok(compiler === "sdcc" ? ["ix", "none"].includes(c.functions[0].frame) : c.functions[0].frame === "fp", c.functions[0].frame);
      const shown = new Set(c.lines.map(l => l.line));
      for (const text of ["c = a + b;", "return c;", "total = add(", "spot.x = total;"]) assert.ok(shown.has(lineOf(text)), `${text}: ${[...shown]}`);
      // The headers of z88dk are not the program's.
      assert.ok(c.lines.every(l => l.file === path.resolve(program)));
      assert.deepEqual(c.globals.map(g => `${g.name}: ${typeName(g.type)}`), ["name: " + (compiler === "sdcc" ? "unsigned char *" : "char *"), "spot: struct point", "table: unsigned char[4]", "total: int"]);
      assert.deepEqual(c.functions[0].locals.map(v => v.name), ["a", "b", "c"]);
      assert.equal(build.program!.entry(), 0x200);
      assert.equal(Number(build.program!.symbols.get("TOTAL")), (c.global("total")!.place as { address: number }).address);
    });
  }

  it("builds the template of a new C program, in both languages", () => {
    for (const language of ["en", "ja"]) {
      setLanguage(language);
      const file = templates().find(t => t.id === "c")!.files("tmpl")[0];
      const at = path.join(folder, file.name);
      fs.writeFileSync(at, file.content);
      const build = buildCSync(at, { zcc, debug: true });
      assert.ok(build.ok, build.output);
      assert.equal(build.program!.entry(), 0x200);
      assert.deepEqual(build.program!.c!.functions.map(f => f.name), ["sum", "main"]);
    }
    setLanguage("ja");
  });

  it("tells its mistakes with the file and the line", () => {
    const bad = path.join(folder, "bad.c");
    fs.writeFileSync(bad, "int main(void)\n{\n    int x = 1\n    return y;\n}\n");
    const build = buildCSync(bad, { zcc });
    assert.equal(build.ok, false);
    const errors = build.issues.filter(i => i.severity === "error");
    assert.ok(errors.length > 0, build.output);
    assert.ok(errors.every(i => i.file === bad && i.line >= 3 && i.line <= 5), JSON.stringify(errors));
  });
});

describe("C: the debug adapter", { skip: noZcc || skipReason }, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "g850cdap-"));
  const program = path.join(folder, "prog.c");
  fs.writeFileSync(program, SOURCE);
  let adapter: { handleMessage(m: unknown): void; onDidSendMessage: (l: (m: unknown) => void) => unknown; dispose(): void } | undefined;
  let received: Msg[] = [];
  let seq = 1;
  let waiters: Array<{ match: (m: Msg) => boolean; resolve: (m: Msg) => void }> = [];
  const reported: Array<{ file: string; issues: unknown[] }> = [];

  const waitFor = (match: (m: Msg) => boolean, timeout = 60000): Promise<Msg> => {
    const index = received.findIndex(match);
    if (index >= 0) return Promise.resolve(received.splice(index, 1)[0]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timed out waiting")), timeout);
      waiters.push({ match, resolve: m => { clearTimeout(timer); resolve(m); } });
    });
  };
  const send = (command: string, args: unknown = {}): number => { const id = seq++; adapter!.handleMessage({ seq: id, type: "request", command, arguments: args }); return id; };
  const request = async (command: string, args: unknown = {}): Promise<Msg> => {
    const id = send(command, args);
    const response = await waitFor(m => m.type === "response" && m.request_seq === id);
    assert.ok(response.success, `${command}: ${response.message}`);
    return response;
  };
  const stopped = () => waitFor(m => m.type === "event" && m.event === "stopped");
  const start = (): void => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { G850DebugAdapter } = require("../debug/adapter") as typeof import("../debug/adapter.js");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { MachineHub } = require("../emu/hub") as typeof import("../emu/hub.js");
    adapter?.dispose();
    received = []; waiters = [];
    const made = new G850DebugAdapter({} as never, new MachineHub() as never, path.resolve(__dirname, "..", ".."), () => undefined, (file, issues) => reported.push({ file, issues: [...issues] })) as unknown as NonNullable<typeof adapter>;
    adapter = made;
    made.onDidSendMessage(m => {
      const msg = m as Msg;
      const w = waiters.findIndex(x => x.match(msg));
      if (w >= 0) waiters.splice(w, 1)[0].resolve(msg); else received.push(msg);
    });
  };
  /** The top frame: function and line. */
  const where = async (): Promise<[string, number]> => {
    const trace = await request("stackTrace", { threadId: 1 });
    return [trace.body.stackFrames[0].name, trace.body.stackFrames[0].line];
  };
  const variables = async (frameId: number, scope: number): Promise<Record<string, string>> => {
    const scopes = await request("scopes", { frameId });
    const list = await request("variables", { variablesReference: scopes.body.scopes[scope].variablesReference });
    return Object.fromEntries(list.body.variables.map((v: { name: string; value: string }) => [v.name, v.value]));
  };
  const evaluate = async (expression: string, frameId = 1): Promise<string> => (await request("evaluate", { expression, context: "watch", frameId })).body.result;
  const launch = async (args: Record<string, unknown>, breakpoints: number[], file = program): Promise<void> => {
    start();
    await request("initialize", { adapterID: "pc-g850", linesStartAt1: true });
    await waitFor(m => m.event === "initialized");
    send("launch", { program: file, mode: "basic", ...args });
    const bp = await request("setBreakpoints", { source: { path: file }, breakpoints: breakpoints.map(line => ({ line })) });
    for (const b of bp.body.breakpoints) assert.equal(b.verified, true, JSON.stringify(b));
    await request("configurationDone");
    const launched = await waitFor(m => m.type === "response" && m.command === "launch");
    assert.ok(launched.success, launched.message);
  };
  before(() => { process.env.G850_ZCC = zcc; });
  after(() => { adapter?.dispose(); fs.rmSync(folder, { recursive: true, force: true }); });

  it("stops on main, on a line, steps a line at a time and shows the variables (sccz80)", async () => {
    await launch({ stopOnEntry: true }, [lineOf("return c;")]);
    const entry = await stopped();
    assert.equal(entry.body.reason, "entry");
    assert.deepEqual((await where())[0], "main");

    await request("continue", { threadId: 1 });
    assert.equal((await stopped()).body.reason, "breakpoint");
    assert.deepEqual(await where(), ["add", lineOf("return c;")]);
    const trace = await request("stackTrace", { threadId: 1 });
    assert.deepEqual([trace.body.stackFrames[1].name, trace.body.stackFrames[1].line], ["main", lineOf("total = add(")]);
    assert.equal(trace.body.stackFrames[1].source.path, path.resolve(program));
    // The first time round: add(0, 1).
    assert.deepEqual(await variables(1, 0), { a: "0", b: "1", c: "1" });
    assert.equal((await variables(2, 0)).i, "0");
    const globals = await variables(1, 1);
    assert.equal(globals.total, "0");
    assert.equal(globals.table, "[1 '\\x01', 2 '\\x02', 3 '\\x03', 4 '\\x04']");
    assert.equal(globals.spot, "{x: 3, tag: 80 'P', big: 70000}");
    assert.match(globals.name, /^0x[0-9A-F]{4} "G850"$/);
    assert.equal(await evaluate("table[2]"), "3 '\\x03'");
    assert.equal(await evaluate("spot.big"), "70000");
    assert.equal(await evaluate("*name"), "71 'G'");
    assert.equal(await evaluate("i", 2), "0");

    // Out of add to the next line of main; over the call of add (main stays); into add.
    await request("setBreakpoints", { source: { path: program }, breakpoints: [] });
    await request("next", { threadId: 1 });
    assert.equal((await stopped()).body.reason, "step");
    let [func, line] = await where();
    assert.equal(func, "main");
    assert.ok(line > lineOf("total = add(") || line === lineOf("for (i = 0"), String(line));
    for (let i = 0; i < 6 && (await where())[1] !== lineOf("total = add("); i++) { await request("next", { threadId: 1 }); await stopped(); }
    assert.deepEqual(await where(), ["main", lineOf("total = add(")]);
    assert.equal((await variables(1, 0)).i, "1");
    await request("stepIn", { threadId: 1 });
    await stopped();
    [func, line] = await where();
    assert.equal(func, "add");
    assert.ok(line <= lineOf("c = a + b;"), String(line));
    // On its first line, before its frame is made: a and b are there already.
    assert.deepEqual([(await variables(1, 0)).a, (await variables(1, 0)).b], ["1", "2"]);
    await request("stepOut", { threadId: 1 });
    await stopped();
    assert.equal((await where())[0], "main");
    assert.equal(await evaluate("total"), "3");
    // As the Variables view does: the list is read, then a variable of it set.
    const ref = (await request("scopes", { frameId: 1 })).body.scopes[1].variablesReference;
    await request("variables", { variablesReference: ref });
    assert.equal((await request("setVariable", { variablesReference: ref, name: "total", value: "100" })).body.value, "100");
    assert.equal(await evaluate("total"), "100");

    // To the end: 100 + 3 + 4 = 107 in spot.x, then BASIC again.
    await request("continue", { threadId: 1 });
    await new Promise(resolve => setTimeout(resolve, 1500));
    await request("pause", { threadId: 1 });
    await stopped();
    assert.equal(await evaluate("spot.x"), "107");
    await request("disconnect");
  });

  it("shows what sdcc keeps in registers as not available", async () => {
    const options = ["-clib=g850b", "-compiler=sdcc", "-pragma-define:CRT_ORG_CODE=0x200", "-pragma-define:REGISTER_SP=0x200"];
    settings["pcG850.c.options"] = options;
    try {
      await launch({}, [lineOf("return c;")]);
      assert.equal((await stopped()).body.reason, "breakpoint");
      assert.deepEqual(await where(), ["add", lineOf("return c;")]);
      const locals = await variables(1, 0);
      assert.deepEqual([locals.a, locals.b], ["0", "1"]);
      assert.match(locals.c, /見られない/);
      // The next line is the function's closing brace (its RET); the one after it, in main.
      await request("next", { threadId: 1 });
      await stopped();
      assert.deepEqual(await where(), ["add", lineOf("return c;") + 1]);
      await request("next", { threadId: 1 });
      await stopped();
      assert.equal((await where())[0], "main");
      await request("disconnect");
    } finally {
      delete settings["pcG850.c.options"];
    }
  });

  it("steps over and into printf as one line (the sample sum.c)", { skip: fs.existsSync(sample) ? false : "no Samples/C/sum.c" }, async () => {
    const text = fs.readFileSync(sample, "utf8").split("\n");
    const at = (part: string): number => text.findIndex(l => l.includes(part)) + 1;
    await launch({}, [at("answer.square =")], sample);
    assert.equal((await stopped()).body.reason, "breakpoint");
    assert.deepEqual(await where(), ["main", at("answer.square =")]);
    assert.equal(await evaluate("answer.sum"), "14");
    assert.equal(await evaluate("total"), "14");
    await request("next", { threadId: 1 });
    await stopped();
    assert.deepEqual(await where(), ["main", at("printf(\"SUM=")]);
    // printf has no lines of C: a step in runs through it to the next line.
    await request("stepIn", { threadId: 1 });
    assert.equal((await stopped()).body.reason, "step");
    assert.deepEqual(await where(), ["main", at("printf(\"SQUARE=")]);
    await request("next", { threadId: 1 });
    await stopped();
    assert.deepEqual(await where(), ["main", at("return 0;")]);
    assert.equal(await evaluate("answer"), "{sum: 14, largest: 5 '\\x05', square: 196}");
    await request("disconnect");
  });

  it("does not start a program with mistakes, and tells them", async () => {
    const bad = path.join(folder, "bad.c");
    fs.writeFileSync(bad, "int main(void)\n{\n    return nothere;\n}\n");
    start();
    await request("initialize", { adapterID: "pc-g850", linesStartAt1: true });
    const id = send("launch", { program: bad, mode: "basic" });
    await request("configurationDone");
    const launched = await waitFor(m => m.type === "response" && m.request_seq === id);
    assert.equal(launched.success, false);
    assert.match(launched.message ?? "", /C のビルドでエラー/);
    const told = reported.find(r => r.file === bad);
    assert.ok(told && told.issues.some(i => (i as { line: number }).line === 3), JSON.stringify(reported));
  });
});
