// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/emu/basicSession.ts (2026-12-01) and made over for the PC-G850 (Z80).
// Running and stopping a BASIC program in the emulator, line by line.
//
// The program goes into RAM in the machine's own form, as if every line had been typed in
// PRO mode (src/emu/basic.ts, the way Emulator/src/shared/BasicImage.cs does it). A line is
// caught as the interpreter starts it: the first thing it does is read the line's first
// token, always from one place in the ROM: NXTCHR (INC IX, LD A,(IX+0)), so the PC after the
// read is A625h on the PC-G850V and G850, A5DEh on the G850S, A4A2h on the PC-E220, A823h on
// the G815, A447h on the G813 and A436h on the G802. That place is learnt on the first line of
// RUN, and then only reads from there stop the machine, so the other reads of a line (READ
// looking for DATA, GOTO looking for a line, LIST) go by. The PC-G850 series reads the first
// token twice before it runs the line (135 cycles apart on the G850V); the second read is let
// go by before the program goes on. Nothing in the program is changed.
import * as fs from "node:fs";
import { BasicLine, BasicVariable, buildProgram, encodeValue, findVariable, readBasicVariables, readProgram, romKeywords, sourceLineNumbers, variableTop, writeProgram } from "./basic";
import { EmulatorClient, Stopped } from "./client";
import { L } from "../l10n";

/** Cycles within which the second read of a line's first token comes (135 on the G850V). */
const REPEAT_CYCLES = 3000;

export class BasicSession {
  private dispatch?: number;
  /** Whether the ROM reads a line's first token twice (the PC-G850 series). */
  private twice = false;
  /** Stopped at the first read of a line's first token: the second is still to come. */
  private atLine?: BasicLine;
  private stepping = false;
  /** A pause asked for and not reached yet. */
  private pausing?: object;
  private breakAt = new Set<number>();

  private constructor(readonly client: EmulatorClient, readonly name: string, readonly lines: BasicLine[]) {}

  /** CPU cycles in a second. */
  private get hz(): number { return this.client.info?.cpuHz ?? 8000000; }

  /**
   * Puts the program into RAM at BASIC's prompt and reads where each line went. The keywords
   * are those of the ROM the machine runs (older models have fewer).
   */
  static async load(client: EmulatorClient, fileName: string, source: string, log: (text: string) => void = () => undefined): Promise<BasicSession> {
    let rom: Uint8Array | undefined;
    try { rom = client.rom ? fs.readFileSync(client.rom) : undefined; } catch { rom = undefined; }
    const built = buildProgram(source, romKeywords(rom));
    if (built.skipped) log(L(`行番号のない行を ${built.skipped} 行省きました。`, `Left out ${built.skipped} line(s) with no line number.`));
    if (built.numbers.length === 0) throw new Error(L("行番号のある行がありません。", "No line has a line number."));
    const mode = await client.mode();
    if (mode.busy) throw new Error(L("BASIC のプログラムの実行中です。", "A BASIC program is running."));
    if (!mode.run && !mode.pro) throw new Error(L("BASIC の RUN か PRO モードではありません。", "BASIC is not in RUN or PRO mode."));
    const read = (a: number, n: number): Promise<Uint8Array> => client.read(a, n);
    const where = await writeProgram(read, (a, d) => client.write(a, d), built.image);
    const { lines } = await readProgram(read);
    const have = new Set(lines.map(l => l.number));
    const missing = sourceLineNumbers(source).find(n => n !== undefined && !have.has(n));
    if (missing !== undefined) throw new Error(L(`${missing} 行が入りませんでした。`, `Line ${missing} did not go in.`));
    log(L(`${fileName} を BASIC のプログラムとして入れました（${lines.length} 行、${where.start.toString(16).toUpperCase()}h〜${where.end.toString(16).toUpperCase()}h）。`,
      `Put ${fileName} in as the BASIC program (${lines.length} lines, ${where.start.toString(16).toUpperCase()}h-${where.end.toString(16).toUpperCase()}h).`));
    return new BasicSession(client, fileName, lines);
  }

  /** The lines of the program in RAM. */
  static async readLines(client: EmulatorClient): Promise<BasicLine[]> {
    return (await readProgram((a, n) => client.read(a, n))).lines;
  }

  /** The variables now. */
  async variables(): Promise<BasicVariable[]> {
    return (await this.variablesAndLetters()).variables;
  }

  /** The variables and the letters A-Z the program uses (what a list shows: isShown). */
  variablesAndLetters(): Promise<{ variables: BasicVariable[]; letters: Set<string> }> {
    return readBasicVariables((a, n) => this.client.read(a, n), variableTop(this.client.info?.family));
  }

  /**
   * Sets a variable or array element where it is in RAM. For a program stopped at the
   * start of a line: there the interpreter is not in the middle of using one.
   */
  async setVariable(name: string, typed: string): Promise<string> {
    const { variables } = await this.variablesAndLetters();
    const found = findVariable(variables, name);
    if (!found?.place) throw new Error(L(`変数 ${name} はまだありません。`, `There is no variable ${name} yet.`));
    const bytes = encodeValue(found.place, typed);
    if (bytes.length) await this.client.write(found.place.address, bytes);
    return findVariable((await this.variablesAndLetters()).variables, name)?.value ?? "";
  }

  /** The line whose first token is at `address`. */
  lineAt(address: number | undefined): BasicLine | undefined {
    return address === undefined ? undefined : this.lines.find(l => l.first === address);
  }

  lineNumbered(number: number): BasicLine | undefined {
    return this.lines.find(l => l.number === number);
  }

  /** Breakpoints by BASIC line number; the ones the program has. */
  async setBreakpoints(numbers: Iterable<number>): Promise<number[]> {
    this.breakAt = new Set([...numbers].filter(n => this.lineNumbered(n)));
    if (!this.stepping) await this.arm();
    return [...this.breakAt];
  }

  private async arm(): Promise<void> {
    const lines = this.stepping ? this.lines : this.lines.filter(l => this.breakAt.has(l.number));
    await this.client.watchReads(lines.map(l => l.first), this.dispatch);
  }

  /** Lets the second read of the line stopped at go by, so that going on does not stop there again. */
  private async passRepeat(): Promise<void> {
    const line = this.atLine;
    this.atLine = undefined;
    if (!line || !this.twice || this.dispatch === undefined) return;
    await this.client.watchReads([line.first], this.dispatch);
    await this.client.run(REPEAT_CYCLES);
  }

  /**
   * Types RUN and runs as fast as it goes to the start of the first line, where the
   * ROM's place for starting a line is learnt. The machine is left stopped there.
   */
  async runToFirstLine(): Promise<BasicLine> {
    const first = this.lines[0];
    await this.client.watchReads([first.first]);
    await this.client.tap("CLS");
    await this.client.typeAndRun("RUN");
    await this.client.type("\n");
    const result = await this.client.run(this.hz * 20);
    if (result.reason !== "read" || result.address !== first.first) {
      const screen = (await this.client.screen()).text ?? "";
      throw new Error(L(`RUN で最初の行 ${first.number} に着きませんでした（${result.reason}）。画面:\n${screen}`, `RUN did not reach the first line ${first.number} (${result.reason}). Screen:\n${screen}`));
    }
    this.dispatch = result.pc;
    // Whether the same place reads the token again before the line runs: tried, and put back.
    const here = await this.client.saveState();
    await this.client.watchReads([first.first], this.dispatch);
    const again = await this.client.run(REPEAT_CYCLES);
    this.twice = again.reason === "read" && again.address === first.first;
    await this.client.loadState(here);
    this.atLine = first;
    await this.arm();
    return first;
  }

  /** The ROM's place where a line starts (after the reading instruction), once learnt. */
  get dispatchAddress(): number | undefined { return this.dispatch; }
  /** Whether the ROM reads the first token of a line twice. */
  get readsTwice(): boolean { return this.twice; }

  /** Runs on in real time; the next breakpoint line stops it (a "stopped" event). */
  async continue(speed?: number): Promise<void> {
    this.pausing = undefined;
    this.stepping = false;
    await this.passRepeat();
    await this.arm();
    await this.client.continue(speed);
  }

  /** Runs to the start of the next line that runs, whichever it is. */
  async step(speed?: number): Promise<void> {
    this.pausing = undefined;
    this.stepping = true;
    await this.passRepeat();
    await this.arm();
    await this.client.continue(speed);
  }

  /** Called with the server's stop: the line it stopped at (watches back to the breakpoints). */
  async stopped(stop: Stopped): Promise<BasicLine | undefined> {
    const wasStepping = this.stepping;
    this.pausing = undefined;
    this.stepping = false;
    if (wasStepping) await this.arm();
    const line = stop.reason === "read" ? this.lineAt(stop.address) : undefined;
    this.atLine = line;
    return line;
  }

  /**
   * Stops at the start of the next line. While the program runs (BUSY is on, also in
   * a long BEEP, WAIT or INPUT) that is waited for; with none running it stops where
   * it is. Asked again while waiting, it stops at once, in the middle of the line.
   */
  async pause(): Promise<void> {
    const client = this.client;
    if (this.pausing) { await client.pause(); return; }
    const asked = this.pausing = {};
    this.stepping = true;
    await this.arm();
    // Off twice running: a moment between two lines does not count.
    let off = 0;
    const watch = async (): Promise<void> => {
      if (this.pausing !== asked || !client.alive || !client.running) return;
      off = (await client.mode()).busy ? 0 : off + 1;
      if (this.pausing !== asked || !client.running) return;
      if (off >= 2) await client.pause();
      else setTimeout(() => void watch().catch(() => undefined), 200);
    };
    setTimeout(() => void watch().catch(() => undefined), 200);
  }

  dispose(): void {
    // The program stays in the machine's RAM, as one typed in does.
  }
}
