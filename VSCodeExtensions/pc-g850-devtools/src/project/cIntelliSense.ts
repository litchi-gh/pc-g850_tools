// "Set Up IntelliSense for the Built-in C": the header that declares the built-in C's functions and constants
// (cinclude/pc-g850-c.h) is copied into the folder's .vscode, and a configuration of the C/C++ extension
// (.vscode/c_cpp_properties.json) includes it before every file. Only when the command is run; a file that is
// there already is shown (a diff) and changed only when the user says so.
import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import { plainJson } from "../jsonc";
import { L } from "../l10n";

export const HEADER_NAME = "pc-g850-c.h";
export const CONFIGURATION_NAME = "PC-G850 (built-in C)";

/** The configuration of c_cpp_properties.json: the header before every file, no compiler of the PC's, C89 (main() with no type, no // comments). */
export function cConfiguration(): Record<string, unknown> {
  return {
    name: CONFIGURATION_NAME,
    includePath: ["${workspaceFolder}/**"],
    forcedInclude: [`\${workspaceFolder}/.vscode/${HEADER_NAME}`],
    defines: [],
    compilerPath: "",
    cStandard: "c89",
    intelliSenseMode: "${default}"
  };
}

/**
 * The text of c_cpp_properties.json with the configuration in it: a new file, or the one there with a configuration
 * of the same name replaced (or this one added after the others). An Error when the file there is not JSON.
 */
export function cppProperties(existing?: string): { text: string; added: boolean; others: number } {
  if (existing === undefined || existing.trim() === "") return { text: JSON.stringify({ configurations: [cConfiguration()], version: 4 }, undefined, 4) + "\n", added: true, others: 0 };
  let json: { configurations?: Array<Record<string, unknown>>; version?: number };
  try { json = JSON.parse(plainJson(existing)); } catch (error) { throw new Error(L(`c_cpp_properties.json を読めません（${error instanceof Error ? error.message : String(error)}）。`, `c_cpp_properties.json cannot be read (${error instanceof Error ? error.message : String(error)}).`)); }
  if (typeof json !== "object" || json === null || Array.isArray(json)) throw new Error(L("c_cpp_properties.json の形が違います。", "c_cpp_properties.json is not in its form."));
  const list = Array.isArray(json.configurations) ? [...json.configurations] : [];
  const at = list.findIndex(c => c?.name === CONFIGURATION_NAME);
  if (at >= 0) list[at] = cConfiguration(); else list.push(cConfiguration());
  return { text: JSON.stringify({ ...json, configurations: list, version: json.version ?? 4 }, undefined, 4) + "\n", added: at < 0, others: list.length - 1 };
}

/** The folder of the file clicked, of the open file, or the only (or a picked) workspace folder. */
async function folderFor(resource?: vscode.Uri): Promise<vscode.WorkspaceFolder | undefined> {
  const uri = resource ?? vscode.window.activeTextEditor?.document.uri;
  const found = uri ? vscode.workspace.getWorkspaceFolder(uri) : undefined;
  if (found) return found;
  const all = vscode.workspace.workspaceFolders ?? [];
  if (all.length <= 1) return all[0];
  return vscode.window.showWorkspaceFolderPick({ placeHolder: L("設定を作るフォルダ", "The folder to set up") });
}

export async function setupCIntelliSense(extensionPath: string, resource?: vscode.Uri): Promise<void> {
  const folder = await folderFor(resource);
  if (!folder) { void vscode.window.showInformationMessage(L("フォルダを開いてから実行してください。", "Open a folder first.")); return; }
  const dir = path.join(folder.uri.fsPath, ".vscode");
  const headerFile = path.join(dir, HEADER_NAME), propertiesFile = path.join(dir, "c_cpp_properties.json");
  const header = fs.readFileSync(path.join(extensionPath, "cinclude", HEADER_NAME));
  try {
    const existing = fs.existsSync(propertiesFile) ? fs.readFileSync(propertiesFile, "utf8") : undefined;
    const proposed = cppProperties(existing);
    const headerChanges = fs.existsSync(headerFile) && !fs.readFileSync(headerFile).equals(header);
    if (existing !== undefined && existing !== proposed.text) {
      // What would change is shown before anything is written.
      const after = await vscode.workspace.openTextDocument({ language: "jsonc", content: proposed.text });
      await vscode.commands.executeCommand("vscode.diff", vscode.Uri.file(propertiesFile), after.uri, L("c_cpp_properties.json（今 ↔ 書き換えた後）", "c_cpp_properties.json (now ↔ after)"));
      const yes = L("書き換える", "Change It");
      const choice = await vscode.window.showInformationMessage(
        L(`.vscode/c_cpp_properties.json に構成「${CONFIGURATION_NAME}」を${proposed.added ? "足します" : "書き直します"}。ほかの構成はそのままです。`, `This ${proposed.added ? "adds" : "rewrites"} the configuration "${CONFIGURATION_NAME}" in .vscode/c_cpp_properties.json. The others stay as they are.`),
        { modal: true, detail: L(`比べた画面で中身を確かめてください。${headerChanges ? `.vscode/${HEADER_NAME} も拡張の版で置き換えます。` : ""}コメントは残りません。`, `See the comparison for what changes.${headerChanges ? ` .vscode/${HEADER_NAME} is replaced with the extension's too.` : ""} Comments are not kept.`) },
        yes);
      if (choice !== yes) return;
    } else if (headerChanges) {
      const yes = L("置き換える", "Replace It");
      const choice = await vscode.window.showInformationMessage(L(`.vscode/${HEADER_NAME} を拡張の版で置き換えます。`, `This replaces .vscode/${HEADER_NAME} with the extension's.`), { modal: true }, yes);
      if (choice !== yes) return;
    }
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(headerFile, header);
    if (existing !== proposed.text) fs.writeFileSync(propertiesFile, proposed.text);
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(propertiesFile)));
    void vscode.window.showInformationMessage(proposed.others > 0
      ? L(`本体の C の IntelliSense の構成「${CONFIGURATION_NAME}」を作りました。ほかの構成もあるので、コマンド「C/C++: 構成の選択」で選んでください。`, `Made the configuration "${CONFIGURATION_NAME}" for the built-in C's IntelliSense. There are others: pick it with "C/C++: Select a Configuration".`)
      : L(`本体の C の IntelliSense の構成「${CONFIGURATION_NAME}」を作りました（.vscode/${HEADER_NAME} を全部のファイルの前に読みます）。`, `Made the configuration "${CONFIGURATION_NAME}" for the built-in C's IntelliSense (.vscode/${HEADER_NAME} is read before every file).`));
  } catch (error) {
    void vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error));
  }
}
