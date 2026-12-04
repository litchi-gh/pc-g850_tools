// The checks of an assembly source in the editor: a file that another source of the workspace INCLUDEs
// is assembled in that source, so that the names it uses from the other files are defined.
import * as path from "node:path";
import * as vscode from "vscode";
import { assemble, AsmHost, AsmOptions, issuesIn, lintAsm } from "./asm/assembler";
import { LintIssue } from "./core";
import { AsmNames } from "./definitionProvider";

export interface AsmCheck {
  readonly issues: LintIssue[];
  /** The source that was assembled instead of the document, which INCLUDEs it. */
  readonly root?: string;
  /** The files that assembly read (the root and its INCLUDEs): editing one of them changes the issues. */
  readonly files: readonly string[];
}

const same = (a: string, b: string): boolean => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

export type AsmSettings =(resource: vscode.Uri) => Pick<AsmOptions, "includeDirectories" | "defines" | "syntax">;

/** The document by itself, as files on disk. */
export function checkAlone(document: vscode.TextDocument, fileHost: AsmHost, settings: AsmSettings): LintIssue[] {
  const isFile = document.uri.scheme === "file";
  return lintAsm(document.getText(), {
    filePath: isFile ? document.uri.fsPath : undefined,
    host: isFile ? fileHost : undefined,
    ...settings(document.uri)
  });
}

/**
 * The issues of a document. When sources of the workspace INCLUDE it, the topmost of them (.asm first, then by path)
 * is assembled with the editors' text, saved or not, and only the issues in the document's lines are kept, where they are
 * in it. With no such source, the document is assembled by itself.
 */
export async function checkAsm(document: vscode.TextDocument, names: AsmNames, fileHost: AsmHost, settings: AsmSettings): Promise<AsmCheck> {
  if (document.uri.scheme === "file") {
    let roots: string[] = [];
    try { roots = await names.roots(document); } catch { /* no workspace to search: by itself */ }
    const root = roots[0];
    if (root !== undefined) {
      const uri = vscode.Uri.file(root);
      const options: AsmOptions = { ...names.options(document, uri), ...settings(uri), filePath: root };
      const text = options.host?.readText(root);
      const result = text === undefined ? undefined : assemble(text, options);
      // When the root does not get as far as the document (an END before its INCLUDE), it is checked by itself.
      if (result && result.inputFiles.some(f => same(f, document.uri.fsPath))) {
        return { issues: issuesIn(result.issues, document.uri.fsPath), root, files: result.inputFiles };
      }
    }
  }
  return { issues: checkAlone(document, fileHost, settings), files: [] };
}
