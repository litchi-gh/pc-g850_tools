// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/emu/client.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The connection to g850dbg (server/): one JSON object a line each way.
import { ChildProcess, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import * as readline from "node:readline";
import { isEnglish, L } from "../l10n";

/** The Z80's registers as g850dbg gives them (AF' and the others with their quote), and the CPU's state. */
export interface Registers {
  A: number; F: number; BC: number; DE: number; HL: number; IX: number; IY: number; SP: number; PC: number;
  "AF'": number; "BC'": number; "DE'": number; "HL'": number; I: number; R: number;
  IFF1: number; IM: number; HALT: number; PAGE: number;
  off: boolean; halt: boolean; cycles: number;
}

export interface Frame { site: number; target: number; sp: number; interrupt: boolean }
/** The LCD: width x height dots, eight to a byte, row by row (bit 7 the leftmost); the names of the symbols lit. */
/** `shades`: with an afterimage on (lcd()), 144 x height bytes, how dark each dot was since the frame before (0-255). */
export interface Screen { pixels: string; width: number; height: number; symbols: string[]; text?: string; shades?: string }
/** The LCD's afterimage: none, the share of time lit ("smooth"), or of the LCD's scans lit at ("real", the emulator 0.2.0 and later). */
export type LcdMode = "none" | "smooth" | "real";
/** "read": an instruction read a watched byte (address); the instruction has run, pc is after it. */
export interface Stopped { reason: "breakpoint" | "step" | "pause" | "return" | "read"; pc: number; registers?: Registers; address?: number }
export interface RunResult { reason: "return" | "breakpoint" | "timeout" | "idle" | "read"; cycles: number; pc: number; registers?: Registers; address?: number }
export interface Instruction { address: number; bytes: string; text: string; target?: number | null }
/** What g850dbg says of the machine: the family by its ROM (G850V/VS, G850/G850S, E200/E220, G802, G813, G815), the LCD, the key that brings BASIC. */
export interface MachineInfo { family: string; romKB: number; pages: number; cpuHz: number; width: number; height: number; basicKey: string; lcdModes?: LcdMode[] }

export interface ClientOptions {
  /** g850dbg.exe, or g850dbg.dll to be run by dotnet. */
  readonly server: string;
  /** g850core.dll of the PC-G850 emulator (with the debugger API). */
  readonly core: string;
}

type Pending = { resolve: (body: unknown) => void; reject: (error: Error) => void; cmd: string };

/**
 * Events: "frame" (Screen), "stopped" (Stopped), "continued", "exit" (code), "log" (text).
 */
export class EmulatorClient extends EventEmitter {
  private readonly process: ChildProcess;
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;
  private exited = false;
  private readonly ready: Promise<void>;
  info?: MachineInfo;
  /** The ROM file the machine was made with. */
  rom?: string;
  running = false;
  /** How fast it runs (1: as the real one, 0: as fast as it goes): the same for every window. */
  currentSpeed = 1;
  /** The end of what the server wrote to stderr: why it did not start. */
  private errors = "";

  constructor(options: ClientOptions) {
    super();
    const managed = /\.dll$/i.test(options.server);
    this.process = spawn(managed ? "dotnet" : options.server, [...(managed ? [options.server] : []), "--core", options.core, "--lang", isEnglish() ? "en" : "ja"], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    let readyResolve!: () => void, readyReject!: (e: Error) => void;
    this.ready = new Promise((resolve, reject) => { readyResolve = resolve; readyReject = reject; });
    // An unhandled rejection is not wanted when nobody awaited readiness.
    this.ready.catch(() => undefined);
    const lines = readline.createInterface({ input: this.process.stdout! });
    lines.on("line", line => {
      let message: { id?: number; ok?: boolean; body?: unknown; error?: string; event?: string };
      try { message = JSON.parse(line); } catch { this.emit("log", line); return; }
      if (message.event) {
        if (message.event === "ready") readyResolve();
        else if (message.event === "fatal") readyReject(new Error((message.body as { message: string }).message));
        else {
          if (message.event === "stopped") this.running = false;
          if (message.event === "continued") this.running = true;
          if (message.event === "output") this.emit("log", (message.body as { text?: string })?.text ?? "");
          else this.emit(message.event, message.body);
        }
        return;
      }
      const waiting = message.id === undefined ? undefined : this.pending.get(message.id);
      if (!waiting) return;
      this.pending.delete(message.id!);
      if (message.ok) waiting.resolve(message.body);
      else waiting.reject(new Error(message.error ?? L(`${waiting.cmd} に失敗しました。`, `${waiting.cmd} failed.`)));
    });
    this.process.stderr!.on("data", (data: Buffer) => { this.errors = (this.errors + data.toString("utf8")).slice(-2000); this.emit("log", data.toString("utf8")); });
    // The server is gone: "exit" answers what was waiting.
    this.process.stdin!.on("error", () => undefined);
    this.process.on("error", error => { readyReject(error); this.fail(error); });
    this.process.on("close", code => {
      const why = this.errors.trim();
      const error = new Error(L(`g850dbg が終了しました（${code}）。`, `g850dbg exited (${code}).`) + (why ? "\n" + why : ""));
      readyReject(error);
      this.running = false;
      this.fail(error);
      this.emit("exit", code);
    });
  }

  private fail(error: Error): void {
    this.exited = true;
    for (const p of this.pending.values()) p.reject(error);
    this.pending.clear();
  }

  get alive(): boolean { return !this.exited; }

  async request<T = unknown>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
    await this.ready;
    if (this.exited) throw new Error(L("g850dbg は終了しています。", "g850dbg has exited."));
    return new Promise<T>((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve: body => resolve(body as T), reject, cmd });
      this.process.stdin!.write(JSON.stringify({ id, cmd, args }) + "\n");
    });
  }

  async open(rom: string): Promise<MachineInfo> {
    this.info = await this.request<MachineInfo>("open", { rom });
    this.rom = rom;
    return this.info;
  }
  /** From a cold start (RAM cleared) to BASIC's RUN mode prompt. */
  boot(): Promise<{ run: boolean; pro: boolean; screen: string }> { return this.request("boot"); }
  registers(): Promise<Registers> { return this.request("registers"); }
  setRegister(name: string, value: number): Promise<Registers> { return this.request("setRegister", { name, value }); }
  async read(address: number, length: number): Promise<Buffer> {
    const body = await this.request<{ data: string }>("read", { address, length });
    return Buffer.from(body.data, "base64");
  }
  /** Writes RAM (0000h-7FFFh). */
  write(address: number, data: Uint8Array): Promise<void> { return this.request("write", { address, data: Buffer.from(data).toString("base64") }); }
  breakpoints(addresses: number[]): Promise<void> { return this.request("breakpoints", { addresses }); }
  callstack(): Promise<Frame[]> { return this.request("callstack"); }
  screen(): Promise<Screen> { return this.request("screen"); }
  /** Which shades the frames carry from now on (the panel draws the afterimage from them). */
  lcd(mode: LcdMode): Promise<{ mode: LcdMode; modes: LcdMode[] }> { return this.request("lcd", { mode }); }
  disassemble(address: number, count: number, before = 0): Promise<Instruction[]> { return this.request("disassemble", { address, count, before }); }
  /** The machine-code area of the monitor's USER: from 0100h (null while RAM is not set up). */
  area(): Promise<{ start: number; size: number } | null> { return this.request("area"); }
  /** Sizes the machine-code area with the monitor's USER, at BASIC's prompt. */
  reserve(size: number): Promise<{ start: number; size: number; screen: string }> { return this.request("reserve", { size }); }
  /** Gets a call of a routine ready (it returns with RET, to 0066h). */
  call(entry: number, registers?: Record<string, number>): Promise<{ returnAddress: number }> { return this.request("call", { entry, registers }); }
  run(cycles: number, options: { settle?: number; untilTyped?: boolean } = {}): Promise<RunResult> { return this.request("run", { cycles, ...options }); }
  continue(speed?: number): Promise<void> { if (speed !== undefined) this.currentSpeed = speed; return this.request("continue", speed === undefined ? {} : { speed }); }
  speed(speed: number): Promise<void> { this.currentSpeed = speed; return this.request("speed", { speed }); }
  pause(): Promise<void> { return this.request("pause"); }
  step(): Promise<void> { return this.request("step"); }
  stepOver(): Promise<void> { return this.request("stepOver"); }
  stepOut(): Promise<void> { return this.request("stepOut"); }
  type(text: string): Promise<{ skipped: string }> { return this.request("type", { text }); }
  /**
   * Types text as `type` does and runs, unpaced, until it is typed. On the 4 MHz models (PC-E220,
   * G815 ...) the ROM misses a key that comes right after another as g850dbg types them ("PRINT"
   * came out "PRNT"), so there the keys go one at a time, with 10 ms after each.
   */
  async typeAndRun(text: string, settle?: number): Promise<{ skipped: string }> {
    const hz = this.info?.cpuHz ?? 8000000;
    let skipped = "";
    if (hz > 4000000) skipped = (await this.type(text)).skipped;
    else for (const c of text) {
      skipped += (await this.type(c)).skipped;
      await this.run(hz * 2, { untilTyped: true, settle: hz / 100 });
    }
    await this.run(hz * 120, { untilTyped: true, settle: settle ?? hz / 20 });
    return { skipped };
  }
  /**
   * Types lines at the prompt as typeAndRun does, each after the one before has run: a key
   * pressed while BASIC is busy with a line is lost. The last line is not waited for.
   */
  async typeLines(text: string, settle?: number): Promise<{ skipped: string }> {
    const hz = this.info?.cpuHz ?? 8000000;
    const lines = text.split(/(?<=\n)/);
    let skipped = "";
    for (const [i, line] of lines.entries()) {
      skipped += (await this.typeAndRun(line, settle)).skipped;
      if (i < lines.length - 1) for (let spent = 0; spent < hz * 10 && (await this.mode()).busy;) spent += (await this.run(hz / 10)).cycles;
    }
    return { skipped };
  }
  tap(name: string): Promise<void> { return this.request("tap", { name }); }
  key(name: string, down: boolean): Promise<void> { return this.request("key", { name, down }); }
  releaseKeys(): Promise<void> { return this.request("releaseKeys"); }
  reset(clear = false): Promise<void> { return this.request("reset", { clear }); }
  async saveState(): Promise<string> { return (await this.request<{ data: string }>("state.save")).data; }
  loadState(data: string): Promise<void> { return this.request("state.load", { data }); }
  /** The machine has the RAM of the state (*.g850state) from then on. */
  async loadStateFile(file: string): Promise<MachineInfo> {
    this.info = await this.request<MachineInfo>("state.loadFile", { path: file });
    return this.info;
  }
  /**
   * BASIC's lamps: BUSY (a program running), RUN, PRO. On the PC-G850V, while a program PRINTs
   * past the bottom of the screen, no symbol at all is lit for most of the time (they come back
   * at the prompt): no lamp at all, with the power on, is a program running.
   */
  async mode(): Promise<{ busy: boolean; run: boolean; pro: boolean }> {
    const lamps = await this.request<{ busy: boolean; run: boolean; pro: boolean }>("mode");
    if (lamps.busy || lamps.run || lamps.pro) return lamps;
    const [screen, registers] = await Promise.all([this.screen(), this.registers()]);
    return screen.symbols.length === 0 && !registers.off ? { busy: true, run: true, pro: false } : lamps;
  }
  /** Stops when an instruction reads one of these bytes; with `after`, only one that leaves PC there. */
  watchReads(addresses: number[], after?: number): Promise<void> { return this.request("watchReads", { addresses, after: after ?? -1 }); }
  /** The buzzer's sound since it was last asked for (48 kHz, 16 bits). */
  async audio(): Promise<Buffer> { return Buffer.from((await this.request<{ data: string }>("audio")).data, "base64"); }

  dispose(): void {
    if (this.exited) return;
    this.exited = true;
    try { this.process.stdin!.end(); } catch { /* already gone */ }
    const process = this.process;
    setTimeout(() => { if (process.exitCode === null) process.kill(); }, 1000);
  }
}
