// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/cli/options.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The command line's arguments, and where it finds the emulator: arguments, environment,
// the user's own VS Code settings, PATH and the installed places, and the emulator beside
// this repository. Settings of the folder being worked on are not read: they could name
// any program.
import * as fs from "node:fs";
import * as path from "node:path";
import { AssemblyError, evaluate } from "../asm/expression";
import { plainJson } from "../jsonc";
import { L } from "../l10n";
import { EmulatorFolder, coreName, emulatorInstalled, emulatorOnPath, hasDebugger, inEmulatorFolder, places } from "../setup/find";
import { GuessedMachine, missingRom, romForMachine } from "../emu/machineGuess";
import { MachineConfig } from "../emu/prepare";
import { DEFAULT_C_OPTIONS, findZcc } from "../c/zcc";
import { DEFAULT_LINK_OPTIONS, findSdas, SdasTools } from "../asm/sdas";

/** A mistake in how the command was given, or something it needs is missing. */
export class UsageError extends Error {}

export interface Arguments {
  readonly words: string[];
  readonly options: Map<string, string[]>;
}

/** Options that stand alone; the others take a value ("--rom G815" or "--rom=G815"). */
const ALONE = new Set(["json", "help", "force", "start-record", "no-screen", "no-labels", "no-addresses", "no-bytes"]);
/** The short options, as g850asm and g850dasm have them. */
const SHORT: Readonly<Record<string, string>> = { h: "help", o: "out", f: "format", l: "listing", s: "symbols", I: "include", D: "define", output: "out" };

export function parseArguments(args: readonly string[], known: ReadonlySet<string>): Arguments {
  const words: string[] = [], options = new Map<string, string[]>();
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--") { words.push(...args.slice(i + 1)); break; }
    if (!/^--?[a-z]/i.test(a)) { words.push(a); continue; }
    const m = /^--?([^=]+)(?:=(.*))?$/s.exec(a)!;
    const name = SHORT[m[1]] ?? m[1];
    if (!known.has(name) && name !== "help") throw new UsageError(L(`知らないオプションです: ${a}`, `Unknown option: ${a}`));
    let value = m[2] ?? "";
    if (m[2] !== undefined && ALONE.has(name)) {
      if (!/^(true|false)$/i.test(value)) throw new UsageError(L(`--${name} に値は付きません: ${a}`, `--${name} takes no value: ${a}`));
      if (/^false$/i.test(value)) continue;
    }
    if (m[2] === undefined && !ALONE.has(name)) {
      const next = /^--([a-z][a-z-]*)(?:=|$)/i.exec(args[i + 1] ?? "");
      if (i + 1 >= args.length || (next && (known.has(next[1]) || ALONE.has(next[1])))) throw new UsageError(L(`${a} に値がありません。`, `${a} has no value.`));
      value = args[++i];
    }
    options.set(name, [...(options.get(name) ?? []), value]);
  }
  return { words, options };
}

export const last = (a: Arguments, name: string): string | undefined => a.options.get(name)?.at(-1);

export function numberOption(a: Arguments, name: string, or: number): number {
  const text = last(a, name);
  if (text === undefined) return or;
  const n = Number(text);
  if (text.trim() === "" || !Number.isFinite(n) || n < 0) throw new UsageError(L(`--${name} は 0 以上の数です: ${text}`, `--${name} takes a number: ${text}`));
  return n;
}

/** An address: always hexadecimal, as g850asm and g850dasm take them (100, $100, &H100, 0x100, 100h). */
export function addressOption(a: Arguments, name: string): number | undefined {
  const text = last(a, name);
  if (text === undefined) return undefined;
  const m = /^(?:\$|&H?|0x)?([0-9A-F]{1,5})h?$/i.exec(text.trim());
  const n = m ? parseInt(m[1], 16) : NaN;
  if (!(n >= 0 && n <= 0xffff)) throw new UsageError(L(`--${name} は 16 進のアドレス（0000〜FFFF）です: ${text}`, `--${name} takes a hexadecimal address (0000-FFFF): ${text}`));
  return n;
}

/** A number as a source writes it ($FF, 0FFh, 'A', 1+2). */
export function expressionValue(text: string, what: string): number {
  try { return Number(evaluate(text.replace(/&H(?=[0-9A-F])/gi, "$"), name => { throw new AssemblyError(L(`名前は使えません: ${name}`, `A name cannot be used: ${name}`)); }, 0)); }
  catch (error) { throw new UsageError(`${what}: ${error instanceof Error ? error.message : String(error)}`); }
}

/** -D name=value, as g850asm has them. */
export function defines(a: Arguments): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of a.options.get("define") ?? []) {
    const m = /^([A-Za-z_.][A-Za-z_0-9.]*)(?:=(.+))?$/.exec(d);
    if (!m) throw new UsageError(L(`--define は 名前=値 です: ${d}`, `--define is name=value: ${d}`));
    if (Object.keys(out).some(k => k.toUpperCase() === m[1].toUpperCase())) throw new UsageError(L(`--define の名前が重なっています: ${m[1]}`, `Duplicate --define name: ${m[1]}`));
    out[m[1]] = expressionValue(m[2] ?? "1", `--define ${d}`);
  }
  return out;
}

/** The extension's folder: this file is out/cli/options.js in it. */
export const extensionRoot = path.resolve(__dirname, "..", "..");

function userSettings(env: NodeJS.ProcessEnv): Record<string, unknown> {
  const base = process.platform === "win32" ? env.APPDATA : process.platform === "darwin" ? path.join(env.HOME ?? "", "Library", "Application Support") : path.join(env.HOME ?? "", ".config");
  if (!base) return {};
  try { return JSON.parse(plainJson(fs.readFileSync(path.join(base, "Code", "User", "settings.json"), "utf8"))) as Record<string, unknown>; } catch { return {}; }
}

export interface Found { server: string; emulator?: string; core?: string; rom?: string; from: string; romFolders: string[] }

export function find(a: Arguments, env: NodeJS.ProcessEnv = process.env): Found {
  const settings = userSettings(env);
  const set = (key: string): string | undefined => { const v = settings[`pcG850.${key}`]; return typeof v === "string" && v.trim() && !v.includes("${") ? v.trim() : undefined; };
  const beside = path.resolve(extensionRoot, "..", "..", "..", "Emulator");
  const where = places([], env);
  // What is said goes first; of the places looked in, one that has all that is needed.
  const said: Array<[string, string | undefined]> = [["--emulator", last(a, "emulator")], ["G850_EMULATOR", env.G850_EMULATOR], [L("VS Code の設定", "VS Code's settings"), set("emulatorPath")]];
  const looked: Array<[string, string | undefined]> = [["PATH", emulatorOnPath(where)], [L("インストール先", "installed"), emulatorInstalled(where)], [L("リポジトリの隣", "beside the repository"), fs.existsSync(beside) ? beside : undefined]];
  const whole = ([, f]: [string, string | undefined]): boolean => { const i = f ? inEmulatorFolder(f, where) : {}; return !!i.core && hasDebugger(i.core) && !!i.rom; };
  const [from, emulator] = said.find(([, f]) => f) ?? looked.find(whole) ?? looked.find(([, f]) => f) ?? ["", undefined];
  const inside: EmulatorFolder = emulator ? inEmulatorFolder(path.resolve(emulator), where) : {};
  const rom = romFile(last(a, "rom"), inside.rom) ?? env.G850_ROM ?? set("romPath") ?? inside.rom;
  return {
    server: last(a, "server") ?? set("serverPath") ?? path.join(extensionRoot, "out", "server", process.platform === "win32" ? "g850dbg.exe" : "g850dbg.dll"),
    emulator, core: last(a, "core") ?? env.G850_CORE ?? set("corePath") ?? inside.core, rom, from,
    // Where the ROM of the machine an INCLUDE tells is looked for: beside G850_ROM and the setting, and the emulator's rom folder.
    romFolders: [env.G850_ROM, set("romPath"), inside.rom].filter((f): f is string => !!f).map(f => path.dirname(path.resolve(f)))
  };
}

/**
 * z88dk's zcc for C (.c): --zcc, G850_ZCC, the user's setting pcG850.c.zccPath, else one on PATH (undefined: none).
 * The options are those of the setting pcG850.c.options, else the extension's.
 */
export function cSettings(a: Arguments, env: NodeJS.ProcessEnv = process.env): { zcc?: string; options: readonly string[]; compiler: string } {
  const settings = userSettings(env);
  const setting = settings["pcG850.c.zccPath"], options = settings["pcG850.c.options"], chosen = settings["pcG850.c.compiler"];
  const given = last(a, "zcc") ?? (env.G850_ZCC?.trim() || undefined) ?? (typeof setting === "string" && setting.trim() && !setting.includes("${") ? setting.trim() : undefined);
  // Which compiler a .c file is for: --compiler, the user's setting pcG850.c.compiler, else judged from the source.
  const compiler = last(a, "compiler") ?? (typeof chosen === "string" ? chosen : "auto");
  if (!["auto", "builtin", "z88dk"].includes(compiler)) throw new UsageError(L(`--compiler は auto、builtin、z88dk のどれかです: ${compiler}`, `--compiler is auto, builtin or z88dk: ${compiler}`));
  return { zcc: findZcc(given, env), options: Array.isArray(options) && options.every(o => typeof o === "string") ? options as string[] : DEFAULT_C_OPTIONS, compiler };
}

/**
 * The syntax of assembly sources and the assembler that runs them: --syntax and --assembler, else the user's settings
 * pcG850.asm.syntax and pcG850.asm.assembler (src/asm/builtinSyntax.ts, src/emu/builtinAsm.ts). `assembler` is
 * undefined when neither says (a test file's "assembler" decides, else g850asm).
 */
export function asmSettings(a: Arguments, env: NodeJS.ProcessEnv = process.env): { syntax: string; assembler?: "builtin" | "g850asm" } {
  const settings = userSettings(env);
  const chosen = settings["pcG850.asm.syntax"], machine = settings["pcG850.asm.assembler"];
  const syntax = last(a, "syntax") ?? (typeof chosen === "string" ? chosen : "auto");
  if (!["auto", "builtin", "g850asm", "sdas"].includes(syntax)) throw new UsageError(L(`--syntax は auto、builtin、g850asm、sdas のどれかです: ${syntax}`, `--syntax is auto, builtin, g850asm or sdas: ${syntax}`));
  const assembler = last(a, "assembler") ?? (machine === "builtin" ? "builtin" : undefined);
  if (assembler !== undefined && !["builtin", "g850asm"].includes(assembler)) throw new UsageError(L(`--assembler は builtin か g850asm です: ${assembler}`, `--assembler is builtin or g850asm: ${assembler}`));
  return { syntax, ...(assembler !== undefined ? { assembler: assembler as "builtin" | "g850asm" } : {}) };
}

/**
 * SDCC's sdasz80 and sdldz80 for sources in sdasz80's syntax (src/asm/sdas.ts): --sdcc, G850_SDCC, the user's setting
 * pcG850.sdas.sdccPath, else on PATH or where SDCC's installer puts them (undefined: none). The link options are those
 * of the setting pcG850.sdas.linkOptions, else the extension's (-b _CODE=0x100).
 */
export function sdasSettings(a: Arguments, env: NodeJS.ProcessEnv = process.env): { tools?: SdasTools; sdcc?: string; linkOptions: readonly string[] } {
  const settings = userSettings(env);
  const setting = settings["pcG850.sdas.sdccPath"], options = settings["pcG850.sdas.linkOptions"];
  const given = last(a, "sdcc") ?? (env.G850_SDCC?.trim() || undefined) ?? (typeof setting === "string" && setting.trim() && !setting.includes("${") ? setting.trim() : undefined);
  const tools = findSdas(given, env);
  return { tools, sdcc: tools ? path.dirname(tools.sdas) : given, linkOptions: Array.isArray(options) && options.every(o => typeof o === "string") ? options as string[] : DEFAULT_LINK_OPTIONS };
}

/** --rom takes a file, or a part of the name of one beside the usual ROM ("G815", "850S"). */
function romFile(given: string | undefined, usual: string | undefined): string | undefined {
  if (!given || fs.existsSync(given) || !usual) return given;
  const folder = path.dirname(usual);
  const found = fs.readdirSync(folder).filter(f => /\.rom$/i.test(f) && f.toUpperCase().includes(given.toUpperCase())).sort((x, y) => x.length - y.length || x.localeCompare(y));
  return found.length > 0 ? path.join(folder, found[0]) : given;
}

/**
 * The machine to start. Of the ROMs, --rom goes first; then the machine the program's INCLUDE tells
 * (e200.inc, g815.inc), its ROM looked for in found.romFolders; then G850_ROM, the setting and the emulator's.
 */
export function machine(a: Arguments, guessed?: GuessedMachine): MachineConfig {
  const found = find(a);
  if (guessed && last(a, "rom") === undefined) {
    const rom = romForMachine(guessed, found.romFolders);
    if (!rom) throw new UsageError(missingRom(guessed, found.romFolders));
    return { ...machine({ ...a, options: new Map([...a.options, ["rom", [rom]]]) }), machine: guessed };
  }
  if (process.platform !== "win32") throw new UsageError(L("エミュレータとの連携は Windows で動きます（asm、dis、lint、bin、help は使えます）。", "The emulator works on Windows (asm, dis, lint, bin and help work everywhere)."));
  if (!fs.existsSync(found.server)) throw new UsageError(L(`デバッグサーバーがありません: ${found.server}`, `The debug server is missing: ${found.server}`));
  if (!found.core || !fs.existsSync(found.core)) throw new UsageError(L(`エミュレータ（${coreName(process.platform)}）が見つかりません。--emulator フォルダ、環境変数 G850_EMULATOR、VS Code の設定 pcG850.emulatorPath のどれかで指定してください。`, `The emulator (${coreName(process.platform)}) was not found. Give --emulator FOLDER, G850_EMULATOR in the environment, or the VS Code setting pcG850.emulatorPath.`));
  if (!found.rom || !fs.existsSync(found.rom)) throw new UsageError(found.rom
    ? L(`ROM が見つかりません: ${found.rom}`, `The ROM was not found: ${found.rom}`)
    : L(`${found.emulator ?? found.core} に ROM（*.ROM）がありません。ROM のあるエミュレータのフォルダを --emulator、環境変数 G850_EMULATOR、VS Code のユーザー設定 pcG850.emulatorPath のどれかで指定するか、--rom で ROM を指定してください。`, `${found.emulator ?? found.core} has no ROM (*.ROM). Name the folder of an emulator with ROMs by --emulator, G850_EMULATOR in the environment or the VS Code user setting pcG850.emulatorPath, or the ROM by --rom.`));
  return { server: found.server, core: found.core, rom: found.rom };
}
