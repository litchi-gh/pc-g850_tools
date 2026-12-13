// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/debug/adapter.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The debugger for PC-G850 assembly: a Debug Adapter Protocol implementation that
// runs inside the extension and drives g850dbg through EmulatorClient.
import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import { AsmHost } from "../asm/assembler";
import { typeName } from "../c/debugInfo";
import { CFrame, cFrames, CValue, CValues, valueOf } from "../c/values";
import { buildC, C_FILE, CIssue, issueLines, missingZccFor } from "../c/zcc";
import { bitsOf, evaluateExpression, FLAGS, hexAndDecimal, readTarget, REGISTER_BITS, REGISTER_LIST, registerValue, setRegister, Target, targetOf, writeLabel, writeTarget, writeTyped } from "../emu/asmValues";
import { EmulatorClient, Stopped } from "../emu/client";
import { assemblerOptions, cCompilerFor, cOptions, isSdasSource, machineConfig, sdasOptions, usesBuiltinAssembler } from "../emu/config";
import { buildSdas, missingSdas, sdasIssueLines } from "../asm/sdas";
import { MachineHub } from "../emu/hub";
import { machineOfFiles } from "../emu/machineGuess";
import { basicCall, loadProgram, startMachine } from "../emu/prepare";
import { HEX_FILE, hex4, parseNumber, Program } from "../emu/program";
import { assembleProgram } from "../emu/builtinAsm";
import type { BuiltinIssue } from "../c/builtin";
import { L } from "../l10n";

export interface LaunchArguments {
  /** The assembly source to build and run (or a C file, built with z88dk's zcc). */
  program: string;
  /** Where to start: a label or an address (default: START, MAIN, or the first byte). */
  entry?: string;
  /** "basic": type CALL at BASIC's prompt (the routine returns to BASIC with RET). "direct": jump there with a return address pushed. */
  mode?: "basic" | "direct";
  /** Registers set before a "direct" call. */
  registers?: Record<string, number | string>;
  /** Memory written before starting: address (label, expression or number) → bytes or text. */
  memory?: Record<string, number[] | string>;
  stopOnEntry?: boolean;
  /** Stop when a "direct" routine returns (otherwise it is reported and the machine goes on). */
  stopOnReturn?: boolean;
  rom?: string;
  /** A state file of the PC-G850 emulator (*.g850state) to start from. */
  state?: string;
  /** 1 = real time, 0 = as fast as it goes. */
  speed?: number;
  noDebug?: boolean;
  /** For a C file: "z88dk", "builtin" (src/debug/builtinCAdapter.ts runs it) or "auto" (pcG850.c.compiler, else the source). */
  compiler?: string;
  /** For an assembly source: "auto" (pcG850.asm.syntax, else judged from the source), "builtin" or "g850asm". */
  syntax?: string;
  /** For an assembly source: "builtin" assembles it with the machine's own assembler (src/emu/builtinAsm.ts), "g850asm" writes g850asm's bytes (pcG850.asm.assembler). */
  assembler?: string;
}

type Message = { seq: number; type: string; command?: string; arguments?: any; event?: string; body?: unknown; request_seq?: number };

const THREAD = 1;
const REGISTERS = 1, SYMBOLS = 2;

const fileHost: AsmHost = {
  readText: f => { try { return fs.readFileSync(f, "utf8"); } catch { return undefined; } },
  readBinary: f => { try { return fs.readFileSync(f); } catch { return undefined; } }
};

const hexWidth = (n: number, width: number): string => n.toString(16).toUpperCase().padStart(width, "0") + "h";
const reference = (address: number): string => "0x" + (address & 0xffff).toString(16).toUpperCase().padStart(4, "0");

export class G850DebugAdapter implements vscode.DebugAdapter {
  private readonly sent = new vscode.EventEmitter<vscode.DebugProtocolMessage>();
  readonly onDidSendMessage = this.sent.event;
  private seq = 1;
  private client?: EmulatorClient;
  private program?: Program;
  private args?: LaunchArguments;
  private programReady: Promise<Program | undefined>;
  private setProgram!: (p: Program | undefined) => void;
  private configured: Promise<void>;
  private setConfigured!: () => void;
  private readonly sourceBreakpoints = new Map<string, number[]>();
  private instructionBreakpoints: number[] = [];
  private stepping = false;
  private entryBreakpoint?: number;
  private ended = false;
  // A C program: a step goes to the next line of C (the line breakpoints of the functions it may stop in, and
  // how deep the call stack is), the variables are read with their types.
  private cStep?: { kind: "next" | "in" | "out"; depth: number; targets: ReadonlySet<number>; back?: { address: number; sp: number } };
  private cValues?: CValues;
  private cFrameCache?: Promise<Array<CFrame | undefined>>;
  private readonly references = new Map<number, (id: number) => Promise<unknown[]>>();
  private readonly referenceValues = new Map<number, Map<string, CValue>>();
  private nextReference = 100;

  /** @param report Shows a C build's mistakes (VS Code's Problems). */
  constructor(private readonly session: vscode.DebugSession, private readonly hub: MachineHub, private readonly extensionPath: string, private readonly showPanel: () => void, private readonly report?: (file: string, issues: readonly CIssue[], source?: string) => void,
    private readonly reportMachine?: (issues: readonly BuiltinIssue[]) => void) {
    this.programReady = new Promise(resolve => { this.setProgram = resolve; });
    this.configured = new Promise(resolve => { this.setConfigured = resolve; });
  }

  // ---- Plumbing ----

  handleMessage(message: vscode.DebugProtocolMessage): void {
    const m = message as Message;
    if (m.type !== "request" || !m.command) return;
    void this.dispatch(m).catch(error => this.respond(m, false, undefined, error instanceof Error ? error.message : String(error)));
  }

  private send(message: Omit<Message, "seq">): void {
    this.sent.fire({ ...message, seq: this.seq++ } as vscode.DebugProtocolMessage);
  }
  private respond(request: Message, success = true, body?: unknown, message?: string): void {
    this.send({ type: "response", request_seq: request.seq, command: request.command, success, body, ...(message ? { message } : {}) } as Omit<Message, "seq">);
  }
  private event(event: string, body?: unknown): void {
    this.send({ type: "event", event, body });
  }
  private log(text: string, category: "console" | "stdout" | "stderr" | "important" = "console"): void {
    this.event("output", { category, output: text.endsWith("\n") ? text : text + "\n" });
  }

  private get machine(): EmulatorClient {
    if (!this.client?.alive) throw new Error(L("マシンが動いていません。", "The machine is not running."));
    return this.client;
  }

  // ---- Requests ----

  private async dispatch(request: Message): Promise<void> {
    const a = request.arguments ?? {};
    switch (request.command) {
      case "initialize":
        this.respond(request, true, {
          supportsConfigurationDoneRequest: true,
          supportsSetVariable: true,
          supportsSetExpression: true,
          supportsEvaluateForHovers: true,
          supportsReadMemoryRequest: true,
          supportsWriteMemoryRequest: true,
          supportsDisassembleRequest: true,
          supportsInstructionBreakpoints: true,
          supportsSteppingGranularity: true,
          supportsTerminateRequest: true,
          supportsValueFormattingOptions: false
        });
        this.event("initialized");
        return;
      case "launch": return this.launch(request, a as LaunchArguments);
      case "configurationDone": this.setConfigured(); this.respond(request); return;
      case "setBreakpoints": return this.setBreakpoints(request, a);
      case "setInstructionBreakpoints": {
        this.instructionBreakpoints = (a.breakpoints ?? []).map((b: { instructionReference: string; offset?: number }) => (Number(b.instructionReference) + (b.offset ?? 0)) & 0xffff);
        await this.applyBreakpoints();
        this.respond(request, true, { breakpoints: this.instructionBreakpoints.map(() => ({ verified: true })) });
        return;
      }
      case "setExceptionBreakpoints": this.respond(request, true, { breakpoints: [] }); return;
      case "threads": this.respond(request, true, { threads: [{ id: THREAD, name: "Z80" }] }); return;
      case "stackTrace": return this.stackTrace(request, a);
      case "scopes":
        if (this.program?.c) return this.cScopes(request, a.frameId);
        this.respond(request, true, {
          scopes: [
            { name: L("レジスタ", "Registers"), variablesReference: REGISTERS, presentationHint: "registers", expensive: false },
            { name: L("シンボル", "Symbols"), variablesReference: SYMBOLS, expensive: false }
          ]
        });
        return;
      case "variables": return this.variables(request, a.variablesReference);
      case "setVariable": return this.setVariable(request, a);
      case "setExpression": {
        const c = this.program?.c && this.cValues ? await this.cValues.evaluate(String(a.expression ?? ""), (await this.cFrameList())[(a.frameId ?? 1) - 1]) : undefined;
        if (c) {
          const { address, bytes } = await this.cValues!.encode(c, String(a.value ?? ""));
          await this.machine.write(address, bytes);
          this.respond(request, true, { value: await this.cValues!.text(c) });
          this.event("invalidated", { areas: ["variables", "stacks"] });
          return;
        }
        const value = await this.setTarget(String(a.expression ?? ""), String(a.value ?? ""));
        this.respond(request, true, { value });
        this.event("invalidated", { areas: ["variables", "stacks"] });
        return;
      }
      case "evaluate": return this.evaluate(request, a.expression, a.context, a.frameId);
      case "readMemory": {
        const address = (Number(a.memoryReference) + (a.offset ?? 0)) & 0xffff;
        const count = Math.max(0, Math.min(a.count ?? 0, 0x10000 - address));
        const data = await this.machine.read(address, count);
        this.respond(request, true, { address: reference(address), data: data.toString("base64"), unreadableBytes: (a.count ?? 0) - count });
        return;
      }
      case "writeMemory": {
        const address = (Number(a.memoryReference) + (a.offset ?? 0)) & 0xffff;
        const data = Buffer.from(a.data ?? "", "base64");
        await this.machine.write(address, data);
        this.respond(request, true, { bytesWritten: data.length });
        this.event("invalidated", { areas: ["variables", "stacks"] });
        return;
      }
      case "disassemble": return this.disassemble(request, a);
      case "continue":
        this.respond(request, true, { allThreadsContinued: true });
        this.stepping = false;
        this.forget();
        await this.machine.continue();
        return;
      case "next":
      case "stepIn":
      case "stepOut":
        this.respond(request);
        this.forget();
        // A C program goes a line of C at a time; in the disassembly (and in assembly) an instruction.
        if (this.program?.c?.hasLines && a.granularity !== "instruction") { await this.stepC(request.command === "next" ? "next" : request.command === "stepIn" ? "in" : "out"); return; }
        this.stepping = true;
        if (request.command === "next") await this.machine.stepOver();
        else if (request.command === "stepIn") await this.machine.step();
        else await this.machine.stepOut();
        return;
      case "pause": this.respond(request); await this.machine.pause(); return;
      case "terminate":
        // VS Code waits for the event: without it the session stayed until stopped again.
        this.respond(request);
        this.end(true);
        return;
      case "disconnect":
        this.end(false);
        this.respond(request);
        return;
      default:
        this.respond(request, false, undefined, L(`${request.command} には対応していません。`, `${request.command} is not supported.`));
    }
  }

  private async launch(request: Message, args: LaunchArguments): Promise<void> {
    this.args = args;
    let program: Program | undefined, machineAsm = false;
    try {
      if (!args.program) throw new Error(L("launch.json の program に実行するファイル（.asm、.bas、.c）を指定してください。", "Set program in launch.json to the file to run (.asm, .bas, .c)."));
      const file = path.resolve(args.program);
      const uri = vscode.Uri.file(file);
      if (C_FILE.test(file)) program = await this.buildC(file, uri, !args.noDebug);
      else {
        // The text as it is in the editor, saved or not.
        const document = await vscode.workspace.openTextDocument(uri);
        // The machine's own assembler reads the built-in assembler's syntax; its mistakes are what it shows (below).
        machineAsm = !HEX_FILE.test(file) && usesBuiltinAssembler(file, args.assembler);
        const settings = assemblerOptions(uri);
        // A source for SDCC's sdasz80 is built with it (and linked with sdldz80): its listing gives the lines.
        if (HEX_FILE.test(file)) program = Program.fromHex(file, document.getText());
        else if (!machineAsm && isSdasSource(file, document.getText(), args.syntax)) program = await this.buildSdas(file, uri, document);
        else program = Program.build(file, document.getText(), { host: fileHost, ...settings, syntax: machineAsm ? "builtin" : args.syntax ?? settings.syntax });
        if (machineAsm) this.reportMachine?.([]);
        if (program.errors.length > 0 && !machineAsm) {
          for (const e of program.errors) this.log(e, "stderr");
          throw new Error(L(`アセンブルでエラーが ${program.errors.length} 件ありました（デバッグコンソールを見てください）。`, `Assembly found ${program.errors.length} error(s) (see the Debug Console).`));
        }
      }
      const entry = program.entry(args.entry);
      this.log(L(`${path.basename(file)}: ${hex4(program.origin)}〜${hex4(program.end - 1)}（${program.binary.length} バイト）、開始 ${hex4(entry)}${program.symbolFor(entry) ? " " + program.symbolFor(entry) : ""}`,
        `${path.basename(file)}: ${hex4(program.origin)}-${hex4(program.end - 1)} (${program.binary.length} bytes), start ${hex4(entry)}${program.symbolFor(entry) ? " " + program.symbolFor(entry) : ""}`));
      this.setProgram(program);
      this.program = program;

      // Without "rom", the machine the INCLUDE tells (e200.inc, g815.inc) picks the ROM.
      const config = machineConfig(this.extensionPath, uri, { rom: args.rom, state: args.state, machine: args.rom ? undefined : machineOfFiles(program.inputFiles) });
      const client = await startMachine(config, text => this.log(text));
      // Ended while it was starting: nothing else will stop it.
      if (this.ended) { client.dispose(); return; }
      this.client = client;
      if (program.c) this.cValues = new CValues(program.c, (at, n) => this.machine.read(at, n));
      client.on("stopped", (stop: Stopped) => void this.onStopped(stop));
      client.on("continued", () => this.event("continued", { threadId: THREAD, allThreadsContinued: true }));
      client.on("exit", () => this.end(true));
      client.on("log", (text: string) => this.log(text, "stderr"));
      if (machineAsm) {
        await assembleProgram(client, program, program.source ?? "", text => this.log(text), issues => this.reportMachine?.(issues));
        if (program.errors.length > 0) {
          for (const e of program.errors) this.log(e, "stderr");
          throw new Error(L(`本体のアセンブラは通りましたが、g850asm（--syntax builtin）がエラーを ${program.errors.length} 件出しました（デバッグコンソールを見てください）。`, `The built-in assembler took it, but g850asm (--syntax builtin) found ${program.errors.length} error(s) (see the Debug Console).`));
        }
      } else await loadProgram(client, program, text => this.log(text));
      for (const [where, data] of Object.entries(args.memory ?? {})) {
        const address = parseNumber(where) ?? program.resolve(where);
        await client.write(address, Uint8Array.from(typeof data === "string" ? [...data].map(c => c.charCodeAt(0) & 0xff) : data));
      }
      if (this.ended) return;
      this.hub.attach({ client, label: L(`デバッグ: ${path.basename(file)}`, `Debugging: ${path.basename(file)}`), debugging: true, program, changed: () => this.event("invalidated", { areas: ["variables", "stacks"] }) });
      if (vscode.workspace.getConfiguration("pcG850").get<boolean>("openPanelOnDebug", true)) this.showPanel();

      await this.configured;
      // A C program stops on the first line of main (what comes before is z88dk's start-up).
      if (args.stopOnEntry && !args.noDebug) this.entryBreakpoint = program.c && args.entry === undefined ? program.c.firstLine("main") ?? entry : entry;
      await this.applyBreakpoints();
      this.respond(request);

      const speed = args.speed ?? vscode.workspace.getConfiguration("pcG850").get<number>("speed", 1);
      this.args.speed = speed;
      if ((args.mode ?? "basic") === "basic") {
        const mode = await client.mode();
        if (!mode.run) this.log(L("BASIC の RUN モードではないため CALL を打てません。パネルで BASIC キーを押してから CALL してください。", "BASIC is not in RUN mode, so CALL cannot be typed. Press the BASIC key in the panel, then CALL."), "important");
        else {
          await client.tap("CLS");
          // Typed now; it runs in real time from the ENTER on.
          await client.typeAndRun(basicCall(entry), client.info!.cpuHz / 50);
          await client.type("\n");
          this.log(L(`BASIC で ${basicCall(entry)} を実行します（RET で BASIC に戻ります）。`, `Running ${basicCall(entry)} in BASIC (RET returns to BASIC).`));
        }
      } else {
        await client.call(entry);
        for (const [name, v] of Object.entries(args.registers ?? {})) {
          const value = typeof v === "number" ? v : parseNumber(v) ?? program.resolve(v);
          const key = name.toUpperCase();
          if (key in FLAGS) { const f = (await client.registers()).F; await client.setRegister("F", value ? f | FLAGS[key] : f & ~FLAGS[key]); }
          else await setRegister(client, key, value);
        }
        this.log(L(`${hex4(entry)} を直接呼び出します（${args.stopOnReturn ? "RET で戻ると止まります" : "RET で戻ります"}）。`, `Calling ${hex4(entry)} directly (${args.stopOnReturn ? "it stops when RET returns" : "RET returns"}).`));
      }
      await client.continue(speed);
    } catch (error) {
      // Breakpoint requests waiting for the program get their answer (a second resolve does nothing).
      this.setProgram(this.program);
      this.respond(request, false, undefined, error instanceof Error ? error.message : String(error));
      this.end(true);
    }
  }

  private async onStopped(stop: Stopped): Promise<void> {
    this.forget();
    if (this.cStep) {
      const step = this.cStep;
      if (stop.reason === "breakpoint") {
        // A line of the step's functions, deep enough in the call stack; or a breakpoint of the user's.
        const depth = (await this.machine.callstack()).length;
        if (step.back && stop.pc === step.back.address && (await this.machine.registers()).SP === step.back.sp) {
          // The function has returned: from here on the next line of the one that called it (a new call of
          // the function, as deep as it was, is not where the step ends).
          step.back = undefined;
          step.kind = "next";
          step.depth = depth;
        }
        const done = step.targets.has(stop.pc) && (step.kind === "in" || (step.kind === "next" ? depth <= step.depth : depth < step.depth));
        const own = this.userBreakpoints().has(stop.pc);
        if (!done && !own) { await this.applyBreakpoints(); await this.machine.continue(); return; }
        this.cStep = undefined;
        await this.applyBreakpoints();
        this.event("stopped", { reason: done ? "step" : "breakpoint", threadId: THREAD, allThreadsStopped: true });
        return;
      }
      this.cStep = undefined;
      await this.applyBreakpoints();
    }
    if (stop.reason === "return") {
      const r = stop.registers!;
      this.log(L("ルーチンから戻りました", "The routine returned") + `: A=${hexWidth(r.A, 2)} BC=${hexWidth(r.BC, 4)} DE=${hexWidth(r.DE, 4)} HL=${hexWidth(r.HL, 4)} CY=${r.F & 1} Z=${(r.F >> 6) & 1}`, "important");
      // A step ends somewhere, here too.
      if (!this.args?.stopOnReturn && !this.stepping) { await this.machine.continue(); return; }
      this.stepping = false;
      this.event("stopped", { reason: "step", description: L("ルーチンから戻りました", "The routine returned"), threadId: THREAD, allThreadsStopped: true });
      return;
    }
    this.stepping = false;
    let reason: string = stop.reason;
    if (stop.reason === "breakpoint" && this.entryBreakpoint === stop.pc) {
      reason = "entry";
      this.entryBreakpoint = undefined;
      await this.applyBreakpoints();
    }
    if (this.args?.noDebug && stop.reason === "breakpoint") { await this.machine.continue(); return; }
    this.event("stopped", { reason, threadId: THREAD, allThreadsStopped: true });
  }

  private userBreakpoints(): Set<number> {
    return new Set(this.args?.noDebug ? [] : [...[...this.sourceBreakpoints.values()].flat(), ...this.instructionBreakpoints]);
  }

  private async applyBreakpoints(): Promise<void> {
    if (!this.client?.alive) return;
    const all = [...this.userBreakpoints()];
    if (this.entryBreakpoint !== undefined) all.push(this.entryBreakpoint);
    // While a step of C goes on, the lines it may end at too.
    if (this.cStep) all.push(...this.cStep.targets, ...(this.cStep.back ? [this.cStep.back.address] : []));
    await this.client.breakpoints([...new Set(all)]);
  }

  // ---- C ----

  /** Builds a C file with zcc (pcG850.c.*); its mistakes go to the Problems and the Debug Console. */
  private async buildC(file: string, uri: vscode.Uri, debug: boolean): Promise<Program> {
    const { zcc, options } = cOptions(uri);
    if (!zcc) throw new Error(missingZccFor(cCompilerFor(file, this.args?.compiler).reason));
    this.log(L(`z88dk の zcc でビルドします${debug ? "（-debug）" : ""}…`, `Building with z88dk's zcc${debug ? " (-debug)" : ""}...`));
    const build = await buildC(file, { zcc, options, debug });
    if (build.command) this.log(`> ${build.command}`);
    if (build.output.trim()) this.log(build.output.trimEnd(), build.ok ? "console" : "stderr");
    this.report?.(file, build.issues);
    const errors = issueLines(build.issues);
    if (!build.ok || !build.program) throw new Error(L(`C のビルドでエラーが ${Math.max(1, errors.length)} 件ありました（問題とデバッグコンソールを見てください）。`, `The C build found ${Math.max(1, errors.length)} error(s) (see the Problems and the Debug Console).`));
    const c = build.program.c;
    this.log(L(`できた Intel HEX: ${build.ihx}`, `The Intel HEX made: ${build.ihx}`));
    if (debug && !c?.hasLines) this.log(L("map に C の行がありません。C の行では止まれません（-debug が効いていません）。", "The map has no lines of C: it cannot stop on lines of C (-debug did not take)."), "important");
    return build.program;
  }

  // ---- sdasz80 ----

  /** Builds a source with SDCC's sdasz80 and sdldz80 (pcG850.sdas.*); their mistakes go to the Problems and the Debug Console. */
  private async buildSdas(file: string, uri: vscode.Uri, document: vscode.TextDocument): Promise<Program> {
    const s = sdasOptions(uri);
    if (!s.sdcc) throw new Error(missingSdas());
    // sdasz80 reads the file: what the editor has is saved first.
    if (document.isDirty) await document.save();
    this.log(L("SDCC の sdasz80 で組み、sdldz80 でつなぎます…", "Assembling with SDCC's sdasz80 and linking with sdldz80..."));
    const build = await buildSdas(file, s);
    if (build.command) for (const c of build.command.split("\n")) this.log(`> ${c}`);
    const said = build.output.split(/\r?\n/).filter(l => l.trim() && !/^ASlink >>/.test(l)).join("\n");
    if (said.trim()) this.log(said, build.ok ? "console" : "stderr");
    this.report?.(file, build.issues, "sdasz80");
    const errors = sdasIssueLines(build.issues);
    if (!build.ok || !build.program) throw new Error(L(`sdasz80 で組むとエラーが ${Math.max(1, errors.length)} 件ありました（問題とデバッグコンソールを見てください）。`, `sdasz80 found ${Math.max(1, errors.length)} error(s) (see the Problems and the Debug Console).`));
    this.log(L(`できた Intel HEX: ${build.ihx}`, `The Intel HEX made: ${build.ihx}`));
    return build.program;
  }

  /** What was read at the last stop is read again at the next. */
  private forget(): void {
    this.cFrameCache = undefined;
    this.references.clear();
    this.referenceValues.clear();
  }

  /** Steps to a line of C: the next one of this function or a caller (next), any (in), a caller's (out). */
  private async stepC(kind: "next" | "in" | "out"): Promise<void> {
    const c = this.program!.c!;
    const registers = await this.machine.registers();
    const frames = await this.machine.callstack();
    let targets: number[];
    if (kind === "in") targets = c.lineAddresses();
    else {
      // The functions on the call stack (what the CPU is in, for next; the callers): a function called from
      // the line is not among them, and runs through without stopping (unless it is one of them, called again).
      const callers = frames.map(f => c.functionAt(f.site)?.name).filter((n): n is string => !!n);
      const here = c.functionAt(registers.PC)?.name;
      targets = c.lineAddresses(new Set(kind === "next" && here ? [here, ...callers] : callers));
    }
    // Where the function the CPU is in returns to (RET takes the address at the SP of its call).
    const top = frames.at(-1);
    const back = kind !== "in" && top ? { address: (await this.machine.read(top.sp, 2)).readUInt16LE(0), sp: (top.sp + 2) & 0xffff } : undefined;
    this.cStep = { kind, depth: frames.length, targets: new Set(targets), back };
    await this.applyBreakpoints();
    await this.machine.continue();
  }

  /** The C frames of the call stack (as stackTrace has them), with where their variables are. */
  private cFrameList(): Promise<Array<CFrame | undefined>> {
    this.cFrameCache ??= (async () => {
      const registers = await this.machine.registers();
      const frames = await this.machine.callstack();
      // The function at PC was gone into by the newest call, the one at each call site by the call before it.
      const entries = [...frames.map(f => f.sp).reverse()];
      return cFrames(this.program!.c!, [registers.PC, ...frames.map(f => f.site).reverse()], registers, (at, n) => this.machine.read(at, n), entries);
    })();
    return this.cFrameCache;
  }

  private reference(make: (id: number) => Promise<unknown[]>): number {
    const id = this.nextReference++;
    this.references.set(id, make);
    return id;
  }

  private async cScopes(request: Message, frameId: number): Promise<void> {
    const frame = (await this.cFrameList())[(frameId ?? 1) - 1];
    const scopes: unknown[] = [];
    if (frame) scopes.push({ name: L(`ローカル（${frame.func.name}）`, `Locals (${frame.func.name})`), presentationHint: "locals", expensive: false, variablesReference: this.reference(id => this.cList(frame.locals.map(v => [v.name, valueOf(v, frame)] as const), id)) });
    const c = this.program!.c!;
    scopes.push({ name: L("グローバル", "Globals"), expensive: false, variablesReference: this.reference(id => this.cList(c.globals.map(v => [v.name, valueOf(v)] as const), id)) });
    scopes.push({ name: L("レジスタ", "Registers"), variablesReference: REGISTERS, presentationHint: "registers", expensive: false });
    this.respond(request, true, { scopes });
  }

  /** Variables (or elements, members) for the Variables view; their values kept for setVariable. */
  private async cList(items: ReadonlyArray<readonly [string, CValue]>, id?: number): Promise<unknown[]> {
    const out: unknown[] = [];
    const values = new Map<string, CValue>();
    for (const [name, value] of items) { out.push(await this.cVariable(name, value)); values.set(name, value); }
    if (id !== undefined) this.referenceValues.set(id, values);
    return out;
  }

  private async cVariable(name: string, value: CValue): Promise<{ name: string; value: string; type: string; variablesReference: number; memoryReference?: string }> {
    const values = this.cValues!;
    let text: string;
    try { text = await values.text(value); } catch (error) { text = error instanceof Error ? error.message : String(error); }
    const open = values.hasChildren(value);
    return {
      name, value: text, type: typeName(value.type),
      variablesReference: open ? this.reference(async id => this.cList((await values.children(value)).map(c => [c.name, c.value] as const), id)) : 0,
      ...(value.kind === "memory" ? { memoryReference: reference(value.address) } : {})
    };
  }

  private async setBreakpoints(request: Message, a: { source: { path?: string }; breakpoints?: Array<{ line: number }> }): Promise<void> {
    const program = await this.programReady;
    const file = a.source.path ?? "";
    const result: unknown[] = [];
    const addresses: number[] = [];
    for (const bp of a.breakpoints ?? []) {
      const lines = program?.hasFile(file) ? program.codeAtOrAfter(file, bp.line - 1) : [];
      const line = lines[0];
      if (line) {
        // A file included twice has the line twice.
        addresses.push(...lines.map(l => l.address));
        result.push({ verified: true, line: line.line + 1, instructionReference: reference(line.address) });
      } else {
        result.push({ verified: false, line: bp.line, message: program?.hasFile(file) ? L("この行より後に命令がありません。", "No instruction at or after this line.") : L("デバッグ中のプログラムに含まれないファイルです。", "This file is not part of the program being debugged.") });
      }
    }
    this.sourceBreakpoints.set(path.resolve(file).toLowerCase(), addresses);
    await this.applyBreakpoints();
    this.respond(request, true, { breakpoints: result });
  }

  private frameName(address: number): string {
    // A C function by its name; z88dk's library by its labels (printf+12h).
    const func = this.program?.c?.functionAt(address);
    if (func) return func.name;
    const symbol = this.program?.symbolFor(address);
    if (symbol) return symbol;
    return address >= 0x8000 ? `ROM ${hex4(address)}` : hex4(address);
  }

  private source(address: number): { source?: unknown; line: number; column: number } {
    const line = this.program?.lineAt(address);
    if (!line || !line.code) return { line: 0, column: 0 };
    return { source: { name: path.basename(line.file), path: line.file }, line: line.line + 1, column: 1 };
  }

  private async stackTrace(request: Message, a: { startFrame?: number; levels?: number }): Promise<void> {
    const registers = await this.machine.registers();
    const frames = await this.machine.callstack();
    // The innermost first: where the CPU is, then each call site going outwards.
    const addresses = [registers.PC, ...frames.map(f => f.site).reverse()];
    const interrupts = [false, ...frames.map(f => f.interrupt).reverse()];
    const start = a.startFrame ?? 0;
    const count = a.levels ? Math.min(a.levels, addresses.length - start) : addresses.length - start;
    const stackFrames = addresses.slice(start, start + count).map((address, i) => {
      const index = start + i;
      const where = this.source(address);
      return {
        id: index + 1,
        name: this.frameName(address) + (interrupts[index] ? L("（割り込み）", " (interrupt)") : ""),
        ...where,
        instructionPointerReference: reference(address),
        presentationHint: where.source ? "normal" : "subtle"
      };
    });
    this.respond(request, true, { stackFrames, totalFrames: addresses.length });
  }

  private async variables(request: Message, ref: number): Promise<void> {
    const variables: unknown[] = [];
    const list = this.references.get(ref);
    if (list) {
      this.respond(request, true, { variables: await list(ref) });
      return;
    }
    if (ref === REGISTERS) {
      const r = await this.machine.registers();
      for (const name of REGISTER_LIST) {
        const value = registerValue(r, name), bits = REGISTER_BITS[name];
        variables.push({
          name, value: L(`${hexWidth(value, bits / 4)}（${value}）`, `${hexWidth(value, bits / 4)} (${value})`), variablesReference: 0,
          ...(bits === 16 ? { memoryReference: reference(value) } : {})
        });
      }
      for (const [name, bit] of Object.entries(FLAGS)) variables.push({ name, value: (r.F & bit) !== 0 ? "1" : "0", variablesReference: 0 });
      const readOnly = { attributes: ["readOnly"] };
      variables.push({ name: L("状態", "State"), value: [r.halt ? "HALT" : "", r.off ? L("電源 OFF", "power off") : "", `IFF1=${r.IFF1} IM=${r.IM}`, L(`ROM の頁 ${r.PAGE}`, `ROM page ${r.PAGE}`)].filter(Boolean).join(L("・", ", ")), variablesReference: 0, presentationHint: readOnly });
      variables.push({ name: L("サイクル", "Cycles"), value: String(r.cycles), variablesReference: 0, presentationHint: readOnly });
    } else if (ref === SYMBOLS && this.program) {
      const labels = new Set(this.program.labels.map(([name]) => name));
      for (const [name, address] of this.program.labels) {
        variables.push({ name, value: await this.labelBytes(address), variablesReference: 0, memoryReference: reference(address) });
      }
      for (const [name, value] of this.program.symbols) {
        if (labels.has(name)) continue;
        variables.push({ name, value: L(`${value}（${hexWidth(Number(BigInt.asUintN(16, value)), 2)}）`, `${value} (${hexWidth(Number(BigInt.asUintN(16, value)), 2)})`), variablesReference: 0, presentationHint: { kind: "property", attributes: ["constant", "readOnly"] } });
      }
    }
    this.respond(request, true, { variables });
  }

  /** Sets a register, flag, [..] or (..), and returns the value it then shows. */
  private async setTarget(name: string, typed: string): Promise<string> {
    const target = targetOf(name, await this.machine.registers(), this.program);
    if (!target) throw new Error(L(`${name} は書き換えられません。メモリは [${name}] と書きます。`, `${name} cannot be changed. Write [${name}] for the memory there.`));
    const value = await writeTyped(this.machine, target, typed, this.program);
    return bitsOf(target) === 1 ? String(value) : hexAndDecimal(value, bitsOf(target));
  }

  private async setVariable(request: Message, a: { variablesReference: number; name: string; value: string }): Promise<void> {
    let shown: string;
    if (a.variablesReference === REGISTERS && (a.name in REGISTER_BITS || a.name in FLAGS)) {
      const target: Target = a.name in FLAGS ? { kind: "flag", name: a.name } : { kind: "register", name: a.name };
      const value = await writeTarget(this.machine, target, a.value, this.program);
      shown = bitsOf(target) === 1 ? String(value) : hexAndDecimal(value, bitsOf(target));
    } else if (this.referenceValues.get(a.variablesReference)?.has(a.name)) {
      // A C variable: a number, 'c' or a pointer.
      const value = this.referenceValues.get(a.variablesReference)!.get(a.name)!;
      const { address, bytes } = await this.cValues!.encode(value, a.value);
      await this.machine.write(address, bytes);
      shown = await this.cValues!.text(value);
    } else if (a.variablesReference === SYMBOLS && this.program?.labels.some(([name]) => name === a.name)) {
      await writeLabel(this.machine, this.program, a.name, a.value);
      shown = await this.labelBytes(this.program.labels.find(([name]) => name === a.name)![1]);
    } else throw new Error(L(`${a.name} は書き換えられません。`, `${a.name} cannot be changed.`));
    this.respond(request, true, { value: shown });
    this.event("invalidated", { areas: ["variables", "stacks"] });
  }

  private async labelBytes(address: number): Promise<string> {
    const bytes = await this.machine.read(address, 4);
    return `${hex4(address)}h: ${[...bytes].map(b => hexWidth(b, 2).slice(0, 2)).join(" ")}`;
  }

  // A register or flag, [expr] or (expr) for memory (src/emu/asmValues.ts), or an
  // expression of registers, symbols and numbers.
  private async evaluate(request: Message, expression: string, context?: string, frameId?: number): Promise<void> {
    try {
      // A C program's variables first: name, a[i], s.x, p->x, *p, &x.
      if (this.program?.c && this.cValues && this.client?.alive && !this.client.running) {
        const frame = (await this.cFrameList())[(frameId ?? 1) - 1];
        const value = await this.cValues.evaluate(expression, frame);
        if (value) {
          const shown = await this.cVariable(expression.trim(), value);
          this.respond(request, true, { result: shown.value, type: shown.type, variablesReference: shown.variablesReference, ...(shown.memoryReference ? { memoryReference: shown.memoryReference } : {}) });
          return;
        }
      }
      const registers = this.client?.alive ? await this.machine.registers() : undefined;
      const target = registers ? targetOf(expression, registers, this.program) : undefined;
      if (registers && target) {
        const value = await readTarget(this.machine, target, registers);
        const at = target.kind === "memory" ? target.address : target.kind === "register" && bitsOf(target) === 16 ? value : undefined;
        this.respond(request, true, {
          result: bitsOf(target) === 1 ? String(value) : hexAndDecimal(value, bitsOf(target)), variablesReference: 0,
          ...(at === undefined ? {} : { memoryReference: reference(at) })
        });
        return;
      }
      const value = evaluateExpression(expression, registers, this.program);
      const n = Number(value);
      const isAddress = this.program?.labels.some(([name]) => name === expression.trim().toUpperCase());
      this.respond(request, true, { result: L(`${hexWidth(n < 0 ? n >>> 0 : n, 2)}（${value}）`, `${hexWidth(n < 0 ? n >>> 0 : n, 2)} (${value})`), variablesReference: 0, ...(isAddress ? { memoryReference: reference(n) } : {}) });
    } catch (error) {
      // A hover over a word that is no symbol says nothing.
      if (context === "hover") { this.respond(request, false); return; }
      throw error;
    }
  }

  private async disassemble(request: Message, a: { memoryReference: string; offset?: number; instructionOffset?: number; instructionCount: number }): Promise<void> {
    const base = (Number(a.memoryReference) + (a.offset ?? 0)) & 0xffff;
    const count = a.instructionCount;
    let offset = a.instructionOffset ?? 0;
    let lines;
    if (offset < 0) {
      const before = Math.min(-offset, 400);
      lines = await this.machine.disassemble(base, Math.max(1, count - before), before);
      // Fewer could be found going back: pad the front so the count is right.
      const found = lines.filter(l => l.address < base).length;
      offset = -found;
      const missing = before - found;
      const pad = Array.from({ length: missing }, (_, i) => ({ address: Math.max(0, base - (missing - i) - found), bytes: "", text: "??", target: null }));
      lines = [...pad, ...lines];
    } else {
      lines = (await this.machine.disassemble(base, count + offset)).slice(offset);
    }
    let lastFile: string | undefined;
    const instructions = lines.slice(0, count).map(l => {
      const line = this.program?.lineAt(l.address);
      const symbol = this.program?.labels.find(([, at]) => at === l.address)?.[0];
      const show = line && line.code && line.address === l.address;
      const location = show && line.file !== lastFile ? { location: { name: path.basename(line.file), path: line.file } } : {};
      if (show) lastFile = line.file;
      return {
        address: reference(l.address),
        instructionBytes: l.bytes.replace(/(..)(?!$)/g, "$1 "),
        instruction: l.text,
        ...(symbol ? { symbol } : {}),
        ...(show ? { ...location, line: line.line + 1 } : {}),
        ...(l.text === "??" ? { presentationHint: "invalid" } : {})
      };
    });
    while (instructions.length < count) instructions.push({ address: reference(base + instructions.length), instructionBytes: "", instruction: "??", presentationHint: "invalid" } as never);
    this.respond(request, true, { instructions });
  }

  private end(notify: boolean): void {
    if (this.ended) return;
    this.ended = true;
    if (this.client) {
      this.hub.detach(this.client);
      this.client.dispose();
    }
    if (notify) this.event("terminated");
  }

  dispose(): void {
    this.end(false);
    this.sent.dispose();
  }
}

/** Fills in a configuration for F5 on an assembly or BASIC file with no launch.json. */
export class G850ConfigurationProvider implements vscode.DebugConfigurationProvider {
  /** @param ensure Whether a machine can be started for a file (asks for what is missing). */
  constructor(private readonly ensure: (scope: vscode.Uri | undefined, rom?: string) => Promise<boolean> = async () => true) {}

  async resolveDebugConfigurationWithSubstitutedVariables(_folder: vscode.WorkspaceFolder | undefined, config: vscode.DebugConfiguration): Promise<vscode.DebugConfiguration | undefined> {
    const scope = typeof config.program === "string" && config.program ? vscode.Uri.file(config.program) : undefined;
    return await this.ensure(scope, typeof config.rom === "string" ? config.rom : undefined) ? config : undefined;
  }

  provideDebugConfigurations(): vscode.DebugConfiguration[] {
    return [{ type: "pc-g850", request: "launch", name: L("PC-G850: アセンブルして実行", "PC-G850: Assemble and run"), program: "${file}", mode: "basic", stopOnEntry: false }];
  }

  resolveDebugConfiguration(_folder: vscode.WorkspaceFolder | undefined, config: vscode.DebugConfiguration): vscode.DebugConfiguration | undefined {
    if (!config.type && !config.request && !config.name) {
      const editor = vscode.window.activeTextEditor;
      if (editor?.document.languageId === "pc-g850-basic") return { type: "pc-g850", request: "launch", name: L("PC-G850: BASIC を実行", "PC-G850: Run BASIC"), program: editor.document.uri.fsPath, stopOnEntry: false };
      // A C file is built with z88dk's zcc (pcG850.c.*).
      if (editor?.document.languageId === "c" && editor.document.uri.scheme === "file") return { type: "pc-g850", request: "launch", name: L("PC-G850: C をビルドして実行", "PC-G850: Build C and run"), program: editor.document.uri.fsPath, mode: "basic", stopOnEntry: false };
      if (editor?.document.languageId !== "pc-g850-asm") return config;
      return { type: "pc-g850", request: "launch", name: L("PC-G850: アセンブルして実行", "PC-G850: Assemble and run"), program: editor.document.uri.fsPath, mode: "basic", stopOnEntry: false };
    }
    if (!config.program) {
      const editor = vscode.window.activeTextEditor;
      if (editor?.document.languageId === "pc-g850-asm" || editor?.document.languageId === "pc-g850-basic" || editor?.document.languageId === "c") config.program = editor.document.uri.fsPath;
    }
    return config;
  }
}
