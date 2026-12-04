// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/emu/inspector.ts (2026-12-01) and made over for the PC-G850 (Z80).
// What the emulator panel's variables and watch lists show: read from the running
// machine (between its slices, so it does not have to be stopped).
// - BASIC's variables from RAM (src/emu/basic.ts), whatever program is running;
// - the CPU registers and flags; with an assembly program being debugged, its labels;
// - a watch expression: a BASIC variable (A, B$, P(1)), a register, [address] or (address)
//   for memory (:2 for a word), or an expression of numbers and the program's symbols
//   (src/emu/asmValues.ts).
import { bitsOf, evaluateExpression, FLAGS, hexAndDecimal, hexValue, readTarget, REGISTER_BITS, REGISTER_LIST, registerValue, Target, targetOf, writeLabel, writeTyped } from "./asmValues";
import { BasicVariable, findVariable, isShown, readBasicVariables, variableTop } from "./basic";
import { EmulatorClient } from "./client";
import { hex4, Program } from "./program";
import { L } from "../l10n";

export interface InspectRow {
  readonly name: string;
  readonly value: string;
  readonly children?: readonly InspectRow[];
  /** How it can be changed, if it can. */
  readonly edit?: EditKind;
  /** What Inspector.set is given for it, when not its name. */
  readonly target?: string;
}

/**
 * "basic": a BASIC variable, while its program is stopped at a line; "asm": a register
 * or flag, while stopped and no BASIC program is being debugged (its interpreter is using
 * them); "memory": memory, while stopped.
 */
export type EditKind = "basic" | "asm" | "memory";

export interface InspectGroup {
  /** Stays the same in every language: the panel keeps a group open or closed by it. */
  readonly id: "basic" | "registers" | "labels";
  readonly title: string;
  readonly rows: readonly InspectRow[];
  /** Shown closed at first. */
  readonly closed?: boolean;
}

export class Inspector {
  constructor(private readonly client: EmulatorClient, private readonly program?: Program) {}

  private basic(): Promise<{ variables: BasicVariable[]; letters: Set<string> }> {
    return readBasicVariables((a, n) => this.client.read(a, n), variableTop(this.client.info?.family));
  }

  async groups(): Promise<InspectGroup[]> {
    const groups: InspectGroup[] = [];
    const { variables, letters } = await this.basic();
    const row = (v: BasicVariable): InspectRow => v.kind === "array"
      ? { name: v.name, value: `${v.name.replace("()", "")}${v.value}`, children: (v.elements ?? []).map(e => ({ name: v.name.replace("()", "") + e.index, value: e.value, edit: "basic" as const })) }
      : { name: v.name, value: v.value, edit: "basic" };
    const own = variables.filter(v => isShown(v, letters));
    groups.push({ id: "basic", title: L("BASIC の変数", "BASIC variables"), rows: own.length ? own.map(row) : [{ name: "", value: L("（まだありません）", "(none yet)") }] });
    const r = await this.client.registers();
    const low = (name: string, value: string): InspectRow => ({ name, value, edit: "asm" });
    groups.push({
      id: "registers", title: L("レジスタ", "Registers"), closed: true,
      rows: [...REGISTER_LIST.map(n => low(n, hexValue(registerValue(r, n), REGISTER_BITS[n]))), ...Object.entries(FLAGS).map(([n, bit]) => low(n, (r.F & bit) !== 0 ? "1" : "0"))]
    });
    if (this.program && this.program.labels.length) {
      const rows: InspectRow[] = [];
      // One read for all of them: the machine answers between its slices.
      const from = this.program.labels[0][1], to = Math.min(0x10000, this.program.labels[this.program.labels.length - 1][1] + 4);
      const all = await this.client.read(from, to - from);
      for (const [name, address] of this.program.labels) {
        const bytes = all.subarray(address - from, address - from + 4);
        rows.push({ name, value: `${hex4(address)}h: ${[...bytes].map(b => b.toString(16).toUpperCase().padStart(2, "0")).join(" ")}`, edit: "memory", target: `label ${name}` });
      }
      groups.push({ id: "labels", title: L("ラベル", "Labels"), rows, closed: true });
    }
    return groups;
  }

  // A BASIC variable or an element of an array, by name as written in BASIC. While an
  // assembly program is debugged, A, B, HL ... are its registers first.
  private isBasicName(text: string): boolean {
    const name = text.toUpperCase().replace(/\s+/g, "");
    const asmName = !!this.program && (name in REGISTER_BITS || name in FLAGS || this.program.symbols.has(name));
    return !asmName && /^[A-Z][A-Z0-9]*[$]?(\(.+\))?$/.test(name);
  }

  /** A watch expression's value, or an Error with why not. */
  async evaluate(expression: string): Promise<string> {
    return (await this.watch(expression)).value;
  }

  /** A watch expression's value and how it can be changed. */
  async watch(expression: string): Promise<{ value: string; edit?: EditKind }> {
    const text = expression.trim();
    if (!text) throw new Error(L("式がありません。", "There is no expression."));
    if (this.isBasicName(text)) {
      const found = findVariable((await this.basic()).variables, text);
      if (found) return { value: found.value, edit: "basic" };
      if (/[$]$|\)$/.test(text)) throw new Error(L(`変数 ${text} はまだありません。`, `There is no variable ${text} yet.`));
    }
    const registers = await this.client.registers();
    const target = targetOf(text, registers, this.program);
    if (target) {
      const shown = target.kind === "flag" ? String(await readTarget(this.client, target, registers)) : hexAndDecimal(await readTarget(this.client, target, registers), bitsOf(target));
      return { value: shown + (target.kind === "memory" ? `  @${hex4(target.address)}` : ""), edit: target.kind === "memory" ? "memory" : "asm" };
    }
    const n = Number(evaluateExpression(text, registers, this.program));
    return { value: n < 0 ? L(`${n}（${n}）`, `${n} (${n})`) : hexAndDecimal(n, n > 0xff ? 16 : 8) };
  }

  /** Sets what a row or a watch names: a register, a flag, [..], (..), or "label NAME" (bytes). */
  async set(name: string, typed: string): Promise<void> {
    const label = /^label (.+)$/.exec(name);
    if (label && this.program) { await writeLabel(this.client, this.program, label[1], typed); return; }
    const target: Target | undefined = targetOf(name, await this.client.registers(), this.program);
    if (!target) throw new Error(L(`${name} は書き換えられません。メモリは [${name}] と書きます。`, `${name} cannot be changed. Write [${name}] for the memory there.`));
    await writeTyped(this.client, target, typed, this.program);
  }
}
