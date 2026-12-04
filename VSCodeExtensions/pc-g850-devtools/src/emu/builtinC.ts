// Running a program of the built-in C in the emulator, as a user does on the machine: the files it #includes go
// on the RAM disk, the main file into TEXT (both written into RAM as the ROM keeps them, src/c/builtin.ts; the
// loading is shared with the built-in assembler: src/emu/textArea.ts), then 2ndF TEXT brings the C menu and G
// compiles and runs it. What the C menu shows tells the mistakes and the end.
// A mistake in a file #included is shown at the #include's line: then the program is compiled once more (C, not
// G) from where it started, with each #include replaced by its file's lines, to find the line in that file.
import { BuiltinProgram, CScreen, flatImage, putText, readCScreen, TextImage } from "../c/builtin";
import { EmulatorClient } from "./client";
import { L } from "../l10n";
import { loadText, placeOf, placeText, runUntil, tapKeys, TextPlace } from "./textArea";

export { placeText };

/** A line of a source: file, 1-based line; `include` when it is the line of an #include (a mistake in that file shows there). */
export type CPlace = TextPlace;

/** A compile's mistake, where it is in the sources. */
export interface CMistake { readonly where: CPlace; readonly message: string; readonly line: number; readonly screen: string }

/** How long a compile may take, in seconds of the machine (the 411 lines of a game took 3.5). */
const COMPILE_SECONDS = 120;

export class BuiltinCSession {
  private constructor(
    readonly client: EmulatorClient, readonly program: BuiltinProgram, readonly step: number,
    private readonly text: TextImage, private readonly before: string) {}

  private read = (a: number, n: number): Promise<Uint8Array> => this.client.read(a, n);
  private write = (a: number, d: Uint8Array): Promise<void> => this.client.write(a, d);

  /**
   * Puts the files #included on the RAM disk (in place of those of the same names) and the main file into TEXT,
   * at BASIC's prompt. Lines without numbers are numbered as SIO numbers them, by the step at 78E3h.
   */
  static async load(client: EmulatorClient, program: BuiltinProgram, log: (text: string) => void = () => undefined): Promise<BuiltinCSession> {
    const { text, step, before } = await loadText(client, program.main, program.includes, log);
    return new BuiltinCSession(client, program, step, text, before);
  }

  /** The source line of a line number of TEXT (the one at or before it; the first line for 0). */
  where(number: number): CPlace {
    return placeOf(this.text, number, this.program.main.file);
  }

  /** Brings the C menu (2ndF TEXT) from BASIC; an Error when it does not come. */
  private async menu(): Promise<void> {
    await this.client.tap("2ndF");
    await tapKeys(this.client, ["TEXT"]);
    const shown = (await this.client.screen()).text ?? "";
    if (readCScreen(shown).state !== "menu") throw new Error(L(`C のメニューが出ませんでした（2ndF TEXT）。画面:\n${shown}`, `The C menu did not come (2ndF TEXT). Screen:\n${shown}`));
  }

  /** Presses a key of the C menu (C, G) and runs as fast as it goes until the compile is over. */
  private async compile(key: "C" | "G"): Promise<{ screen: CScreen; text: string }> {
    await this.client.tap(key);
    const over = await runUntil(this.client, text => { const s = readCScreen(text); return s.state !== "menu" && s.state !== "compiling" ? s : undefined; }, COMPILE_SECONDS);
    if (!over) throw new Error(L(`コンパイルが ${COMPILE_SECONDS} 秒で終わりませんでした。`, `The compile did not end in ${COMPILE_SECONDS} seconds.`));
    return { screen: over.value, text: over.screen };
  }

  /**
   * Compiles and runs (the C menu's G). Undefined when the program has started (it has run for a moment); the
   * mistake when the compile found one, with its place in the sources.
   */
  async compileAndRun(log: (text: string) => void = () => undefined): Promise<CMistake | undefined> {
    await this.menu();
    const { screen, text } = await this.compile("G");
    if (screen.state !== "compileError") {
      log(L("コンパイルして実行しました（C のメニューの G）。", "Compiled and running (the C menu's G)."));
      return undefined;
    }
    let where = this.where(screen.line!), message = screen.message ?? "";
    if (where.include !== undefined) where = await this.findInInclude(screen.line!, where, log);
    return { where, message, line: screen.line!, screen: text };
  }

  /**
   * The line of a mistake shown at an #include: compiled again from the state before the program went in, with
   * the files' lines in TEXT in place of their #include; the machine is put back as it was after.
   */
  private async findInInclude(line: number, at: CPlace, log: (text: string) => void): Promise<CPlace> {
    const after = await this.client.saveState();
    try {
      await this.client.loadState(this.before);
      const flat = flatImage(this.program, this.step);
      await putText(this.read, this.write, flat.bytes);
      await this.menu();
      const { screen } = await this.compile("C");
      if (screen.state !== "compileError") return at;
      let best: { file: string; index: number } | undefined, n = -1;
      for (const [k, p] of flat.map) if (k <= screen.line! && k > n) { n = k; best = p; }
      if (!best) return at;
      log(L(`${placeText(at)} の #include "${at.include}" の中の間違いでした。インクルードを展開してもう一度コンパイルし、行を確かめました。`, `The mistake at ${placeText(at)} is inside #include "${at.include}": compiled again with the files put in place to find its line.`));
      return { file: best.file, line: best.index + 1 };
    } catch {
      return at;
    } finally {
      await this.client.loadState(after);
    }
  }

  /** What the screen shows now: running, the end (*EXIT), an error while running, the menu ... with its place. */
  async look(): Promise<{ screen: CScreen; text: string; where?: CPlace }> {
    const text = (await this.client.screen()).text ?? "";
    const screen = readCScreen(text);
    return { screen, text, ...(screen.line !== undefined ? { where: this.where(screen.line) } : {}) };
  }

  /** A line for the end of a run or an error while running, with its place in the sources. */
  describe(screen: CScreen, where?: CPlace): string {
    if (!where) return screen.message ?? "";
    const inside = where.include !== undefined ? L(`（#include "${where.include}" の中）`, ` (inside #include "${where.include}")`) : "";
    return `${screen.message} → ${placeText(where)}${inside}`;
  }
}
