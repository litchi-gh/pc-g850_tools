// Which machine (ROM) an assembly program is for, from the include files it takes in:
// e200.inc is the PC-E200 / E220, g815.inc the PC-G815. Without either, nothing is guessed.
// The ROM is looked for in the folders given, by what the emulator core makes of it (its family).
import * as fs from "node:fs";
import * as path from "node:path";
import { L } from "../l10n";

export type GuessedMachine = "E200" | "G815";

interface Machine { readonly include: string; readonly name: string; readonly family: string; readonly file: string }
const MACHINES: Readonly<Record<GuessedMachine, Machine>> = {
  E200: { include: "e200.inc", name: "PC-E200 / E220", family: "E200/E220", file: "PC-E200.ROM" },
  G815: { include: "g815.inc", name: "PC-G815", family: "G815", file: "PC-G815.ROM" }
};

/** The name of the machine for messages ("PC-E200 / E220"). */
export const machineName = (m: GuessedMachine): string => MACHINES[m].name;
/** The family g850dbg says for the machine's ROM (MachineInfo.family). */
export const machineFamily = (m: GuessedMachine): string => MACHINES[m].family;

/** The machine of the files taken in (Program.inputFiles); an Error when both include files are there. */
export function machineOfFiles(files: readonly string[]): GuessedMachine | undefined {
  const names = new Set(files.map(f => path.basename(f).toLowerCase()));
  const found = (Object.keys(MACHINES) as GuessedMachine[]).filter(m => names.has(MACHINES[m].include));
  if (found.length > 1) throw new Error(L(
    `e200.inc と g815.inc の両方が INCLUDE されています。機種（ROM）を決められないので、どちらか一方にしてください（launch.json の "rom" や --rom で ROM を指定することもできます）。`,
    `Both e200.inc and g815.inc are included, so the machine (ROM) cannot be told. Keep one of them (or give the ROM by "rom" in launch.json or --rom).`));
  return found[0];
}

/**
 * The family of a ROM image as the emulator core tells it (Core.FamilyOfRom and the debug server's table):
 * "PC-G815" in it is the G815, "PC-G813" the G813, up to 8 pages the E200/E220, up to 16 the G802, the rest the G850 series.
 */
export function romFamily(rom: Uint8Array): string {
  const text = Buffer.from(rom.buffer, rom.byteOffset, rom.byteLength);
  if (text.includes("PC-G815", 0, "latin1")) return "G815";
  if (text.includes("PC-G813", 0, "latin1")) return "G813";
  const pages = Math.floor(rom.length / 0x4000);
  return pages <= 8 ? "E200/E220" : pages <= 16 ? "G802" : "G850";
}

/** The first ROM (*.ROM, by name) of the machine in the folders, or undefined. */
export function romForMachine(m: GuessedMachine, folders: readonly (string | undefined)[]): string | undefined {
  const seen = new Set<string>();
  for (const folder of folders) {
    if (!folder) continue;
    const key = path.resolve(folder).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    let files: string[];
    try { files = fs.readdirSync(folder).filter(f => /\.rom$/i.test(f)).sort(); } catch { continue; }
    for (const f of files) {
      const file = path.join(folder, f);
      try { if (romFamily(fs.readFileSync(file)) === MACHINES[m].family) return file; } catch { /* not readable: the next one */ }
    }
  }
  return undefined;
}

/** What to tell when the machine's ROM is not in the folders. */
export function missingRom(m: GuessedMachine, folders: readonly (string | undefined)[]): string {
  const where = [...new Set(folders.filter((f): f is string => !!f).map(f => path.resolve(f)))];
  const machine = MACHINES[m];
  return L(
    `${machine.include} を INCLUDE しているので ${machine.name} の ROM で動かしますが、ROM が見つかりません。${machine.file}（${machine.name} の ROM）を ${where.length > 0 ? where.join("、") : "エミュレータの rom フォルダ"} に置くか、launch.json の "rom"（コマンドでは --rom）で ROM を指定してください。`,
    `It includes ${machine.include}, so it runs on the ${machine.name} ROM, but no such ROM was found. Put ${machine.file} (the ${machine.name} ROM) in ${where.length > 0 ? where.join(", ") : "the emulator's rom folder"}, or give the ROM by "rom" in launch.json (--rom on the command line).`);
}

/** The one line told when a machine was guessed. */
export function guessedLine(m: GuessedMachine, rom: string): string {
  return L(`${MACHINES[m].include} を INCLUDE しているので ${MACHINES[m].name} の ROM で動かします: ${rom}`, `It includes ${MACHINES[m].include}, so it runs on the ${MACHINES[m].name} ROM: ${rom}`);
}

/** An Error when the machine started is not of the family wanted (the core's own word on the ROM). */
export function checkFamily(m: GuessedMachine | undefined, family: string | undefined, rom: string): void {
  if (m && family !== undefined && family !== MACHINES[m].family) throw new Error(L(
    `${rom} は ${MACHINES[m].name} の ROM ではありません（エミュレータの判定: ${family}）。${MACHINES[m].include} を INCLUDE したプログラムは ${MACHINES[m].name} の ROM で動かします。`,
    `${rom} is not a ${MACHINES[m].name} ROM (the emulator makes it ${family}). A program including ${MACHINES[m].include} runs on the ${MACHINES[m].name} ROM.`));
}
