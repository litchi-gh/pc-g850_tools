// Running a program of the built-in C (.c judged for it, src/c/builtin.ts) from F5 or "Run in the Emulator": the
// files #included go on the RAM disk, the file into TEXT, and the C menu's G compiles and runs it (src/emu/builtinC.ts).
// It only runs: the built-in C's lines cannot be stopped at from outside, so breakpoints and steps are not offered.
// A compile's mistake goes to the Problems at its file and line; how a run ended goes to the Debug Console.
import * as path from "node:path";
import * as vscode from "vscode";
import { buildBuiltinProgram, BuiltinIssue, CScreenState } from "../c/builtin";
import { BuiltinCSession, placeText } from "../emu/builtinC";
import { EmulatorClient } from "../emu/client";
import { cCompilerFor, documentReader, machineConfig } from "../emu/config";
import { MachineHub } from "../emu/hub";
import { startMachine } from "../emu/prepare";
import { L } from "../l10n";

export interface BuiltinCLaunchArguments {
  program: string;
  /** "builtin" here (or "auto" and judged so). */
  compiler?: string;
  rom?: string;
  state?: string;
  speed?: number;
  noDebug?: boolean;
}

type Message = { seq: number; type: string; command?: string; arguments?: any; event?: string; body?: unknown; request_seq?: number };

const THREAD = 1;

export class BuiltinCDebugAdapter implements vscode.DebugAdapter {
  private readonly sent = new vscode.EventEmitter<vscode.DebugProtocolMessage>();
  readonly onDidSendMessage = this.sent.event;
  private seq = 1;
  private client?: EmulatorClient;
  private session?: BuiltinCSession;
  private args?: BuiltinCLaunchArguments;
  private configured: Promise<void>;
  private setConfigured!: () => void;
  private ended = false;
  private watcher?: NodeJS.Timeout;
  private lastState?: CScreenState;

  /** @param report Shows mistakes in the Problems (an empty list clears them). */
  constructor(private readonly hub: MachineHub, private readonly extensionPath: string, private readonly showPanel: () => void, private readonly report?: (issues: readonly BuiltinIssue[]) => void) {
    this.configured = new Promise(resolve => { this.setConfigured = resolve; });
  }

  handleMessage(message: vscode.DebugProtocolMessage): void {
    const m = message as Message;
    if (m.type !== "request" || !m.command) return;
    void this.dispatch(m).catch(error => this.respond(m, false, undefined, error instanceof Error ? error.message : String(error)));
  }
  private send(message: Omit<Message, "seq">): void { this.sent.fire({ ...message, seq: this.seq++ } as vscode.DebugProtocolMessage); }
  private respond(request: Message, success = true, body?: unknown, message?: string): void {
    this.send({ type: "response", request_seq: request.seq, command: request.command, success, body, ...(message ? { message } : {}) } as Omit<Message, "seq">);
  }
  private event(event: string, body?: unknown): void { this.send({ type: "event", event, body }); }
  private log(text: string, category = "console"): void { this.event("output", { category, output: text.endsWith("\n") ? text : text + "\n" }); }
  private get speed(): number { return this.args?.speed ?? vscode.workspace.getConfiguration("pcG850").get<number>("speed", 1); }
  private get machine(): EmulatorClient {
    if (!this.client?.alive) throw new Error(L("マシンが動いていません。", "The machine is not running."));
    return this.client;
  }

  private async dispatch(request: Message): Promise<void> {
    const a = request.arguments ?? {};
    switch (request.command) {
      case "initialize":
        this.respond(request, true, { supportsConfigurationDoneRequest: true, supportsTerminateRequest: true });
        this.event("initialized");
        return;
      case "launch": return this.launch(request, a as BuiltinCLaunchArguments);
      case "configurationDone": this.setConfigured(); this.respond(request); return;
      case "setBreakpoints":
        this.respond(request, true, { breakpoints: (a.breakpoints ?? []).map((b: { line: number }) => ({ verified: false, line: b.line, message: L("本体の C ではブレークポイントは使えません（実行だけです）。", "Breakpoints are not available for the built-in C (it only runs).") })) });
        return;
      case "setExceptionBreakpoints": this.respond(request, true, { breakpoints: [] }); return;
      case "threads": this.respond(request, true, { threads: [{ id: THREAD, name: L("本体の C", "Built-in C") }] }); return;
      case "stackTrace":
        this.respond(request, true, { stackFrames: [{ id: 1, name: L("本体の C（行は分かりません）", "Built-in C (the line is not known)"), line: 0, column: 0, presentationHint: "subtle" }], totalFrames: 1 });
        return;
      case "scopes": this.respond(request, true, { scopes: [] }); return;
      case "variables": this.respond(request, true, { variables: [] }); return;
      case "continue":
        this.respond(request, true, { allThreadsContinued: true });
        await this.machine.continue(this.speed);
        return;
      case "pause":
        this.respond(request);
        await this.machine.pause();
        return;
      case "next": case "stepIn": case "stepOut": case "stepBack":
        this.respond(request, false, undefined, L("本体の C ではステップ実行はできません。", "Stepping is not available for the built-in C."));
        return;
      case "terminate":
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

  private async launch(request: Message, args: BuiltinCLaunchArguments): Promise<void> {
    this.args = args;
    try {
      if (!args.program) throw new Error(L("launch.json の program に C のファイルを指定してください。", "Set program in launch.json to a C file."));
      const file = path.resolve(args.program);
      const uri = vscode.Uri.file(file);
      const choice = cCompilerFor(file, args.compiler);
      this.log(L(`${path.basename(file)} を本体内蔵の C で実行します（${choice.reason}）。実行だけで、ブレークポイントやステップは使えません。`, `Running ${path.basename(file)} with the built-in C (${choice.reason}). It only runs: no breakpoints or steps.`));
      const { program, issues } = buildBuiltinProgram(file, documentReader());
      this.report?.(issues);
      for (const i of issues) this.log(`${placeText(i)}: ${i.message}`, i.severity === "error" ? "stderr" : "console");
      if (!program) throw new Error(L(`本体の C に入れられない所が ${issues.filter(i => i.severity === "error").length} 件あります（問題とデバッグコンソールを見てください）。`, `${issues.filter(i => i.severity === "error").length} thing(s) cannot go into the built-in C (see the Problems and the Debug Console).`));
      const client = await startMachine(machineConfig(this.extensionPath, uri, { rom: args.rom, state: args.state }), text => this.log(text));
      if (this.ended) { client.dispose(); return; }
      this.client = client;
      client.on("stopped", () => this.event("stopped", { reason: "pause", threadId: THREAD, allThreadsStopped: true }));
      client.on("continued", () => this.event("continued", { threadId: THREAD, allThreadsContinued: true }));
      client.on("exit", () => this.end(true));
      client.on("log", (text: string) => this.log(text, "stderr"));
      const session = await BuiltinCSession.load(client, program, text => this.log(text));
      if (this.ended) return;
      this.session = session;
      this.hub.attach({ client, label: L(`実行: ${path.basename(file)}`, `Running: ${path.basename(file)}`), debugging: true });
      if (vscode.workspace.getConfiguration("pcG850").get<boolean>("openPanelOnDebug", true)) this.showPanel();

      await this.configured;
      this.respond(request);
      const mistake = await session.compileAndRun(text => this.log(text));
      if (mistake) {
        this.report?.([...issues, { file: mistake.where.file, line: mistake.where.line, column: 1, severity: "error", message: L(`${mistake.message}（本体の C、TEXT の ${mistake.line} 行）`, `${mistake.message} (built-in C, line ${mistake.line} of TEXT)`) }]);
        this.log(L(`コンパイルのエラー: ${placeText(mistake.where)}: ${mistake.message}（TEXT の ${mistake.line} 行）`, `Compile error: ${placeText(mistake.where)}: ${mistake.message} (line ${mistake.line} of TEXT)`), "important");
        this.lastState = "compileError";
      }
      await client.continue(this.speed);
      this.watch();
    } catch (error) {
      this.respond(request, false, undefined, error instanceof Error ? error.message : String(error));
      this.end(true);
    }
  }

  /** Tells, once, how a run ended (*EXIT, an error while running) or a mistake shown later (G pressed again in the panel). */
  private watch(): void {
    this.watcher = setInterval(() => void (async () => {
      const session = this.session, client = this.client;
      if (!session || !client?.alive || this.ended) return;
      const now = await session.look();
      if (now.screen.state === this.lastState) return;
      this.lastState = now.screen.state;
      if (now.screen.state === "ended" || now.screen.state === "runtimeError") this.log(L(`${now.screen.state === "ended" ? "終わりました" : "実行中のエラー"}: ${session.describe(now.screen, now.where)}`, `${now.screen.state === "ended" ? "Ended" : "Error while running"}: ${session.describe(now.screen, now.where)}`), now.screen.state === "ended" ? "console" : "stderr");
      else if (now.screen.state === "compileError") this.log(L(`コンパイルのエラー: ${session.describe(now.screen, now.where)}`, `Compile error: ${session.describe(now.screen, now.where)}`), "stderr");
    })().catch(() => undefined), 500);
  }

  private end(notify: boolean): void {
    if (this.ended) return;
    this.ended = true;
    if (this.watcher) clearInterval(this.watcher);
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

/** Whether a debug configuration runs a C file with the built-in C ("compiler", the setting pcG850.c.compiler, the source). */
export function isBuiltinCProgram(configuration: { readonly [key: string]: unknown }): boolean {
  const program = configuration.program;
  if (typeof program !== "string" || !/\.c$/i.test(program)) return false;
  return cCompilerFor(path.resolve(program), typeof configuration.compiler === "string" ? configuration.compiler : undefined).compiler === "builtin";
}
