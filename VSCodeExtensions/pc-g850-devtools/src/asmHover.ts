// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/asmHover.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The explanation shown for a word in an assembly source.
import * as path from "node:path";
import * as vscode from "vscode";
import { sameFile } from "./asm/assembler";
import { Definition, maskLineNumber } from "./asm/definition";
import { asmWordAt, OPERATIONS, registerText } from "./asm/hover";
import { DIRECTIVE_INFO, formLines, INSTRUCTIONS, legend } from "./asm/instructions";
import { SDAS_DIRECTIVES } from "./asm/sdasSyntax";
import { addressOperand, entryLines, RomEntry, romEntriesAt, romEntryNamed } from "./asm/rom";
import { AsmNames } from "./definitionProvider";
import { L } from "./l10n";

const escape = (s: string): string => s.replace(/[\\[\]*_<>|]/g, "\\$&");

export function instructionMarkdown(name: string): vscode.MarkdownString {
  const i = INSTRUCTIONS[name];
  const doc = new vscode.MarkdownString();
  doc.appendMarkdown(escape(L(i.ja, i.en)));
  if (OPERATIONS[name]) doc.appendMarkdown(`  \n\`${OPERATIONS[name]}\``);
  doc.appendCodeblock(formLines(name).join("\n"), "pc-g850-asm");
  const notes = legend(name);
  if (notes) doc.appendMarkdown(`\n\n${notes.split("  \n").map(escape).join("  \n")}`);
  const note = L(i.noteJa ?? "", i.noteEn ?? "");
  if (note) doc.appendMarkdown(`\n\n${escape(note)}`);
  doc.appendMarkdown(`\n\n${L("フラグ", "Flags")}: ${i.flags || L("変わらない", "unchanged")}`);
  return doc;
}

/** A directive of SDCC's sdasz80 (.area, .db ...). */
export function sdasDirectiveMarkdown(name: string): vscode.MarkdownString {
  const d = SDAS_DIRECTIVES.get(name.toLowerCase())!;
  const doc = new vscode.MarkdownString();
  doc.appendMarkdown(escape(L(d[0], d[1])));
  doc.appendMarkdown(`\n\n${escape(L("SDCC の sdasz80 の疑似命令", "A directive of SDCC's sdasz80"))}`);
  return doc;
}

export function directiveMarkdown(name: string): vscode.MarkdownString {
  const d = DIRECTIVE_INFO[name];
  const doc = new vscode.MarkdownString();
  doc.appendMarkdown(escape(L(d.ja, d.en)));
  doc.appendCodeblock(d.form, "pc-g850-asm");
  return doc;
}

/** A name of g850.inc: its address, what it is, what goes in and comes back. */
export function romEntryMarkdown(e: RomEntry): vscode.MarkdownString {
  const doc = new vscode.MarkdownString();
  doc.appendCodeblock(`${e.name} EQU $${e.value.toString(16).toUpperCase().padStart(4, "0")}`, "pc-g850-asm");
  doc.appendMarkdown(entryLines(e).map(escape).join("  \n"));
  doc.appendMarkdown(`\n\n${L("g850.inc（INCLUDE \"g850.inc\" で使えます）", "g850.inc (use it with INCLUDE \"g850.inc\")")}`);
  return doc;
}

export class AsmHoverProvider implements vscode.HoverProvider {
  constructor(private readonly names: AsmNames) {}

  async provideHover(document: vscode.TextDocument, position: vscode.Position, token: vscode.CancellationToken): Promise<vscode.Hover | undefined> {
    // A line number (the built-in assembler's sources) is left out: blanks in its place.
    const text = maskLineNumber(document.lineAt(position.line).text);
    // The number in "CALL $BE62": the ROM's name for it.
    const address = addressOperand(text);
    if (address && position.character >= address.start && position.character <= address.end) {
      const found = romEntriesAt(address.value);
      return found.length === 0 ? undefined : new vscode.Hover(found.map(romEntryMarkdown), new vscode.Range(position.line, address.start, position.line, address.end));
    }
    const at = asmWordAt(text, position.character);
    if (!at) return undefined;
    const range = new vscode.Range(position.line, at.start, position.line, at.end);
    if (at.kind === "instruction") return new vscode.Hover(instructionMarkdown(at.name), range);
    if (at.kind === "directive") return new vscode.Hover(directiveMarkdown(at.name), range);
    if (at.kind === "register") return new vscode.Hover(new vscode.MarkdownString(escape(`${at.name}: ${registerText(at.name)}`)), range);
    if (at.name.startsWith(".") && SDAS_DIRECTIVES.has(at.name.toLowerCase())) return new vscode.Hover(sdasDirectiveMarkdown(at.name), range);
    const d: Definition | undefined = (await this.names.all(document, token)).get(at.name.toUpperCase())?.[0];
    const rom = romEntryNamed(at.name);
    // A name of g850.inc is told from the table, which says more than the one line of the file.
    if (rom && (!d || /^g850(?:_sdas)?\.inc$/i.test(path.basename(d.file)))) return new vscode.Hover(romEntryMarkdown(rom), range);
    if (!d) return undefined;
    const here = sameFile(d.file, document.uri.fsPath);
    const doc = new vscode.MarkdownString();
    doc.appendCodeblock(d.value !== undefined ? `${d.name} EQU ${d.value}` : `${d.name}:`, "pc-g850-asm");
    if (d.comment) doc.appendText(d.comment + "\n\n");
    doc.appendText(here ? L(`${d.line + 1} 行`, `Line ${d.line + 1}`) : `${path.basename(d.file)}:${d.line + 1}`);
    return new vscode.Hover(doc, range);
  }
}
