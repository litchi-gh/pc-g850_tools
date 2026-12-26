// What the machine's own languages that read TEXT share (the built-in C: src/emu/builtinC.ts, the built-in assembler:
// src/emu/builtinAsm.ts): putting a source into TEXT (and files on the RAM disk) at BASIC's prompt, as the ROM keeps
// them (src/c/builtin.ts), the source line of a line number of TEXT, and pressing keys and running until the screen
// tells something.
import * as path from "node:path";
import { growth, layoutText, nameText, putFile, putText, ramDiskName, ramLayout, SourceFile, TextImage, textImage, TXSTEP } from "../c/builtin";
import { EmulatorClient } from "./client";
import { L } from "../l10n";

/** A line of a source: file, 1-based line; `include` when it is the line of an #include (a mistake in that file shows there). */
export interface TextPlace { readonly file: string; readonly line: number; readonly include?: string }

export interface LoadedText {
  /** TEXT's lines and the source line of each line number. */
  readonly text: TextImage;
  /** The step of line numbers (78E3h) the lines without numbers were numbered by. */
  readonly step: number;
  /** The machine before anything went in (state.save). */
  readonly before: string;
}

/**
 * Puts files on the RAM disk (in place of those of the same names) and the main file into TEXT, at BASIC's prompt.
 * Lines without numbers are numbered as SIO numbers them, by the step at 78E3h.
 */
export async function loadText(client: EmulatorClient, main: SourceFile, files: readonly SourceFile[], log: (text: string) => void = () => undefined): Promise<LoadedText> {
  const mode = await client.mode();
  if (mode.busy) throw new Error(L("BASIC のプログラムの実行中です。", "A BASIC program is running."));
  if (!mode.run && !mode.pro) throw new Error(L("BASIC の RUN か PRO モードではありません。", "BASIC is not in RUN or PRO mode."));
  const read = (a: number, n: number): Promise<Uint8Array> => client.read(a, n);
  const write = (a: number, d: Uint8Array): Promise<void> => client.write(a, d);
  const before = await client.saveState();
  const stepBytes = await read(TXSTEP, 2);
  const step = (stepBytes[0] | stepBytes[1] << 8) || 10;
  const text = textImage(main, step);
  const images = files.map(f => ({ f, name: ramDiskName(f.name!)!, image: textImage(f, step) }));
  const g = await growth(read, images.map(x => ({ name: x.name, size: x.image.bytes.length })), text.bytes.length);
  if (g.need > g.free) throw new Error(L(`空きが足りません（TEXT${files.length > 0 ? " と RAM ディスク" : ""}に ${g.need} バイト必要、空き ${g.free} バイト）。ほかのファイルを消すか、機械語の領域（モニタの USER）を小さくしてください。`, `Not enough free memory (${files.length > 0 ? "TEXT and the RAM disk need" : "TEXT needs"} ${g.need} bytes, ${g.free} are free). Delete other files, or make the machine-code area (the monitor's USER) smaller.`));
  // Each write needs the room free at its time, so what shrinks goes first: then none fails while the total fits.
  // The others keep their order (new files go on the RAM disk in the order of the #includes).
  const all = [
    ...images.map(({ f, name, image }, i) => ({ delta: g.files[i], put: async (): Promise<void> => {
      const put = await putFile(read, write, name, image.bytes);
      log(L(`${nameText(name)} を RAM ディスクに${put.replaced ? "置き換えました" : "置きました"}（${image.lines} 行、${34 + image.bytes.length} バイト、${f.file}）。`,
        `${put.replaced ? "Replaced" : "Put"} ${nameText(name)} on the RAM disk (${image.lines} lines, ${34 + image.bytes.length} bytes, ${f.file}).`));
    } })),
    { delta: g.text, put: async (): Promise<void> => {
      await putText(read, write, text.bytes);
      log(L(`${path.basename(main.file)} を TEXT に入れました（${text.lines} 行、行番号 ${text.first}〜${text.last}${main.numbered ? "、ソースのまま" : `、増分 ${step}`}）。`,
        `Put ${path.basename(main.file)} into TEXT (${text.lines} lines, numbered ${text.first}-${text.last}${main.numbered ? " as in the source" : ` by ${step}`}).`));
    } },
  ];
  for (const p of [...all.filter(x => x.delta < 0), ...all.filter(x => x.delta >= 0)]) await p.put();
  log(layoutText(await ramLayout(read)));
  return { text, step, before };
}

/** The source line of a line number of TEXT (the one at or before it; the first line for 0). */
export function placeOf(image: TextImage, number: number, file: string): TextPlace {
  let best: { file: string; index: number; include?: string } | undefined, at = -1;
  for (const [n, p] of image.map) if (n <= number && n > at) { at = n; best = p; }
  best ??= image.map.get(image.first);
  if (!best) return { file, line: 1 };
  return { file: best.file, line: best.index + 1, ...(best.include !== undefined ? { include: best.include } : {}) };
}

/** "file(line)" as the messages give it. */
export const placeText = (p: TextPlace): string => `${path.basename(p.file)}(${p.line})`;

/** Taps keys one after another, each followed by a moment of the machine's time. */
export async function tapKeys(client: EmulatorClient, keys: readonly string[], seconds = 0.5): Promise<void> {
  const hz = client.info?.cpuHz ?? 8000000;
  for (const key of keys) {
    await client.tap(key);
    await client.run(hz * seconds);
  }
}

/**
 * Runs the machine as fast as it goes, a tenth of a second at a time, until `done` makes something of the screen's
 * text; undefined when `seconds` of the machine's time have gone.
 */
export async function runUntil<T>(client: EmulatorClient, done: (screen: string) => T | undefined, seconds: number): Promise<{ value: T; screen: string } | undefined> {
  const hz = client.info?.cpuHz ?? 8000000;
  for (let spent = 0; spent < hz * seconds;) {
    spent += (await client.run(hz / 10)).cycles;
    const screen = (await client.screen()).text ?? "";
    const value = done(screen);
    if (value !== undefined) return { value, screen };
  }
  return undefined;
}
