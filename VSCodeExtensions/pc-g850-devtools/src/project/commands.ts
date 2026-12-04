// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/project/commands.ts (2026-12-01) and made over for the PC-G850 (Z80).
// "New program", "New dot picture", "Copy include files" and "Place the skill for AI".
import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import { installSkill } from "../cli/skill";
import { ownIncludeFolder } from "../emu/config";
import { L } from "../l10n";
import { encodeLcd, HEIGHT, WIDTH } from "../lcd/lcdFile";
import { emptySprite, encodeSpr } from "../lcd/sprFile";
import { isProgramName, templates } from "./templates";

async function exists(uri: vscode.Uri): Promise<boolean> {
  try { await vscode.workspace.fs.stat(uri); return true; } catch { return false; }
}

/** The folder new files go in: the one clicked in the Explorer, or one the user picks. */
async function newProgramFolder(resource: vscode.Uri | undefined): Promise<vscode.Uri | undefined> {
  if (resource?.scheme === "file") {
    const stat = await vscode.workspace.fs.stat(resource);
    return stat.type & vscode.FileType.Directory ? resource : vscode.Uri.joinPath(resource, "..");
  }
  const active = vscode.window.activeTextEditor?.document.uri;
  const start = vscode.workspace.workspaceFolders?.[0]?.uri ?? (active?.scheme === "file" ? vscode.Uri.joinPath(active, "..") : undefined);
  const picked = await vscode.window.showOpenDialog({
    canSelectFolders: true, canSelectFiles: false, defaultUri: start,
    title: L("作成先のフォルダ", "Folder for the new files"), openLabel: L("ここに作成", "Make It Here")
  });
  return picked?.[0];
}

export async function newProgram(resource?: vscode.Uri): Promise<void> {
  const kind = await vscode.window.showQuickPick(templates().map(t => ({ label: `$(${t.icon}) ${t.label}`, detail: t.detail, template: t })), {
    title: L("新しいプログラム: テンプレート", "New program: template")
  });
  if (!kind) return;
  const folder = await newProgramFolder(resource);
  if (!folder) return;
  const name = await vscode.window.showInputBox({
    title: L("新しいプログラム: 名前", "New program: name"),
    prompt: L("英字で始まる 8 文字までの英数字と _", "Up to 8 letters, digits and _, a letter first"),
    value: kind.template.id === "game" ? "game" : "prog",
    validateInput: async value => {
      if (!isProgramName(value)) return L("英字で始まる 8 文字までの英数字と _ にしてください。", "Use up to 8 letters, digits and _, a letter first.");
      for (const f of kind.template.files(value)) if (await exists(vscode.Uri.joinPath(folder, f.name))) return L(`${f.name} は既に存在します。`, `${f.name} already exists.`);
      return undefined;
    }
  });
  if (!name) return;
  const files = kind.template.files(name);
  try {
    for (const f of files) await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(folder, f.name), typeof f.content === "string" ? Buffer.from(f.content, "utf8") : f.content);
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.joinPath(folder, files[0].name)));
  } catch (error) {
    void vscode.window.showErrorMessage(L(`プログラムを作成できませんでした: ${error instanceof Error ? error.message : String(error)}`, `Could not make the program: ${error instanceof Error ? error.message : String(error)}`));
    return;
  }
  const made = L(`${files.map(f => f.name).join("、")} を作成しました。`, `Made ${files.map(f => f.name).join(", ")}.`);
  // Running it is the emulator's (pcG850.runFile), when the extension has it.
  const canRun = (await vscode.commands.getCommands(true)).includes("pcG850.runFile");
  const run = L("実行", "Run");
  const choice = await vscode.window.showInformationMessage(made, ...(canRun ? [run] : []));
  if (choice === run) await vscode.commands.executeCommand("pcG850.runFile", vscode.Uri.joinPath(folder, files[0].name));
}

/** Makes an empty sprite or picture, and opens it in the dot editor. */
export async function newPicture(resource?: vscode.Uri): Promise<void> {
  const sizes: Array<[number, number]> = [[8, 8], [6, 8], [12, 8], [16, 8], [16, 16], [24, 16], [24, 24], [32, 32]];
  const kind = await vscode.window.showQuickPick([
    ...sizes.map(([w, h]) => ({ label: `$(person) ${L("キャラクタ", "Sprite")} ${w}×${h}`, description: ".spr", extension: "spr", bytes: encodeSpr(emptySprite(w, h)) })),
    { label: `$(device-mobile) ${L("画面の絵", "Screen picture")} ${WIDTH}×${HEIGHT}`, description: ".lcd", extension: "lcd", bytes: encodeLcd(new Uint8Array(WIDTH * HEIGHT)) }
  ], { title: L("新しいドット絵（キャラクタの大きさは後で変えられます）", "New dot picture (a sprite's size can be changed later)") });
  if (!kind) return;
  const folder = await newProgramFolder(resource);
  if (!folder) return;
  const name = await vscode.window.showInputBox({
    title: L("新しいドット絵: 名前", "New dot picture: name"), value: kind.extension === "spr" ? "player" : "title",
    validateInput: async value => {
      if (!/^[A-Za-z0-9_-]+$/.test(value)) return L("英数字と _ - にしてください。", "Use letters, digits, _ and -.");
      return await exists(vscode.Uri.joinPath(folder, `${value}.${kind.extension}`)) ? L(`${value}.${kind.extension} は既に存在します。`, `${value}.${kind.extension} already exists.`) : undefined;
    }
  });
  if (!name) return;
  const uri = vscode.Uri.joinPath(folder, `${name}.${kind.extension}`);
  await vscode.workspace.fs.writeFile(uri, kind.bytes);
  await vscode.commands.executeCommand("vscode.open", uri);
}

/** Copies the extension's include files next to a source, for g850asm and to change them. */
export async function copyIncludes(resource?: vscode.Uri): Promise<void> {
  const from = ownIncludeFolder();
  const names = (await fs.promises.readdir(from)).filter(f => f.endsWith(".inc")).sort();
  const text = new Map<string, string>();
  for (const n of names) text.set(n, (await fs.promises.readFile(path.join(from, n), "utf8")).split(/\r?\n/, 1)[0].replace(/^;\s*[\w.]+:?\s*/, ""));
  const picked = await vscode.window.showQuickPick(names.map(n => ({ label: n, description: text.get(n), picked: false })), {
    canPickMany: true, title: L("コピーする INCLUDE ファイル（コピーしなくても、拡張機能の中のものを INCLUDE できます）", "Include files to copy (the extension's own can be included without copying)")
  });
  if (!picked || picked.length === 0) return;
  const folder = await newProgramFolder(resource ?? (vscode.window.activeTextEditor?.document.uri.scheme === "file" ? vscode.window.activeTextEditor.document.uri : undefined));
  if (!folder) return;
  const done: string[] = [], kept: string[] = [];
  for (const { label } of picked) {
    const target = vscode.Uri.joinPath(folder, label);
    if (await exists(target)) { kept.push(label); continue; }
    await vscode.workspace.fs.writeFile(target, await fs.promises.readFile(path.join(from, label)));
    done.push(label);
  }
  if (done.length > 0) void vscode.window.showInformationMessage(L(`コピーしました: ${done.join("、")}`, `Copied: ${done.join(", ")}`));
  if (kept.length > 0) void vscode.window.showWarningMessage(L(`既に存在するためコピーしませんでした: ${kept.join("、")}`, `Not copied, as they are there already: ${kept.join(", ")}`));
}

/** Puts the skill for AI assistants into a folder of the workspace. */
export async function placeSkill(extension: string, resource?: vscode.Uri): Promise<void> {
  let folder = resource;
  if (!folder) {
    const folders = vscode.workspace.workspaceFolders ?? [];
    folder = folders.length === 1 ? folders[0].uri : folders.length > 1 ? (await vscode.window.showWorkspaceFolderPick())?.uri : undefined;
    if (folders.length === 0) void vscode.window.showInformationMessage(L("先にフォルダを開いてください。", "Open a folder first."));
  }
  if (!folder || folder.scheme !== "file") return;
  try {
    const { written, kept } = installSkill(folder.fsPath, extension, false);
    const replace = L("置き換える", "Replace");
    if (kept.length > 0 && await vscode.window.showWarningMessage(L("中身の違う AI 用スキルがあります（古い版か、書き換えたもの）。新しいものに置き換えますか？", "There is a skill for AI with other contents (an older one, or one you changed). Replace it with the new one?"), { modal: true, detail: kept.map(f => path.relative(folder.fsPath, f)).join("\n") }, replace) === replace)
      written.push(...installSkill(folder.fsPath, extension, true).written);
    void vscode.window.showInformationMessage(written.length > 0
      ? L(`AI 用のスキルを置きました（${written.length} ファイル）。Claude Code、Codex を新しく始めると使えます。`, `Placed the skill for AI (${written.length} files). A new session of Claude Code or Codex uses it.`)
      : kept.length > 0 ? L("AI 用のスキルはそのままです。", "The skill for AI is left as it was.") : L("AI 用のスキルは最新です。", "The skill for AI is up to date."));
  } catch (error) {
    void vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error));
  }
}
