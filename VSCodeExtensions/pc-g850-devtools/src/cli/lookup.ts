// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/cli/lookup.ts (2026-12-01) and made over for the PC-G850 (Z80).
// What the hovers say, as plain text: "g850 help LDIR".
import { DIRECTIVE_INFO, formLines, INSTRUCTIONS, legend } from "../asm/instructions";
import { OPERATIONS, REGISTERS } from "../asm/hover";
import { entryLines, romEntries, romEntryNamed } from "../asm/rom";
import { BASIC_HELP, forms, keywordOf, notes } from "../basic/help";
import * as fs from "node:fs";
import * as path from "node:path";
import { L } from "../l10n";
import { extensionRoot } from "./options";

export interface IncludeName { readonly name: string; readonly file: string; readonly lines: string[] }

/** The names the include files define (but g850.inc's, said better from the ROM's table), with the comments before them. */
export function includeNames(folder = path.join(extensionRoot, "inc")): IncludeName[] {
  const out: IncludeName[] = [];
  let files: string[];
  try { files = fs.readdirSync(folder).filter(f => f.endsWith(".inc") && f !== "g850.inc").sort(); } catch { return out; }
  for (const file of files) {
    const source = fs.readFileSync(path.join(folder, file), "utf8").split(/\r?\n/);
    const said = source.map(l => /^\s*;\s?(.*)$/.exec(l)?.[1]);
    let comment: string[] = [];
    source.forEach((line, i) => {
      const note = said[i];
      if (note !== undefined) { comment.push(note); return; }
      const label = /^([A-Za-z_]\w*):\s*(?:((?:DB|DW|DS|DEFB|DEFW|DEFS)\b[^;]*))?(?:;\s*(.*))?/i.exec(line), equ = /^([A-Za-z_]\w*)\s+EQU\s+([^;]+?)\s*(?:;\s*(.*))?$/i.exec(line);
      const name = (equ ?? label)?.[1];
      if (name !== undefined) {
        const value = equ ? `EQU ${equ[2]}${equ[3] ? `  ; ${equ[3]}` : ""}` : label?.[2] ? `${label[2].trim()}${label[3] ? `  ; ${label[3]}` : ""}` : undefined;
        // A label nothing is said about is a place inside a routine.
        if (value || comment.length > 0) out.push({ name, file, lines: [...(equ ? [] : comment), ...(value ? [value] : [])] });
      }
      comment = [];
    });
  }
  return out;
}

/** Everything there is to say about a word: an instruction, a directive, a register, a name of the ROM (g850.inc) or of an include file, a BASIC keyword. */
export function lookup(word: string): string[] {
  const w = word.toUpperCase(), out: string[] = [];
  const instruction = Object.hasOwn(INSTRUCTIONS, w) ? INSTRUCTIONS[w] : undefined;
  if (instruction) {
    out.push(L(`[命令] ${w}: ${instruction.ja}`, `[instruction] ${w}: ${instruction.en}`));
    if (OPERATIONS[w]) out.push(`  ${OPERATIONS[w]}`);
    out.push(...formLines(w).map(f => `  ${f}`));
    const l = legend(w);
    if (l) out.push(...l.split("\n").map(x => `  ${x.trim()}`));
    out.push(L(`  フラグ: ${instruction.flags || "変わらない"}`, `  Flags: ${instruction.flags || "not changed"}`));
    const note = L(instruction.noteJa ?? "", instruction.noteEn ?? "");
    if (note) out.push(`  ${note}`);
  }
  const bare = w.replace(/^\./, "");
  if (Object.hasOwn(DIRECTIVE_INFO, bare)) out.push(L(`[疑似命令] ${DIRECTIVE_INFO[bare].form}: ${DIRECTIVE_INFO[bare].ja}`, `[directive] ${DIRECTIVE_INFO[bare].form}: ${DIRECTIVE_INFO[bare].en}`));
  if (Object.hasOwn(REGISTERS, w)) out.push(L(`[レジスタ] ${w}: ${REGISTERS[w].ja}`, `[register] ${w}: ${REGISTERS[w].en}`));
  const entry = romEntryNamed(w);
  if (entry) out.push(`[g850.inc] ${entry.name} EQU $${entry.value.toString(16).toUpperCase().padStart(4, "0")}`, ...entryLines(entry).map(x => `  ${x}`));
  for (const n of includeNames()) if (n.name.toUpperCase() === w) out.push(`[${n.file}] ${n.name}`, ...n.lines.map(x => `  ${x}`));
  const keyword = keywordOf(w);
  if (keyword) {
    const help = BASIC_HELP[keyword];
    out.push(`[BASIC] ${keyword}`, ...forms(help).map(f => `  ${f}`), ...notes(help).split("\n").filter(x => x).map(x => `  ${x}`));
  }
  return out;
}

/** The words there are, by kind. */
export function words(): Array<[string, string[]]> {
  return [
    [L("命令", "Instructions"), Object.keys(INSTRUCTIONS)], [L("疑似命令", "Directives"), Object.keys(DIRECTIVE_INFO)], [L("レジスタ", "Registers"), Object.keys(REGISTERS)],
    ["g850.inc", romEntries().map(e => e.name)], ["INCLUDE", includeNames().map(n => n.name)], ["BASIC", Object.keys(BASIC_HELP)]
  ];
}
