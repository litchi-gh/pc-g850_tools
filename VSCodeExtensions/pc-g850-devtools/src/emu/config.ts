// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/emu/config.ts (2026-12-01) and made over for the PC-G850 (Z80).
// Where g850asm, the include files, g850dbg, the emulator core and the ROM are, from the settings (pcG850.*).
import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import { MachineConfig } from "./prepare";
import { Settings } from "../setup/check";
import { assemblerOnPath, emulatorByItself, EmulatorFolder, inEmulatorFolder, Places, places } from "../setup/find";
import { L } from "../l10n";
import { GuessedMachine, missingRom, romForMachine } from "./machineGuess";
import { DEFAULT_C_OPTIONS, findZcc } from "../c/zcc";
import { DEFAULT_LINK_OPTIONS, findSdas } from "../asm/sdas";
import { chooseSyntax } from "../asm/builtinSyntax";
import { chooseCCompiler, CompilerChoice, readFromDisk, SourceReader } from "../c/builtin";

export class SetupError extends Error {
  constructor(message: string, readonly setting: string, readonly pickFolder = false) { super(message); }
}

export function expand(value: string, scope?: vscode.Uri): string {
  if (!value) return value;
  const folder = (scope && vscode.workspace.getWorkspaceFolder(scope)) ?? vscode.workspace.workspaceFolders?.[0];
  let v = value.replace(/\$\{workspaceFolder\}/g, folder?.uri.fsPath ?? "");
  if (v.startsWith("~")) v = path.join(process.env.USERPROFILE ?? process.env.HOME ?? "", v.slice(1));
  if (!path.isAbsolute(v) && folder) v = path.join(folder.uri.fsPath, v);
  return v;
}

/** Where things are looked for: PATH, the installed places, the workspace. */
export function workspacePlaces(): Places {
  // Nothing of a folder that is not trusted is offered: it would be run at once.
  return places(vscode.workspace.isTrusted === false ? [] : (vscode.workspace.workspaceFolders ?? []).map(f => f.uri.fsPath));
}

/** The g850asm to run: the setting, or the one on PATH. */
export function assemblerFile(scope?: vscode.Uri): string | undefined {
  return expand(vscode.workspace.getConfiguration("pcG850.asm", scope).get<string>("assemblerPath", "").trim(), scope) || assemblerOnPath(workspacePlaces());
}

/** The emulator's folder: the setting, or one on PATH or installed. */
function emulatorFolder(scope?: vscode.Uri): string | undefined {
  return expand(vscode.workspace.getConfiguration("pcG850", scope).get<string>("emulatorPath", ""), scope) || emulatorByItself(workspacePlaces());
}

const ownServer = (extensionPath: string): string => path.join(extensionPath, "out", "server", process.platform === "win32" ? "g850dbg.exe" : "g850dbg.dll");

/** The settings as the check of the setup takes them. */
export function setupSettings(extensionPath: string): Settings {
  const scope = vscode.window.activeTextEditor?.document.uri;
  const config = vscode.workspace.getConfiguration("pcG850", scope);
  const get = (key: string): string => expand(config.get<string>(key, "").trim(), scope);
  return { assembler: get("asm.assemblerPath"), emulator: get("emulatorPath"), core: get("corePath"), rom: get("romPath"), server: get("serverPath"), ownServer: ownServer(extensionPath) };
}

export interface Overrides {
  readonly rom?: string;
  readonly state?: string;
  /** The machine a program's INCLUDE tells (e200.inc, g815.inc): its ROM is looked for when no "rom" is given. */
  readonly machine?: GuessedMachine;
}

/** Everything needed to start a machine, or a SetupError naming the setting to fix. */
export function machineConfig(extensionPath: string, scope?: vscode.Uri, overrides: Overrides = {}): MachineConfig {
  const config = vscode.workspace.getConfiguration("pcG850", scope);
  const emulator = emulatorFolder(scope);
  const server = expand(config.get<string>("serverPath", ""), scope) || ownServer(extensionPath);
  if (process.platform !== "win32") throw new SetupError(L("エミュレータとの連携は今のところ Windows だけで動きます。", "The emulator only works on Windows for now."), "pcG850.emulatorPath");
  if (!fs.existsSync(server)) throw new SetupError(L(`デバッグサーバー g850dbg.exe が見つかりません: ${server}（拡張のフォルダで npm run build:server を実行してください）`, `The debug server g850dbg.exe was not found: ${server} (run npm run build:server in the extension's folder)`), "pcG850.serverPath");

  const coreSetting = expand(config.get<string>("corePath", ""), scope);
  const found: EmulatorFolder = emulator ? inEmulatorFolder(emulator, workspacePlaces()) : {};
  const core = coreSetting || found.core;
  if (!core || !fs.existsSync(core)) {
    throw new SetupError(emulator
      ? L(`g850core.dll が見つかりません（${emulator}）。設定 pcG850.corePath で指定してください。`, `g850core.dll was not found (${emulator}). Set it in the setting pcG850.corePath.`)
      : L("PC-G850 エミュレータのフォルダを設定 pcG850.emulatorPath に指定してください（g850core.dll と rom フォルダがある場所）。", "Set the PC-G850 emulator's folder (the one with g850core.dll and the rom folder) in the setting pcG850.emulatorPath."), emulator ? "pcG850.corePath" : "pcG850.emulatorPath", !coreSetting);
  }

  // launch.json's "rom" first, then the machine the INCLUDE tells (its ROM beside the setting's or in the emulator's rom folder), then the setting.
  const setting = expand(config.get<string>("romPath", ""), scope);
  let machine: GuessedMachine | undefined;
  let rom: string | undefined;
  if (!overrides.rom && overrides.machine) {
    const folders = [setting ? path.dirname(setting) : undefined, found.rom ? path.dirname(found.rom) : undefined];
    rom = romForMachine(overrides.machine, folders);
    if (!rom) throw new SetupError(missingRom(overrides.machine, folders), "pcG850.romPath");
    machine = overrides.machine;
  }
  const romSetting = overrides.rom ? expand(overrides.rom, scope) : setting;
  rom ??= romSetting || found.rom;
  if (!rom || !fs.existsSync(rom)) throw new SetupError(romSetting ? L(`ROM が見つかりません: ${romSetting}`, `The ROM was not found: ${romSetting}`) : L("ROM ファイルを設定 pcG850.romPath に指定してください。", "Set the ROM file in the setting pcG850.romPath."), "pcG850.romPath", !romSetting);

  const state = overrides.state ? expand(overrides.state, scope) : undefined;
  if (state && !fs.existsSync(state)) throw new SetupError(L(`状態ファイルが見つかりません: ${state}`, `The state file was not found: ${state}`), "pcG850.emulatorPath");
  return { server, core, rom, state, machine };
}

/**
 * Shows a SetupError with a button to its setting (for the emulator's folder, one to pick
 * it, kept in the user's settings); other errors plainly. Whether to try again.
 */
export async function showSetupError(error: unknown): Promise<boolean> {
  const message = error instanceof Error ? error.message : String(error);
  if (!(error instanceof SetupError)) {
    void vscode.window.showErrorMessage(message);
    return false;
  }
  const check = L("環境を確認", "Check the Setup"), pick = L("フォルダを選択", "Pick the Folder");
  const choice = error.pickFolder ? await vscode.window.showErrorMessage(message, pick, check) : await vscode.window.showErrorMessage(message, check);
  if (choice === check) void vscode.commands.executeCommand("pcG850.checkSetup");
  return choice === pick && await pickEmulatorFolder();
}

async function pickEmulatorFolder(): Promise<boolean> {
  const picked = (await vscode.window.showOpenDialog({
    canSelectFolders: true, canSelectFiles: false,
    title: L("PC-G850 エミュレータのフォルダ（g850core.dll と rom がある場所）", "The PC-G850 emulator's folder (with g850core.dll and rom)"), openLabel: L("このフォルダを使う", "Use This Folder")
  }))?.[0]?.fsPath;
  if (!picked) return false;
  const found = inEmulatorFolder(picked, workspacePlaces());
  const missing = [found.core ? "" : "g850core.dll", found.rom ? "" : L("ROM（rom フォルダの *.ROM）", "a ROM (*.ROM in the rom folder)")].filter(m => m);
  if (missing.length > 0) {
    void vscode.window.showErrorMessage(L(`${picked} に ${missing.join(" と ")} が見つかりません。`, `${picked} does not have ${missing.join(" and ")}.`));
    return false;
  }
  await vscode.workspace.getConfiguration("pcG850").update("emulatorPath", picked, vscode.ConfigurationTarget.Global);
  return true;
}

/** Whether everything to start a machine is set, letting the user pick the emulator's folder if not. */
export async function ensureSetup(extensionPath: string, scope: vscode.Uri | undefined, overrides: Overrides = {}): Promise<boolean> {
  for (;;) {
    try { machineConfig(extensionPath, scope, overrides); return true; } catch (error) {
      // Other mistakes are told by whatever starts the machine.
      if (!(error instanceof SetupError) || !error.pickFolder) return true;
      if (!await showSetupError(error)) return false;
    }
  }
}

let includeFolder = "";
/** The extension's own include files (inc/), looked in last. */
export function setIncludeFolder(folder: string): void { includeFolder = folder; }
export function ownIncludeFolder(): string { return includeFolder; }

/** z88dk's zcc (pcG850.c.zccPath, else G850_ZCC, else PATH; undefined: none) and its options (pcG850.c.options) for a C file. */
export function cOptions(resource: vscode.Uri): { zcc?: string; options: string[] } {
  const config = vscode.workspace.getConfiguration("pcG850.c", resource);
  const setting = expand((config.get<string>("zccPath", "") ?? "").trim(), resource);
  return { zcc: findZcc(setting || undefined), options: config.get<string[]>("options") ?? [...DEFAULT_C_OPTIONS] };
}

/**
 * How the files of a built-in C program are read: an open document with changes not saved as it is in the editor;
 * otherwise the file's bytes (UTF-8, or Shift_JIS when they are not: decodeSource), whatever the editor took them for.
 */
export function documentReader(): SourceReader {
  return file => {
    const open = (vscode.workspace.textDocuments ?? []).find(d => d.uri.scheme === "file" && sameFile(d.uri.fsPath, file));
    if (open?.isDirty) return { text: open.getText(), encoding: "utf8" };
    return readFromDisk(file);
  };
}

const sameFile = (a: string, b: string): boolean => process.platform === "win32" ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);

/** Which compiler a C file is for: launch.json's "compiler", else the setting pcG850.c.compiler ("auto": from the source). */
export function cCompilerFor(file: string, given?: string): CompilerChoice {
  const setting = given && given !== "auto" ? given : vscode.workspace.getConfiguration("pcG850.c", vscode.Uri.file(file)).get<string>("compiler", "auto");
  return chooseCCompiler(documentReader()(file)?.text ?? "", setting);
}

/** Assembler settings (pcG850.asm.*) for a file, with the extension's include files. */
export function assemblerOptions(resource: vscode.Uri): { includeDirectories: string[]; defines: Record<string, number>; syntax: string; linkOptions: string[] } {
  const config = vscode.workspace.getConfiguration("pcG850.asm", resource);
  return {
    // The extension's own: inc, and inc/sdas (for sources in sdasz80's syntax).
    includeDirectories: [...config.get<string[]>("includeDirectories", []).map(dir => expand(dir, resource)), ...(includeFolder ? [includeFolder, path.join(includeFolder, "sdas")] : [])],
    defines: config.get<Record<string, number>>("defines", {}),
    syntax: config.get<string>("syntax", "auto"),
    linkOptions: vscode.workspace.getConfiguration("pcG850.sdas", resource).get<string[]>("linkOptions") ?? [...DEFAULT_LINK_OPTIONS]
  };
}

/**
 * SDCC for a source in sdasz80's syntax (src/asm/sdas.ts): pcG850.sdas.sdccPath, else G850_SDCC, PATH and where its
 * installer puts it (sdcc undefined: none); .include looks in pcG850.asm.includeDirectories and the extension's inc/sdas.
 */
export function sdasOptions(resource: vscode.Uri): { sdcc?: string; includeDirectories: string[]; linkOptions: string[] } {
  const setting = expand((vscode.workspace.getConfiguration("pcG850.sdas", resource).get<string>("sdccPath", "") ?? "").trim(), resource);
  const tools = findSdas(setting || undefined);
  const asm = assemblerOptions(resource);
  return { sdcc: tools ? path.dirname(tools.sdas) : undefined, includeDirectories: [...new Set(asm.includeDirectories)].filter(d => fs.existsSync(d)), linkOptions: asm.linkOptions };
}

/** Whether a source is in sdasz80's syntax (the setting pcG850.asm.syntax, `given` from launch.json, else judged from it). */
export function isSdasSource(file: string, text: string, given?: string): boolean {
  if (/\.(?:c|hex|ihx|bas|basic|g850)$/i.test(file)) return false;
  const setting = given ?? vscode.workspace.getConfiguration("pcG850.asm", vscode.Uri.file(file)).get<string>("syntax", "auto");
  return chooseSyntax(text, setting, file).syntax === "sdas";
}

/**
 * Whether an assembly source is run through the machine's own assembler (src/emu/builtinAsm.ts): `given` (launch.json's
 * "assembler", a test file's), else the setting pcG850.asm.assembler. It is then read in the built-in assembler's syntax.
 */
export function usesBuiltinAssembler(file: string, given?: string): boolean {
  const choice = given ?? vscode.workspace.getConfiguration("pcG850.asm", vscode.Uri.file(file)).get<string>("assembler", "g850asm");
  return choice === "builtin";
}
