// Where the tests that run the emulator find g850dbg, the emulator core and the ROMs: G850_CORE,
// G850_ROM (G850_ROMS for the folder, G850_E220_ROM for a PC-E220 ROM), else the Emulator folder
// beside this repository (Emulator/bin/g850core.dll, Emulator/app/rom). Without them they are skipped.
import * as fs from "node:fs";
import * as path from "node:path";

export const extensionRoot = path.resolve(__dirname, "..", "..");
/** pc-g850_tools. */
export const repo = path.resolve(extensionRoot, "..", "..");
// The emulator is a repository of its own, beside this one.
const workspace = path.dirname(repo);
export const server = path.join(extensionRoot, "out", "server", process.platform === "win32" ? "g850dbg.exe" : "g850dbg.dll");
export const core = process.env.G850_CORE ?? [path.join(workspace, "Emulator", "bin", "g850core.dll"), path.join(workspace, "Emulator", "app", "g850core.dll")].find(f => fs.existsSync(f)) ?? path.join(workspace, "Emulator", "bin", "g850core.dll");
export const romFolder = process.env.G850_ROMS ?? (process.env.G850_ROM ? path.dirname(process.env.G850_ROM) : path.join(workspace, "Emulator", "app", "rom"));
/** The ROM most tests run on: the PC-G850V's. */
export const rom = process.env.G850_ROM ?? path.join(romFolder, "PC-G850V.ROM");
/** A ROM of the PC-E220 (the char-cell glass, no ELSE), when there is one. */
export const e220Rom = process.env.G850_E220_ROM ?? ["PC-E220.ROM", "PC-E200.ROM"].map(f => path.join(romFolder, f)).find(f => fs.existsSync(f));
export const available = process.platform === "win32" && [server, core, rom].every(f => fs.existsSync(f));
/** Why the tests with the emulator are skipped, or false. */
export const skipReason: string | false = available ? false : "g850dbg (npm run build:server), g850core.dll or the ROM not found";
