// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/emu/basicState.ts (2026-12-01) and made over for the PC-G850 (Z80).
// How a BASIC program, or a line at the prompt, has ended: read from the screen, as a user does.
// The PC-G850 series (G850V, E220, G815 tried) shows "ERROR 21 IN 20" (or "ERROR 21" for a line
// typed at the prompt), and "BREAK IN 10" for STOP and the BREAK key, with no prompt after them.
import { EmulatorClient } from "./client";

export type BasicState = "running" | "ended" | "error" | "menu";

/** Tells how BASIC stands; one for a machine that has started. */
export class BasicWatch {
  private constructor(private readonly client: EmulatorClient) {}

  static async create(client: EmulatorClient): Promise<BasicWatch> { return new BasicWatch(client); }

  /** "menu": out of BASIC (another mode, or the power off). `broken`: ON/BRK was pressed, and a break is what was asked for. */
  async look(broken = false): Promise<{ state: BasicState; error?: string }> {
    const mode = await this.client.mode(), screen = (await this.client.screen()).text ?? "";
    if ((!mode.run && !mode.pro) || (await this.client.registers()).off || crashed(screen)) return { state: "menu" };
    if (mode.busy || await waiting(this.client)) return { state: "running" };
    const error = errorOnScreen(screen, broken);
    return error === undefined ? { state: "ended" } : { state: "error", error };
  }
}

/**
 * Whether a program is under way though BUSY is out: waiting in an INPUT. 7F35h (RUNFLAG,
 * docs/analysis/19_BASIC_INTERPRETER.md) has bit 4 while a program can go on and bit 0 when
 * BREAK IN has stopped it: 12h in an INPUT, 10h running, 11h after BREAK, 00h after END or an
 * error (the same on the PC-G850V, G815 and E220 ROMs).
 */
export async function waiting(client: EmulatorClient): Promise<boolean> {
  return ((await client.read(0x7f35, 1))[0] & 0x11) === 0x10;
}

/**
 * Whether the screen shows that the machine has crashed, once a line has been typed on a
 * cleared screen: the ROM asks "MEMORY CLEAR O.K.?", or it has started again ("RUN MODE",
 * as a RET to 0000h does).
 */
export function crashed(screen: string): boolean {
  return /MEMORY CLEAR O\.K\.\?/.test(screen) || /^RUN MODE$/m.test(screen);
}

/**
 * The error on the screen of a machine that has stopped: "ERROR 21 IN 20", wherever the program
 * left the cursor. One that a prompt follows is text the program has shown, and so is any but the
 * last. BREAK is an error too, but not when ON/BRK was pressed on purpose (`broken`).
 */
export function errorOnScreen(screen: string, broken: boolean): string | undefined {
  const lines = screen.split("\n").map(l => l.trim());
  let found: string | undefined;
  lines.forEach((l, row) => {
    const m = /^(ERROR \d{1,3}(?: IN \d{1,5})?|BREAK(?: IN \d{1,5})?)$/.exec(l);
    if (!m || lines[row + 1] === ">") return;
    if (m[1].startsWith("BREAK") && broken) return;
    found = m[1];
  });
  return found;
}
