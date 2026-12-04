// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/completionProvider.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The list of instructions, registers and symbols while typing an assembly source.
import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import { completionContext } from "./asm/completion";
import { Definition, maskLineNumber } from "./asm/definition";
import { registerText } from "./asm/hover";
import { DIRECTIVE_INFO, INSTRUCTIONS } from "./asm/instructions";
import { callEntries } from "./asm/rom";
import { directiveMarkdown, instructionMarkdown, romEntryMarkdown, sdasDirectiveMarkdown } from "./asmHover";
import { chooseSyntax } from "./asm/builtinSyntax";
import { SDAS_DIRECTIVES } from "./asm/sdasSyntax";
import { AsmNames } from "./definitionProvider";
import { assemblerOptions, ownIncludeFolder } from "./emu/config";
import { L } from "./l10n";

/** Instructions whose operand is first of all a label. */
const BRANCHES = /^(JP|JR|CALL|DJNZ)$/;

export class AsmCompletionProvider implements vscode.CompletionItemProvider {
  /** Typing one of these opens the list (a space only after an instruction). */
  static readonly triggers = [" ", ",", "(", "\""];

  constructor(private readonly names: AsmNames) {}

  /** In INCLUDE "...": the files beside the source and the extension's own; in INCBIN "...": data. */
  private includeFiles(document: vscode.TextDocument, position: vscode.Position): vscode.CompletionItem[] | undefined {
    const before = maskLineNumber(document.lineAt(position.line).text.slice(0, position.character));
    const m = /^\s*(?:[A-Za-z_.][\w.]*\s*:)?\s*\.?(INCLUDE|INCBIN)\s+(["'])([^"']*)$/i.exec(before);
    if (!m || document.uri.scheme !== "file") return undefined;
    const typed = m[3], sub = typed.slice(0, typed.lastIndexOf("/") + 1), include = m[1].toUpperCase() === "INCLUDE";
    const range = new vscode.Range(position.line, position.character - (typed.length - sub.length), position.line, position.character);
    const items: vscode.CompletionItem[] = [], seen = new Set<string>();
    const list = (folder: string, own: boolean): void => {
      let entries: fs.Dirent[];
      try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        if (seen.has(e.name.toLowerCase()) || e.name.startsWith(".")) continue;
        if (!e.isDirectory() && (include ? !/\.(inc|asm|s)$/i.test(e.name) : /\.(asm|s|inc|md|json|ts|js|ps1)$/i.test(e.name))) continue;
        if (path.join(folder, e.name).toLowerCase() === document.uri.fsPath.toLowerCase()) continue;
        seen.add(e.name.toLowerCase());
        const item = new vscode.CompletionItem({ label: e.name, description: own ? firstComment(path.join(folder, e.name)) : "" }, e.isDirectory() ? vscode.CompletionItemKind.Folder : vscode.CompletionItemKind.File);
        item.insertText = e.isDirectory() ? e.name + "/" : e.name;
        item.range = range;
        item.sortText = (own ? "2" : "1") + e.name;
        items.push(item);
      }
    };
    list(path.join(path.dirname(document.uri.fsPath), sub), false);
    // A source in sdasz80's syntax takes the extension's inc/sdas (its names written as sdasz80 reads them).
    if (include && sub === "" && ownIncludeFolder()) list(isSdas(document) ? path.join(ownIncludeFolder(), "sdas") : ownIncludeFolder(), true);
    return items;
  }

  async provideCompletionItems(document: vscode.TextDocument, position: vscode.Position, token: vscode.CancellationToken, context: vscode.CompletionContext): Promise<vscode.CompletionItem[]> {
    const include = this.includeFiles(document, position);
    if (include) return include;
    // A line number (the built-in assembler's sources) is left out: blanks in its place.
    const where = completionContext(maskLineNumber(document.lineAt(position.line).text.slice(0, position.character)));
    if (!where) return [];
    // Not while indenting.
    if (where.kind !== "operand" && context.triggerKind === vscode.CompletionTriggerKind.TriggerCharacter) return [];
    const range = new vscode.Range(position.line, where.start, position.line, position.character);
    const lower = where.prefix !== "" && where.prefix === where.prefix.toLowerCase() && where.prefix !== where.prefix.toUpperCase();
    const cased = (s: string): string => lower ? s.toLowerCase() : s;
    const items: vscode.CompletionItem[] = [];
    const add = (label: string, kind: vscode.CompletionItemKind, sort: string, detail: string, documentation?: vscode.MarkdownString): vscode.CompletionItem => {
      // The description is on every row of the list, not only the one selected.
      const item = new vscode.CompletionItem({ label, description: detail }, kind);
      item.range = range;
      item.filterText = label;
      item.sortText = sort + label;
      item.documentation = documentation;
      items.push(item);
      return item;
    };
    const directive = (name: string): void => {
      const d = DIRECTIVE_INFO[name];
      add(cased(name), vscode.CompletionItemKind.Keyword, "2", L(d.ja, d.en), directiveMarkdown(name));
    };
    const sdas = isSdas(document);
    if (where.kind === "equ") { if (!sdas) directive("EQU"); return items; }
    if (where.kind === "op" && sdas) {
      // sdasz80's directives in place of g850asm's.
      for (const [name, i] of Object.entries(INSTRUCTIONS)) add(cased(name), vscode.CompletionItemKind.Function, "1", L(i.ja, i.en), instructionMarkdown(name));
      for (const [name, d] of SDAS_DIRECTIVES) add(name, vscode.CompletionItemKind.Keyword, "2", L(d[0], d[1]), sdasDirectiveMarkdown(name));
      return items;
    }
    if (where.kind === "op") {
      for (const [name, i] of Object.entries(INSTRUCTIONS)) add(cased(name), vscode.CompletionItemKind.Function, "1", L(i.ja, i.en), instructionMarkdown(name));
      // EQU goes after a name, not in the place of an instruction.
      for (const name of Object.keys(DIRECTIVE_INFO)) if (name !== "EQU") directive(name);
      return items;
    }
    const branch = BRANCHES.test(where.op ?? "");
    for (const r of where.registers) add(cased(r), vscode.CompletionItemKind.Variable, branch ? "3" : "1", registerText(r));
    const here = document.uri.fsPath;
    const known = await this.names.all(document, token);
    for (const places of known.values()) {
      const d: Definition = places[0];
      const doc = d.comment ? new vscode.MarkdownString().appendText(d.comment) : undefined;
      const at = d.file.toLowerCase() === path.resolve(here).toLowerCase() ? L(`${d.line + 1} 行`, `line ${d.line + 1}`) : `${path.basename(d.file)}:${d.line + 1}`;
      const constant = d.value !== undefined;
      add(d.name, constant ? vscode.CompletionItemKind.Constant : vscode.CompletionItemKind.Reference, (branch ? constant : !constant) ? "2b" : "2a", constant ? `= ${d.value}` : L(`ラベル（${at}）`, `Label (${at})`), doc);
    }
    // After CALL and JP: the ROM's entries, which come with INCLUDE "g850.inc" (put at the top when the source has none).
    // Not with e200.inc or g815.inc: they are for other machines, and their names would clash with g850.inc's.
    const otherMachine = [...known.values()].some(p => /^(e200|g815)\.inc$/i.test(path.basename(p[0].file)));
    if ((where.op === "CALL" || where.op === "JP") && !otherMachine) {
      const text = document.getText();
      const included = sdas ? /^\s*\.include\s+["'][^"']*g850_sdas\.inc["']/im.test(text) : /^\s*\.?INCLUDE\s+["'][^"']*g850\.inc["']/im.test(text);
      for (const e of callEntries()) {
        if (known.has(e.name.toUpperCase())) continue;
        const item = add(e.name, vscode.CompletionItemKind.Function, "2c", `$${e.value.toString(16).toUpperCase()} ${e.comment.replace(/^→\s*[^。]*。/, "")}`, romEntryMarkdown(e));
        if (!included) item.additionalTextEdits = [vscode.TextEdit.insert(new vscode.Position(0, 0), sdas ? "\t.include \"g850_sdas.inc\"\n" : "        INCLUDE \"g850.inc\"\n")];
      }
    }
    return items;
  }
}

/** Whether a document is in sdasz80's syntax (the setting pcG850.asm.syntax, else judged from it). */
function isSdas(document: vscode.TextDocument): boolean {
  return chooseSyntax(document.getText(), assemblerOptions(document.uri).syntax, document.uri.fsPath).syntax === "sdas";
}

/** What an include file says it is, on its first line. */
function firstComment(file: string): string {
  try { return fs.readFileSync(file, "utf8").split(/\r?\n/, 1)[0].replace(/^;\s*[\w.]+:?\s*/, ""); } catch { return ""; }
}
