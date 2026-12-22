// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/definitionProvider.ts (2026-12-01) and made over for the PC-G850 (Z80).
// Go to Definition (Ctrl+click, F12) in assembly sources, and the names a source can use.
import * as path from "node:path";
import * as vscode from "vscode";
import { AsmHost, AsmOptions, sameFile as same } from "./asm/assembler";
import { Definition, definitionAt, definitions } from "./asm/definition";

const SOURCES = "**/*.{asm,s,inc}";
/** How long the names of the sources that include a file are kept, in ms. */
const KEEP = 5000;


/** What the workspace's sources that include a file are. */
interface Includers {
  /** The names they define. */
  readonly names: Map<string, Definition[]>;
  /** The topmost of them, which no other source includes: .asm first, then by path. */
  readonly roots: string[];
  /** False when the search was cancelled before the end. */
  readonly complete: boolean;
}

/** The names defined in a source, its INCLUDEs, and the workspace's sources that include it. */
export class AsmNames {
  private readonly kept = new Map<string, { at: number; found: Promise<Includers> }>();

  constructor(private readonly fileHost: AsmHost, private readonly settings: (resource: vscode.Uri) => Pick<AsmOptions, "includeDirectories">) {}

  /** Files as the editors have them, saved or not. */
  options(document: vscode.TextDocument, resource: vscode.Uri = document.uri): AsmOptions {
    return {
      host: {
        readText: file => vscode.workspace.textDocuments.find(d => (d === document || d.uri.scheme === "file") && same(file, d.uri.fsPath))?.getText() ?? this.fileHost.readText(file),
        readBinary: file => this.fileHost.readBinary(file)
      },
      ...this.settings(resource)
    };
  }

  /** What the sources that include this one define: an included file uses names of theirs. */
  async includers(document: vscode.TextDocument, token: vscode.CancellationToken): Promise<Map<string, Definition[]>> {
    return (await this.find(document, token)).names;
  }

  /**
   * The topmost sources of the workspace that include this one (directly or through other files), .asm first, then by path;
   * none when no source includes it. The checks assemble the first of them, in which the names the file uses are defined.
   */
  async roots(document: vscode.TextDocument): Promise<string[]> {
    const never: vscode.CancellationToken = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose: () => undefined }) };
    let found = await this.find(document, never);
    // A search cancelled by someone else (completion, hover) stopped early: look again.
    if (!found.complete) found = await this.find(document, never);
    return found.roots;
  }

  /** Forgets what was found: after a file is saved, the INCLUDEs may be others. */
  forget(): void {
    this.kept.clear();
  }

  private find(document: vscode.TextDocument, token: vscode.CancellationToken): Promise<Includers> {
    if (document.uri.scheme !== "file") return Promise.resolve({ names: new Map(), roots: [], complete: true });
    const key = document.uri.toString();
    const kept = this.kept.get(key);
    if (kept && Date.now() - kept.at < KEEP) return kept.found;
    const found = this.search(document, token);
    this.kept.set(key, { at: Date.now(), found });
    return found;
  }

  private async search(document: vscode.TextDocument, token: vscode.CancellationToken): Promise<Includers> {
    const file = path.resolve(document.uri.fsPath).toLowerCase();
    const all = new Map<string, Definition[]>();
    const includers: Array<{ file: string; seen: Set<string> }> = [];
    let complete = true;
    // One search reads each file once: most sources INCLUDE the same files (g850.inc and the like).
    const texts = new Map<string, string | undefined>();
    const options = (uri: vscode.Uri): AsmOptions => {
      const o = this.options(document, uri), host = o.host!;
      const readText = (f: string): string | undefined => {
        const k = path.resolve(f).toLowerCase();
        if (!texts.has(k)) texts.set(k, host.readText(f));
        return texts.get(k);
      };
      return { ...o, host: { readText, readBinary: f => host.readBinary(f) } };
    };
    for (const uri of await vscode.workspace.findFiles(SOURCES, "**/node_modules/**", 500)) {
      if (token.isCancellationRequested) { this.kept.delete(document.uri.toString()); complete = false; break; }
      if (same(uri.fsPath, file)) continue;
      const seen = new Set<string>();
      const names = definitions(uri.fsPath, options(uri), new Map(), seen);
      if (!seen.has(file)) continue;
      includers.push({ file: path.resolve(uri.fsPath), seen });
      for (const [name, places] of names) {
        const list = all.get(name) ?? [];
        for (const p of places) if (!list.some(l => l.line === p.line && same(l.file, p.file))) list.push(p);
        all.set(name, list);
      }
    }
    // A source that includes the file and that another of them includes is not the top (when they include each other, take them all).
    const top = includers.filter(i => !includers.some(o => o !== i && o.seen.has(i.file.toLowerCase())));
    const roots = (top.length > 0 ? top : includers).map(i => i.file)
      .sort((a, b) => Number(!/\.asm$/i.test(a)) - Number(!/\.asm$/i.test(b)) || (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0));
    return { names: all, roots, complete };
  }

  /** Every name the source can use, upper-cased → where it is defined. */
  async all(document: vscode.TextDocument, token: vscode.CancellationToken): Promise<Map<string, Definition[]>> {
    return new Map([...await this.includers(document, token), ...definitions(document.uri.fsPath, this.options(document))]);
  }
}

export class AsmDefinitionProvider implements vscode.DefinitionProvider {
  constructor(private readonly names: AsmNames) {}

  async provideDefinition(document: vscode.TextDocument, position: vscode.Position, token: vscode.CancellationToken): Promise<vscode.LocationLink[]> {
    const file = document.uri.fsPath;
    const found = definitionAt(file, position.line, position.character, this.names.options(document));
    if (!found) return [];
    let targets: Definition[] = found.targets;
    if (targets.length === 0 && found.name) targets = (await this.names.includers(document, token)).get(found.name.toUpperCase()) ?? [];
    const origin = new vscode.Range(position.line, found.at.start, position.line, found.at.end);
    return targets.map(t => ({
      originSelectionRange: origin,
      targetUri: same(t.file, file) ? document.uri : vscode.Uri.file(t.file),
      targetRange: new vscode.Range(t.line, t.start, t.line, t.end),
      targetSelectionRange: new vscode.Range(t.line, t.start, t.line, t.end)
    }));
  }
}
