// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/emu/prepare.ts (2026-12-01) and made over for the PC-G850 (Z80).
// Getting a machine ready: start the server, boot to BASIC (or load a saved state),
// make room in the machine-code area with the monitor's USER and write the program there.
import { ClientOptions, EmulatorClient } from "./client";
import { hex4, Program } from "./program";
import { L } from "../l10n";
import { checkFamily, GuessedMachine, guessedLine } from "./machineGuess";

export interface MachineConfig extends ClientOptions {
  /** ROM image (16KB pages, 64 bytes in front allowed). */
  readonly rom: string;
  /** A state file of the PC-G850 emulator (*.g850state) to start from instead of a cold start. */
  readonly state?: string;
  /** The machine the program's INCLUDE told (the ROM was picked for it): the core's family is checked. */
  readonly machine?: GuessedMachine;
}

/** Starts g850dbg and brings the machine to BASIC's RUN mode prompt. */
export async function startMachine(config: MachineConfig, log: (text: string) => void = () => undefined): Promise<EmulatorClient> {
  const client = new EmulatorClient(config);
  try {
    const info = await client.open(config.rom);
    checkFamily(config.machine, info.family, config.rom);
    if (config.machine) log(guessedLine(config.machine, config.rom));
    log(L(`${info.family}（ROM ${info.romKB}KB、${info.pages} 頁、液晶 ${info.width}×${info.height}）`, `${info.family} (ROM ${info.romKB}KB, ${info.pages} pages, LCD ${info.width}x${info.height})`));
    if (config.state) {
      await client.loadStateFile(config.state);
      log(L(`状態ファイルから開始: ${config.state}`, `Started from the state file: ${config.state}`));
    } else {
      await client.boot();
      log(L("初期化して BASIC の RUN モードにしました。", "Initialized and put BASIC in RUN mode."));
    }
    return client;
  } catch (error) {
    client.dispose();
    throw error;
  }
}

/** Writes the program into RAM, reserving the machine-code area (the monitor's USER) for it first when it needs one. */
export async function loadProgram(client: EmulatorClient, program: Program, log: (text: string) => void = () => undefined): Promise<void> {
  await reserveArea(client, program, log);
  // An Intel HEX may have blocks apart: each goes where it is, and what is between them stays.
  const bytes = program.segments.reduce((n, s) => n + s.data.length, 0);
  for (const s of program.segments) await client.write(s.origin, s.data);
  log(L(`${hex4(program.origin)}〜${hex4(program.end - 1)} に ${bytes} バイト書き込みました。`, `Wrote ${bytes} bytes to ${hex4(program.origin)}-${hex4(program.end - 1)}.`));
}

/**
 * Reserves the machine-code area (the monitor's USER) the program needs, from 0100h up to its last byte, when there is
 * not one as large already (the built-in assembler writes there too: src/emu/builtinAsm.ts).
 */
export async function reserveArea(client: EmulatorClient, program: Program, log: (text: string) => void = () => undefined): Promise<void> {
  if (program.binary.length === 0) throw new Error(L("プログラムが空です（出力されるバイトがありません）。", "The program is empty (it puts out no bytes)."));
  if (program.end > 0x8000) throw new Error(L(`${hex4(program.origin)}〜${hex4(program.end - 1)} は RAM（0000h〜7FFFh）に収まりません。ORG を確かめてください。`, `${hex4(program.origin)}-${hex4(program.end - 1)} does not fit in RAM (0000h-7FFFh). Check the ORG.`));
  const size = program.areaSize();
  if (size !== undefined) {
    const area = await client.area();
    if (!area || area.start + area.size < program.end) {
      try {
        const got = await client.reserve(size);
        log(L(`機械語の領域を ${size.toString(16).toUpperCase()}h バイト確保しました（${hex4(got.start)}〜${hex4(got.start + got.size - 1)}、モニタの USER）。`, `Reserved ${size.toString(16).toUpperCase()}h bytes for machine code (${hex4(got.start)}-${hex4(got.start + got.size - 1)}, the monitor's USER).`));
      } catch (error) {
        // Like the emulator's own "load it as it is": it runs, but BASIC may overwrite it.
        const why = error instanceof Error ? error.message : String(error);
        log(L(`機械語の領域を ${size.toString(16).toUpperCase()}h バイト確保できませんでした（${why}）。そのまま書き込みます。BASIC のプログラムやファイルで上書きされることがあります。`,
          `Could not reserve ${size.toString(16).toUpperCase()}h bytes for machine code (${why}). Writing it as it is, where the BASIC program or files may overwrite it.`));
      }
    }
  } else log(L(`${hex4(program.origin)}〜${hex4(program.end - 1)} は機械語の領域（0100h から）ではありません。BASIC のプログラムやワークで上書きされることがあります。`, `${hex4(program.origin)}-${hex4(program.end - 1)} is not in the machine-code area (from 0100h). The BASIC program or the ROM's work may overwrite it.`));
}

/** The BASIC line that calls `address` (decimal: every character of it is on the keys without SHIFT). */
export function basicCall(address: number): string {
  return `CALL ${address & 0xffff}`;
}
