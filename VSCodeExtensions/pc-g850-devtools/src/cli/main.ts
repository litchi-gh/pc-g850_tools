#!/usr/bin/env node
// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/cli/main.ts (2026-12-01) and made over for the PC-G850 (Z80).
// g850: what the extension does, from a command line (bin/g850, bin/g850.cmd). It is for
// programs that cannot press F5: scripts, and Claude Code, Codex and the like.
//
// Exit codes: 0 done, 1 the program has mistakes or a test failed, 2 the command was
// given wrongly or something it needs is missing.
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { AsmHost, assemble, lintAsm } from "../asm/assembler";
import { disassemble, DisassemblyError, guessFormat, InputFormat, readImage, SIGNATURE } from "../asm/disassembler";
import { LintIssue } from "../core";
import { pcG850Dialect } from "../dialects/pcG850";
import { charCode, readBasicVariables, variableTop } from "../emu/basic";
import { BasicSession } from "../emu/basicSession";
import { BasicWatch, crashed, waiting } from "../emu/basicState";
import { EmulatorClient } from "../emu/client";
import { guessedLine, machineOfFiles } from "../emu/machineGuess";
import { basicCall, loadProgram, startMachine } from "../emu/prepare";
import { HEX_FILE, hex4, parseNumber, Program } from "../emu/program";
import { machineAssembler, parseTestFile, runTests, TestResult, testTarget, BASIC_FILE } from "../emu/testfile";
import { assembleProgram } from "../emu/builtinAsm";
import type { BuiltinIssue } from "../c/builtin";
import { L, setLanguage } from "../l10n";
import { lint } from "../linter/parser";
import { lookup, words } from "./lookup";
import { addressOption, Arguments, asmSettings, cSettings, defines, expressionValue, extensionRoot, find, last, machine, numberOption, parseArguments, sdasSettings, UsageError } from "./options";
import { buildSdasSync, missingSdas, SdasBuild } from "../asm/sdas";
import { chooseSyntax } from "../asm/builtinSyntax";
import { buildCSync, C_FILE, CBuild, missingZccFor } from "../c/zcc";
import { buildBuiltinProgram, chooseCCompiler, CompilerChoice, readFromDisk } from "../c/builtin";
import { BuiltinCSession, placeText } from "../emu/builtinC";
import { lcdPng } from "./png";
import { intelHex, listingText, symbolText } from "./output";

const print = (text = ""): void => { process.stdout.write(text + "\n"); };
const note = (text: string): void => { process.stderr.write(text + "\n"); };

const host: AsmHost = {
  readText: f => { try { return fs.readFileSync(f, "utf8"); } catch { return undefined; } },
  readBinary: f => { try { return fs.readFileSync(f); } catch { return undefined; } }
};

// What the other parts of the extension give, when they are there: the templates of new
// programs (src/project/templates.ts) and the skill for AI assistants (src/cli/skill.ts).
interface Templates { templates(): Array<{ id: string; label: string; detail: string; files(name: string): Array<{ name: string; content: string | Uint8Array }> }>; isProgramName?(name: string): boolean }
interface Skill {
  installSkill(project: string, extension: string, force: boolean): { written: string[]; kept: string[] };
  guideText(extension: string, topic?: string, command?: string): string | undefined;
  guideTopics(extension: string): string[];
  installStub?(home: string, extension: string, force: boolean): { written: string[]; kept: string[] };
}
function optional<T>(module: string): T | undefined {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  try { return require(module) as T; } catch { return undefined; }
}
const templatesModule = optional<Templates>("../project/templates");
const skillModule = optional<Skill>("./skill");

const MACHINE = ["emulator", "rom", "core", "server"], ASM = ["include", "define", "syntax", "sdcc"];
const COMMANDS: Record<string, { options: string[]; run: (a: Arguments) => Promise<number> | number; usage: string }> = {
  asm: { options: ["out", "format", "listing", "symbols", "org", "fill", "start-record", ...ASM], run: asmCommand, usage: "asm FILE.asm [-o FILE] [-f bin|hex] [--start-record] [-l LISTING] [-s SYMBOLS] [--org ADDRESS] [--fill N] [-I FOLDER] [-D NAME=VALUE] [--syntax auto|builtin|g850asm|sdas]" },
  dis: { options: ["out", "format", "org", "page", "force", "no-labels", "no-addresses", "no-bytes"], run: disCommand, usage: "dis FILE [-f raw|hex|rom] [--org ADDRESS] [--page N] [-o FILE.asm] [--force] [--no-labels] [--no-addresses] [--no-bytes]" },
  lint: { options: ["json", ...ASM], run: lintCommand, usage: "lint FILE|FOLDER..." },
  test: { options: ["json", "only", "zcc", "compiler", "assembler", ...MACHINE, ...ASM], run: testCommand, usage: "test FILE|FOLDER... [--only NAME] [--zcc ZCC] [--sdcc FOLDER] [--compiler auto|builtin|z88dk] [--assembler builtin|g850asm] [--syntax auto|builtin|g850asm|sdas]" },
  run: { options: ["json", "seconds", "keys", "type", "type-file", "basic", "basic-file", "call", "png", "memory", "no-screen", "zcc", "compiler", "assembler", ...MACHINE, ...ASM], run: runCommand, usage: "run FILE.asm|FILE.s|FILE.bas|FILE.c|FILE.ihx [--zcc ZCC] [--sdcc FOLDER] [--compiler auto|builtin|z88dk] [--assembler builtin|g850asm] [--syntax auto|builtin|g850asm|sdas] [--seconds N] [--keys A,B,wait:1] [--type TEXT|--type-file FILE] [--basic LINE|--basic-file FILE] [--call LABEL] [--png FILE] [--memory ADDRESS:LENGTH]" },
  bin: { options: ["json", "out", "format", ...ASM], run: binCommand, usage: "bin FILE.asm|FILE.bas [-o FILE] [-f bin|hex]" },
  help: { options: ["json"], run: helpCommand, usage: "help WORD..." },
  ...(templatesModule ? { new: { options: ["force", "kind"], run: newCommand, usage: `new NAME [FOLDER] [--kind ${templatesModule.templates().map(t => t.id).join("|")}]` } } : {}),
  ...(skillModule ? {
    skill: { options: ["force"], run: skillCommand, usage: "skill [FOLDER]" },
    guide: { options: [], run: guideCommand, usage: "guide [TOPIC]" },
    ...(skillModule.installStub ? { setup: { options: ["force", "home"], run: setupCommand, usage: "setup [--force]" } } : {})
  } : {}),
  check: { options: ["json", ...MACHINE], run: checkCommand, usage: "check" }
};

const read = (file: string): string => {
  try { return fs.readFileSync(file, "utf8").replace(/^﻿/, ""); } catch { throw new UsageError(L(`ファイルを読めません: ${file}`, `Cannot read the file: ${file}`)); }
};

/** g850asm's options; a source the machine's own assembler assembles (--assembler builtin) is read in its syntax. */
const asmOptions = (a: Arguments, machineAsm = asmSettings(a).assembler === "builtin"): { host: AsmHost; includeDirectories: string[]; defines: Record<string, number>; syntax: string; linkOptions: readonly string[] } =>
  ({ host, includeDirectories: includeFolders(a), defines: defines(a), syntax: machineAsm ? "builtin" : asmSettings(a).syntax, linkOptions: sdasSettings(a).linkOptions });
const includeFolders = (a: Arguments): string[] => [...(a.options.get("include") ?? []).map(d => path.resolve(d)), path.join(extensionRoot, "inc"), path.join(extensionRoot, "inc", "sdas")];

/** Whether an assembly source is in sdasz80's syntax (--syntax sdas, the setting, or judged from it): it is built with SDCC. */
const isSdas = (file: string, a: Arguments): boolean =>
  !C_FILE.test(file) && !HEX_FILE.test(file) && !isBasic(file) && asmSettings(a).assembler !== "builtin" && chooseSyntax(readFromDisk(path.resolve(file))?.text ?? "", asmSettings(a).syntax, file).syntax === "sdas";

/** A source for sdasz80 built with SDCC (once a run); without SDCC the command cannot be done. */
const sdasBuilds = new Map<string, SdasBuild>();
function sdasBuild(file: string, a: Arguments): SdasBuild {
  const key = path.resolve(file);
  let build = sdasBuilds.get(key);
  if (!build) {
    const s = sdasSettings(a);
    if (!s.tools) throw new UsageError(missingSdas() + L("コマンドでは --sdcc でも指定できます。", " On the command line, --sdcc names it too."));
    build = buildSdasSync(key, { sdcc: s.sdcc, includeDirectories: sdasIncludes(a), linkOptions: s.linkOptions });
    sdasBuilds.set(key, build);
  }
  return build;
}
/** Where .include looks after the source's folder: -I, the extension's inc and inc/sdas. */
const sdasIncludes = (a: Arguments): string[] => includeFolders(a).filter(d => fs.existsSync(d));

/** Whether an assembly source is assembled by the machine's own assembler (--assembler builtin, or the setting). */
const isMachineAsm = (file: string, a: Arguments): boolean => !C_FILE.test(file) && !HEX_FILE.test(file) && !isBasic(file) && asmSettings(a).assembler === "builtin";

/** The files named, and in the folders named (not node_modules and the like). */
function files(names: readonly string[], wanted: RegExp): string[] {
  const out: string[] = [];
  const walk = (folder: string): void => {
    for (const e of fs.readdirSync(folder, { withFileTypes: true }).sort((x, y) => x.name.localeCompare(y.name))) {
      const f = path.join(folder, e.name);
      if (e.isDirectory()) { if (!/^(node_modules|\.git|\.vscode|out)$/.test(e.name)) walk(f); }
      else if (wanted.test(e.name)) out.push(f);
    }
  };
  for (const n of names) {
    let stat: fs.Stats;
    try { stat = fs.statSync(n); } catch { throw new UsageError(L(`ありません: ${n}`, `Not found: ${n}`)); }
    if (stat.isDirectory()) walk(n); else out.push(n);
  }
  return out;
}

const isBasic = (f: string): boolean => BASIC_FILE.test(f);

/** Which compiler a C file is for: --compiler, the setting pcG850.c.compiler, else judged from the source (src/c/builtin.ts). */
function cChoice(file: string, a: Arguments): CompilerChoice {
  return chooseCCompiler(readFromDisk(path.resolve(file))?.text ?? "", cSettings(a).compiler);
}
/** Whether a file is C for the built-in C (the machine's own compiler: it goes into TEXT and is compiled there). */
const isBuiltinC = (file: string, a: Arguments): boolean => C_FILE.test(file) && cChoice(file, a).compiler === "builtin";

/** A C file built with z88dk's zcc (once a run); without zcc the command cannot be done. */
const cBuilds = new Map<string, CBuild>();
function cBuild(file: string, a: Arguments): CBuild {
  const key = path.resolve(file);
  let build = cBuilds.get(key);
  if (!build) {
    const c = cSettings(a);
    if (!c.zcc) throw new UsageError(missingZccFor(cChoice(file, a).reason) + L("コマンドでは --zcc でも指定できます。", " On the command line, --zcc names it too."));
    build = buildCSync(key, { zcc: c.zcc, options: c.options });
    cBuilds.set(key, build);
  }
  return build;
}

/** Machine code from a file: an Intel HEX (.hex, .ihx, as z88dk writes) as it is, C built with zcc, else a source assembled. */
const machineCode = (file: string, a: Arguments): Program =>
  C_FILE.test(file) ? cBuild(file, a).program! : isSdas(file, a) ? sdasBuild(file, a).program! : HEX_FILE.test(file) ? Program.fromHex(path.resolve(file), read(file)) : Program.build(path.resolve(file), read(file), asmOptions(a));

// --- asm, dis ----------------------------------------------------------------

const samePath = (a: string, b: string): boolean => {
  const [x, y] = [path.resolve(a), path.resolve(b)];
  return process.platform === "linux" ? x === y : x.toLowerCase() === y.toLowerCase();
};

/** Refuses outputs that are files the program is made of. */
function keepSources(targets: readonly string[], sources: readonly string[]): void {
  const over = targets.find(t => sources.some(s => samePath(s, t)));
  if (over) throw new UsageError(L(`プログラムが使うファイルを上書きします: ${over}（-o で別の名前にしてください）`, `Would overwrite a file the program uses: ${over} (name another with -o)`));
}

/** Writes all of the files or, when one cannot be written, none. */
function writeAll(files: ReadonlyArray<readonly [string, string | Uint8Array]>): void {
  const staged: Array<[string, string]> = [];
  try {
    for (const [to, data] of files) {
      if (fs.existsSync(to) && fs.statSync(to).isDirectory()) throw new UsageError(L(`出力がフォルダです: ${to}`, `The output is a folder: ${to}`));
      fs.mkdirSync(path.dirname(path.resolve(to)), { recursive: true });
      // NUL, /dev/null and the like are written to, and not replaced.
      const device = process.platform === "win32" && /^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(path.basename(to));
      if (device || (fs.existsSync(to) && !fs.statSync(to).isFile())) { fs.writeFileSync(device ? "\\\\.\\" + path.basename(to) : to, data); continue; }
      const temp = `${path.resolve(to)}.${process.pid}-${staged.length}.tmp`;
      staged.push([temp, to]);
      fs.writeFileSync(temp, data);
    }
    for (const [temp, to] of staged) fs.renameSync(temp, to);
  } finally { for (const [temp] of staged) fs.rmSync(temp, { force: true }); }
}

/** Assembles a file as g850asm does; the errors are told and give undefined. */
function assembleFile(a: Arguments, file: string) {
  const fill = last(a, "fill") === undefined ? 0 : expressionValue(last(a, "fill")!, "--fill");
  if (!Number.isInteger(fill) || fill < 0 || fill > 255) throw new UsageError(L("--fill は 0〜255 です。", "--fill is 0 to 255."));
  const result = assemble(read(file), { filePath: path.resolve(file), ...asmOptions(a), origin: addressOption(a, "org"), fill });
  // The built-in assembler's sources start at 0100H (or their ORG) and have no names from outside, as on the machine.
  if (result.syntax === "builtin" && last(a, "org") !== undefined) throw new UsageError(L("内蔵アセンブラの書式（--syntax builtin）には --org は使えません（ORG がなければ 0100H からです）。", "--org is not for the built-in assembler's syntax (--syntax builtin): without ORG it starts at 0100H."));
  if (result.syntax === "builtin" && Object.keys(defines(a)).length > 0) throw new UsageError(L("内蔵アセンブラの書式（--syntax builtin）には -D は使えません。", "-D is not for the built-in assembler's syntax (--syntax builtin)."));
  for (const w of result.issues.filter(i => i.severity === "warning" && result.syntax === "builtin")) note(`${file}:${w.range.line + 1}:${w.range.start + 1}: warning ${w.code}: ${w.message}`);
  const errors = result.issues.filter(i => i.severity === "error");
  for (const i of errors) note(`${file}:${i.range.line + 1}:${i.range.start + 1}: ${i.code}: ${i.message}`);
  return errors.length > 0 ? undefined : result;
}

function asmCommand(a: Arguments): number {
  if (a.words.length !== 1) throw new UsageError(L("ファイルを 1 つ指定してください。", "Name one file."));
  const file = a.words[0], format = last(a, "format") ?? "bin";
  if (!["bin", "hex"].includes(format)) throw new UsageError(L("--format は bin か hex です。", "--format is bin or hex."));
  const startRecord = last(a, "start-record") !== undefined;
  if (startRecord && format !== "hex") throw new UsageError(L("--start-record は -f hex のときだけです。", "--start-record is for -f hex."));
  const out = last(a, "out") ?? file.replace(/\.[^./\\]*$/, "") + (format === "bin" ? ".bin" : ".ihx");
  const targets = [out, last(a, "listing"), last(a, "symbols")].filter((t): t is string => t !== undefined);
  if (targets.some((t, i) => targets.some((u, k) => k !== i && samePath(t, u)))) throw new UsageError(L("出力、リスト、シンボルは別のファイルにしてください。", "Output, listing and symbols must have different paths."));
  const result = assembleFile(a, file);
  if (!result) return 1;
  if (startRecord && result.run === undefined) {
    const why = result.issues.find(i => i.code !== undefined && /END/.test(i.message));
    note(why ? `${file}:${why.range.line + 1}:${why.range.start + 1}: ${why.code}: ${why.message}` : L("--start-record には、END と番地（END START など）が要ります。", "--start-record needs END with an address (END START)."));
    return 1;
  }
  keepSources(targets, result.inputFiles);
  const listing = last(a, "listing"), symbols = last(a, "symbols");
  const outputs: Array<[string, string | Uint8Array]> = [[out, format === "bin" ? result.binary : intelHex(result, startRecord)]];
  if (listing !== undefined) outputs.push([listing, listingText(result, f => read(f))]);
  if (symbols !== undefined) outputs.push([symbols, symbolText(result)]);
  writeAll(outputs);
  print(`OK: ${result.binary.length} bytes, origin=${hex4(result.origin)}h -> ${path.resolve(out)}`);
  return 0;
}

function disCommand(a: Arguments): number {
  if (a.words.length !== 1) throw new UsageError(L("ファイルを 1 つ指定してください。", "Name one file."));
  const file = a.words[0];
  let data: Buffer;
  try { data = fs.readFileSync(file); } catch { throw new UsageError(L(`ファイルを読めません: ${file}`, `Cannot read the file: ${file}`)); }
  const given = last(a, "format")?.toLowerCase();
  if (given !== undefined && !["raw", "bin", "hex", "ihex", "rom"].includes(given)) throw new UsageError(L("--format は raw、hex、rom のどれかです。", "--format is raw, hex or rom."));
  const pageText = last(a, "page");
  if (pageText !== undefined && !/^\d+$/.test(pageText)) throw new UsageError(L(`--page は頁の番号です: ${pageText}`, `--page takes a page number: ${pageText}`));
  const page = pageText === undefined ? undefined : Number(pageText);
  const format: InputFormat = given === "raw" || given === "bin" ? "raw" : given === "hex" || given === "ihex" ? "hex" : given === "rom" || page !== undefined ? "rom" : guessFormat(file);
  const out = last(a, "out") ?? (page === undefined ? file.replace(/\.[^./\\]*$/, "") + ".asm" : `${file.replace(/\.[^./\\]*$/, "")}_p${String(page).padStart(2, "0")}.asm`);
  if (samePath(out, file)) throw new UsageError(L("入力を上書きします。-o で出力を指定してください。", "Would overwrite the input: name the output with -o."));
  // HELLO.BIN made from hello.asm leads back to hello.asm: a source must not be lost to a default name.
  if (last(a, "out") === undefined && last(a, "force") === undefined && fs.existsSync(out) && !read(out).startsWith(SIGNATURE))
    throw new UsageError(L(`${out} は逆アセンブラの出力ではないので上書きしません。-o で別の名前にするか、--force を付けてください。`, `${out} was not written by the disassembler. Name the output with -o, or replace it with --force.`));
  const on = (name: string): boolean => last(a, `no-${name}`) === undefined;
  try {
    const result = disassemble(readImage(data, format, addressOption(a, "org"), page), { labels: on("labels"), addresses: on("addresses"), bytes: on("bytes") });
    writeAll([[out, result.source]]);
    const bytes = result.image.segments.reduce((n, s) => n + s.data.length, 0);
    print(`OK: ${bytes} bytes, origin=${hex4(result.image.segments[0]?.origin ?? 0)}h, ${result.instructions} instructions, ${result.dataBytes} DB bytes -> ${path.resolve(out)}`);
    return 0;
  } catch (error) {
    if (!(error instanceof DisassemblyError)) throw error;
    note(error.message);
    return 1;
  }
}

// --- lint -------------------------------------------------------------------

function issuesOf(file: string, a: Arguments): LintIssue[] {
  // An Intel HEX is not a source: what is wrong in it is in its Program's errors.
  if (HEX_FILE.test(file)) return Program.fromHex(path.resolve(file), read(file)).result.issues;
  const text = read(file);
  return isBasic(file) ? lint(text, pcG850Dialect, { requireLineNumbers: true, checkMissingTargets: true }) : lintAsm(text, { filePath: path.resolve(file), ...asmOptions(a) });
}

function lintCommand(a: Arguments): number {
  if (a.words.length === 0) throw new UsageError(L("ファイルを指定してください。", "Name a file."));
  // Include files are parts of programs: only a program itself is looked at in a folder.
  const list = files(a.words, /\.(asm|s|bas|basic)$/i);
  const found = list.flatMap(f => issuesOf(f, a).map(i => ({ file: f, line: i.range.line + 1, column: i.range.start + 1, severity: i.severity, code: i.code, message: i.message })));
  const errors = found.filter(i => i.severity === "error").length;
  if (last(a, "json") !== undefined) print(JSON.stringify({ files: list.length, errors, issues: found }, undefined, 1));
  else {
    for (const i of found) print(`${i.file}:${i.line}:${i.column}: ${i.severity} ${i.code}: ${i.message}`);
    print(L(`${list.length} ファイル、エラー ${errors} 件、そのほか ${found.length - errors} 件`, `${list.length} files, ${errors} errors, ${found.length - errors} others`));
  }
  return errors > 0 ? 1 : 0;
}

// --- test -------------------------------------------------------------------

async function testCommand(a: Arguments): Promise<number> {
  const list = files(a.words.length > 0 ? a.words : ["."], /\.g850test\.json$/i);
  if (list.length === 0) throw new UsageError(L("*.g850test.json がありません。", "There is no *.g850test.json."));
  const config = machine(a), json = last(a, "json") !== undefined;
  const only = a.options.get("only"), all: Array<TestResult & { file: string }> = [];
  // Tests of C are skipped without z88dk's zcc (it is not in the extension).
  const c = cSettings(a), skipped: string[] = [];
  for (const file of list) {
    const failed = (messages: string[]): void => { all.push({ file, name: path.basename(file), passed: false, messages, durationMs: 0 }); if (!json) print(`✕ ${file}\n    ${messages.join("\n    ")}`); };
    let client: EmulatorClient | undefined;
    try {
      const spec = parseTestFile(read(file), { builtinC: p => isBuiltinC(path.resolve(path.dirname(file), p), a) });
      if (only && spec.tests.length > 0 && !spec.tests.some(t => only.includes(t.name))) continue;
      const source = path.resolve(path.dirname(file), spec.program);
      if (!fs.existsSync(source)) { failed([L(`プログラムがありません: ${source}`, `The program is missing: ${source}`)]); continue; }
      if (C_FILE.test(source) && !c.zcc && !isBuiltinC(source, a)) { skipped.push(file); if (!json) print(`- ${file}\n    ${L("z88dk の zcc がないので飛ばしました。", "Skipped: z88dk's zcc is not there.")}`); continue; }
      // Tests of a source for sdasz80 are skipped without SDCC (it is not in the extension either).
      const sdas = isSdas(source, a);
      if (sdas && !sdasSettings(a).tools) { skipped.push(file); if (!json) print(`- ${file}\n    ${L("SDCC の sdasz80 がないので飛ばしました。", "Skipped: SDCC's sdasz80 is not there.")}`); continue; }
      // An assembly source the machine's own assembler assembles (--assembler, the test file's "assembler") is read in its syntax.
      const machineAsm = machineAssembler(source, spec, asmSettings(a).assembler);
      const program = sdas ? sdasTarget(source, a) : testTarget(source, read(source), () => asmOptions(a, machineAsm), () => ({ zcc: c.zcc, options: c.options, compiler: c.compiler }));
      if (program.errors.length > 0) { failed([...program.errors]); continue; }
      if (spec.tests.length === 0) { failed([L("テストがありません（\"tests\" が空です）。", "It has no tests (\"tests\" is empty).")]); continue; }
      if (!json) print(file);
      // An assembly program that includes e200.inc or g815.inc runs on that machine's ROM (unless --rom says).
      const guessed = program instanceof Program ? machineOfFiles(program.inputFiles) : undefined;
      const used = guessed ? machine(a, guessed) : config;
      if (used.machine && !json) print(`  ${guessedLine(used.machine, used.rom)}`);
      client = await startMachine(used);
      await runTests(client, program, spec, {
        folder: path.dirname(file), only: only ? new Set(only) : undefined, assembler: machineAsm ? "builtin" : "g850asm",
        onResult: r => { all.push({ ...r, file }); if (!json) print(`  ${r.passed ? "✓" : "✕"} ${r.name}${r.messages.map(m => `\n      ${m.replace(/\n/g, "\n      ")}`).join("")}`); }
      });
    } catch (error) {
      failed([error instanceof Error ? error.message : String(error)]);
    } finally { client?.dispose(); }
  }
  if (all.length === 0 && skipped.length === 0) throw new UsageError(L("--only の名前のテストがありません。", "There is no test of the name given with --only."));
  const bad = all.filter(r => !r.passed).length;
  if (json) print(JSON.stringify({ passed: all.length - bad, failed: bad, ...(skipped.length > 0 ? { skipped } : {}), tests: all }, undefined, 1));
  else print(L(`成功 ${all.length - bad} 件、失敗 ${bad} 件`, `${all.length - bad} passed, ${bad} failed`) + (skipped.length > 0 ? L(`、飛ばしたファイル ${skipped.length} 個`, `, ${skipped.length} file(s) skipped`) : ""));
  return bad > 0 ? 1 : 0;
}

/** A source for sdasz80, built with SDCC, as a test's program (its mistakes in `errors`). */
function sdasTarget(file: string, a: Arguments): Program | { file: string; source: string; errors: string[] } {
  const build = sdasBuild(file, a);
  if (build.program && build.ok) return build.program;
  const errors = build.issues.filter(i => i.severity === "error").map(i => `${path.basename(i.file)}(${i.line}): ${i.message}`);
  return { file, source: "", errors: errors.length > 0 ? errors : [build.output.trim() || L("sdasz80 で組めませんでした。", "sdasz80 could not build it.")] };
}

// --- run --------------------------------------------------------------------

/** Runs until the machine is not busy or the seconds are over; the seconds spent. */
async function settle(client: EmulatorClient, seconds: number): Promise<number> {
  const hz = client.info!.cpuHz;
  let spent = 0;
  while (spent < seconds) {
    spent += (await client.run(hz / 4)).cycles / hz;
    if (!(await client.mode()).busy) break;
  }
  return spent;
}

async function runCommand(a: Arguments): Promise<number> {
  if (a.words.length !== 1) throw new UsageError(L("ファイルを 1 つ指定してください。", "Name one file."));
  const file = a.words[0], basic = isBasic(file), seconds = numberOption(a, "seconds", 10), json = last(a, "json") !== undefined;
  // C for the built-in C: its files as they go into TEXT and the RAM disk; what cannot go in is told here.
  const builtin = isBuiltinC(file, a) ? buildBuiltinProgram(path.resolve(file), readFromDisk) : undefined;
  if (builtin) {
    for (const o of ["basic", "basic-file", "call"]) if (last(a, o) !== undefined) throw new UsageError(L(`--${o} は本体の C のプログラムには使えません。`, `--${o} is not for a program of the built-in C.`));
    for (const i of builtin.issues) note(`${i.file}:${i.line}:${i.column}: ${i.severity}: ${i.message}`);
    if (!builtin.program) {
      if (json) print(JSON.stringify({ state: "mistakes", issues: builtin.issues.filter(i => i.severity === "error").map(i => ({ file: i.file, line: i.line, column: i.column, code: "builtin-c", message: i.message })) }, undefined, 1));
      return 1;
    }
  } else if (isSdas(file, a)) {
    // sdasz80's and sdldz80's mistakes, in the files they name.
    const build = sdasBuild(file, a);
    for (const i of build.issues) note(`${i.file}:${i.line}:${i.column}: ${i.severity}: ${i.message}`);
    if (!build.ok) {
      if (json) print(JSON.stringify({ state: "mistakes", issues: build.issues.filter(i => i.severity === "error").map(i => ({ file: i.file, line: i.line, column: i.column, code: "sdasz80", message: i.message })) }, undefined, 1));
      return 1;
    }
  } else if (C_FILE.test(file)) {
    // zcc's mistakes, in the files it names (a header too); its warnings are told, and do not stop the run.
    const build = cBuild(file, a);
    for (const i of build.issues) note(`${i.file}:${i.line}:${i.column}: ${i.severity}: ${i.message.replace(/\n/g, "\n    ")}`);
    if (!build.ok) {
      if (json) print(JSON.stringify({ state: "mistakes", issues: build.issues.filter(i => i.severity === "error").map(i => ({ file: i.file, line: i.line, column: i.column, code: "zcc", message: i.message })) }, undefined, 1));
      return 1;
    }
  }
  // A source for the machine's own assembler: what it finds is told after it has assembled (below).
  const machineAsm = isMachineAsm(file, a);
  const mistakes = C_FILE.test(file) || machineAsm || isSdas(file, a) ? [] : issuesOf(file, a).filter(i => i.severity === "error");
  if (mistakes.length > 0) {
    for (const i of mistakes) note(`${file}:${i.range.line + 1}:${i.range.start + 1}: ${i.code}: ${i.message}`);
    if (json) print(JSON.stringify({ state: "mistakes", issues: mistakes.map(i => ({ file, line: i.range.line + 1, column: i.range.start + 1, code: i.code, message: i.message })) }, undefined, 1));
    return 1;
  }
  const log = note, png = last(a, "png");
  // What is wrong in the command is said before the program runs.
  if (png) keepSources([png], [file]);
  if (png && fs.existsSync(png) && fs.statSync(png).isDirectory()) throw new UsageError(L(`出力がフォルダです: ${png}`, `The output is a folder: ${png}`));
  if (png) {
    try {
      fs.mkdirSync(path.dirname(path.resolve(png)), { recursive: true });
    } catch (e) {
      throw new UsageError(L(`フォルダを作れません: ${path.dirname(png)}（${(e as Error).message}）`, `Cannot make the folder: ${path.dirname(png)} (${(e as Error).message})`));
    }
  }
  // From a file, for what a shell would change (quotes, > and &).
  const given = (name: "type" | "basic"): string | undefined => {
    const from = last(a, `${name}-file`);
    return from !== undefined ? read(from).replace(/\r\n?/g, "\n").replace(/\n$/, name === "basic" ? "" : "\n") : last(a, name)?.replace(/\\n/g, "\n");
  };
  given("type"); given("basic");
  const keys = (last(a, "keys") ?? "").split(/,(?!$)/).map(x => x.trim()).filter(x => x);
  for (const k of keys) if (/^wait:/i.test(k) && !/^wait:\d+(\.\d+)?$/i.test(k)) throw new UsageError(L(`wait:秒 の秒が数ではありません: ${k}`, `wait:SECONDS needs a number: ${k}`));
  for (const m of a.options.get("memory") ?? []) if (!/^.+:\d+$|^[^:]+$/.test(m)) throw new UsageError(L(`--memory は アドレス:バイト数 です: ${m}`, `--memory is ADDRESS:BYTES: ${m}`));
  // An assembly program that includes e200.inc or g815.inc runs on that machine's ROM (unless --rom says).
  const guessed = basic || builtin ? undefined : machineOfFiles(machineCode(file, a).inputFiles);
  const client = await startMachine(machine(a, guessed), log);
  let session: BasicSession | undefined, cSession: BuiltinCSession | undefined;
  try {
    const hz = client.info!.cpuHz;
    let program: Program | undefined, spent = 0, error: string | undefined, started = false, watch: BasicWatch | undefined;
    /** An error of BASIC's is on the screen when the program stops; looked for when it does, as later keys change the screen. */
    const look = async (): Promise<void> => {
      if (cSession) return;
      watch ??= await BasicWatch.create(client);
      const now = await watch.look(keys.some(k => /^(ON\/BRK|BREAK|BRK)$/i.test(k)));
      if (now.state === "running") { started = true; return; }
      if (!started || now.state === "menu") return;
      started = false;
      error = now.error;
    };
    const type = async (text: string): Promise<void> => {
      const typed = await client.typeLines(text, hz / 20);
      if (typed.skipped) note(L(`キーで入力できない文字を省きました: ${typed.skipped}`, `Left out characters that cannot be typed on the keys: ${typed.skipped}`));
    };
    const wait = async (): Promise<void> => {
      // A program of the built-in C runs until it ends (*EXIT, an error) or the seconds are over.
      if (cSession) { for (let left = seconds; left > 0 && (await cSession.look()).screen.state === "running"; left -= 0.25) spent += (await client.run(hz / 4)).cycles / hz; return; }
      spent += await settle(client, seconds);
      // The message of an error takes a moment more.
      if (!(await client.mode()).busy) await client.run(hz / 4);
      await look();
    };
    started = true;
    if (basic) {
      session = await BasicSession.load(client, path.basename(file), read(file), log);
      await client.tap("CLS");
      await type((given("basic") ?? "RUN") + "\n");
    } else if (builtin) {
      // Into TEXT and onto the RAM disk, then 2ndF TEXT and G (compiled and run).
      cSession = await BuiltinCSession.load(client, builtin.program!, log);
      const mistake = await cSession.compileAndRun(log);
      if (mistake) {
        note(`${mistake.where.file}:${mistake.where.line}:1: error: ${mistake.message}`);
        if (json) print(JSON.stringify({ state: "mistakes", issues: [{ file: mistake.where.file, line: mistake.where.line, column: 1, code: "builtin-c", message: mistake.message, textLine: mistake.line }], screen: mistake.screen }, undefined, 1));
        else print(L(`コンパイルのエラー: ${placeText(mistake.where)}: ${mistake.message}（TEXT の ${mistake.line} 行）\n${mistake.screen}\nstate: mistakes`, `Compile error: ${placeText(mistake.where)}: ${mistake.message} (line ${mistake.line} of TEXT)\n${mistake.screen}\nstate: mistakes`));
        return 1;
      }
    } else if (machineAsm) {
      // Into TEXT, assembled there (2ndF BASIC, A, A), then CALL as for g850asm's bytes.
      program = machineCode(file, a);
      let found: readonly BuiltinIssue[] = [];
      try { await assembleProgram(client, program, program.source ?? read(file), log, issues => { found = issues; }); } catch (e) {
        for (const i of found) note(`${i.file}:${i.line}:${i.column}: error: ${i.message}`);
        if (json) print(JSON.stringify({ state: "mistakes", issues: found.map(i => ({ file: i.file, line: i.line, column: i.column, code: "builtin-asm", message: i.message })), screen: (await client.screen()).text }, undefined, 1));
        else print(`${e instanceof Error ? e.message : String(e)}\nstate: mistakes`);
        return 1;
      }
      if (program.errors.length > 0) {
        for (const e of program.errors) note(e);
        if (json) print(JSON.stringify({ state: "mistakes", issues: program.errors.map(message => ({ code: "g850asm", message })) }, undefined, 1));
        return 1;
      }
      await client.tap("CLS");
      await type((given("basic") ?? basicCall(program.entry(last(a, "call")))) + "\n");
    } else {
      program = machineCode(file, a);
      await loadProgram(client, program, log);
      await client.tap("CLS");
      await type((given("basic") ?? basicCall(program.entry(last(a, "call")))) + "\n");
    }
    await wait();
    const text = given("type");
    if (text !== undefined && cSession) {
      const typed = await client.typeAndRun(text, hz / 20);
      if (typed.skipped) note(L(`キーで入力できない文字を省きました: ${typed.skipped}`, `Left out characters that cannot be typed on the keys: ${typed.skipped}`));
      await wait();
    } else if (text !== undefined) { await look(); started = started || text.includes("\n"); await type(text); await wait(); }
    for (const k of keys) {
      if (/^ENTER$/i.test(k)) started = true;
      const pause = /^wait:([\d.]+)$/i.exec(k);
      const run = pause ? await client.run(hz * Number(pause[1])) : undefined;
      if (!pause) {
        const name = k.toUpperCase() === "COMMA" ? "," : k;
        await client.key(name, true);
        await client.run(hz / 5);
        await client.key(name, false);
      }
      const after = run ?? await client.run(hz / 2);
      spent += after.cycles / hz;
      await look();
    }
    const screen = await client.screen(), mode = await client.mode(), registers = await client.registers();
    const bits = Buffer.from(screen.pixels, "base64");
    if (png) fs.writeFileSync(png, lcdPng(bits, screen.width, screen.height));
    const memory: Record<string, string> = {};
    for (const m of a.options.get("memory") ?? []) {
      const [where, length] = m.split(":");
      let address: number | undefined;
      try { address = program ? program.resolve(where) : parseNumber(where.replace(/^\((.*)\)$/, "$1")); } catch { address = undefined; }
      const n = Number(length ?? "1");
      if (address === undefined || !Number.isInteger(n) || n < 1) throw new UsageError(L(`--memory は アドレス:バイト数 です: ${m}`, `--memory is ADDRESS:BYTES: ${m}`));
      memory[m] = [...await client.read(address, n)].map(b => b.toString(16).toUpperCase().padStart(2, "0")).join(" ");
    }
    const variables = session ? (await readBasicVariables((at, n) => client.read(at, n), variableTop(client.info?.family))).variables.filter(v => v.value !== "0" && v.value !== "\"\"").map(v => `${v.name}=${v.value}`) : undefined;
    // A crash ends out of BASIC, with the power off, at the ROM's "MEMORY CLEAR O.K.?", or restarted ("RUN MODE").
    const now = cSession ? await cSession.look() : undefined;
    if (cSession && now?.screen.message !== undefined && now.screen.state !== "ended") error = cSession.describe(now.screen, now.where);
    const menu = cSession ? registers.off || crashed(screen.text ?? "") : (!mode.run && !mode.pro) || registers.off || crashed(screen.text ?? "");
    const state = menu ? "menu" : now ? (now.screen.state === "running" ? "running" : error !== undefined ? "error" : "ended") : mode.busy || await waiting(client) ? "running" : error !== undefined ? "error" : "ended";
    // Where a program of the built-in C ended (*EXIT) or stopped with an error, in its sources.
    const end = cSession && now?.screen.message !== undefined ? { message: now.screen.message, ...(now.where ? { file: now.where.file, line: now.where.line, ...(now.where.include !== undefined ? { include: now.where.include } : {}) } : {}) } : undefined;
    if (json) print(JSON.stringify({ state, error, ...(end ? { end } : {}), pc: hex4(registers.PC), seconds: Math.round(spent * 100) / 100, screen: screen.text ?? "", registers, memory, variables, png }, undefined, 1));
    else {
      print({
        running: L(`実行中（${spent.toFixed(1)} 秒）`, `Still running (${spent.toFixed(1)} s)`), ended: L(`終了（${spent.toFixed(1)} 秒）`, `Ended (${spent.toFixed(1)} s)`),
        error: cSession ? L(`実行中のエラー: ${error}`, `Error while running: ${error}`) : L(`BASIC のエラー: ${error}`, `BASIC error: ${error}`), menu: L(`${registers.off ? "電源が切れました" : "BASIC から出ました"}。暴走したようです（スタックの数が合わない、RAM を壊したなど）`, `${registers.off ? "The machine is off" : "Left BASIC"}: it seems to have crashed (an unbalanced stack, RAM written over ...)`)
      }[state]);
      if (end && state === "ended") print(cSession!.describe(now!.screen, now!.where));
      if (last(a, "no-screen") === undefined) print("+" + "-".repeat(24) + "+\n" + (screen.text ?? "").split("\n").concat(Array(6).fill("")).slice(0, screen.height / 8).map(l => `|${l.padEnd(24)}|`).join("\n") + "\n+" + "-".repeat(24) + "+");
      for (const [m, v] of Object.entries(memory)) print(`${m} = ${v}`);
      if (variables && variables.length > 0) print(variables.join("  "));
      if (png) print(png);
      print(`state: ${state}`);
    }
    return state === "running" || state === "ended" ? 0 : 1;
  } finally {
    session?.dispose();
    client.dispose();
  }
}

// --- bin, help, new, skill, check --------------------------------------------

/** A BASIC source as text in the machine's characters, lines ended CR LF (as the TEXT editor and SIO take it). */
function basicText(source: string): { bytes: Buffer; unsupported: string; skipped: number } {
  const out: number[] = [];
  let unsupported = "", skipped = 0;
  for (const line of source.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n")) {
    if (line.trim() === "") continue;
    if (!/^\s*\d/.test(line)) { skipped++; continue; }
    for (const ch of line) {
      const c = ch === "\t" ? 0x20 : charCode(ch);
      if (c !== undefined) out.push(c);
      else if (!unsupported.includes(ch)) unsupported += ch;
    }
    out.push(0x0d, 0x0a);
  }
  return { bytes: Buffer.from(out), unsupported, skipped };
}

function binCommand(a: Arguments): number {
  if (a.words.length !== 1) throw new UsageError(L("ファイルを 1 つ指定してください。", "Name one file."));
  const file = a.words[0], json = last(a, "json") !== undefined;
  if (isBasic(file)) return basicFile(a, file);
  const format = last(a, "format") ?? "bin";
  if (!["bin", "hex"].includes(format)) throw new UsageError(L("--format は bin か hex です。", "--format is bin or hex."));
  const program = Program.build(path.resolve(file), read(file), asmOptions(a));
  if (program.errors.length > 0) { for (const e of program.errors) note(e); if (json) print(JSON.stringify({ errors: program.errors }, undefined, 1)); return 1; }
  if (program.binary.length === 0) { note(L("プログラムが空です（出力されるバイトがありません）。", "The program is empty (it puts out no bytes).")); return 1; }
  const target = last(a, "out") ?? file.replace(/\.[^./\\]*$/, "") + (format === "bin" ? ".bin" : ".ihx");
  keepSources([target], program.inputFiles);
  const size = program.areaSize();
  const outside = size === undefined;
  if (outside) note(L(`${hex4(program.origin)}〜${hex4(program.end - 1)} は機械語の領域（0100h から 76FFh まで）ではありません。ORG を確かめてください。`, `${hex4(program.origin)}-${hex4(program.end - 1)} is not in the machine-code area (0100h up to 76FFh). Check the ORG.`));
  writeAll([[target, format === "bin" ? program.binary : intelHex(program.result)]]);
  // What to type: the area with the monitor's USER (once), and the CALL in BASIC.
  const lines = { reserve: size === undefined ? undefined : `MON  USER${hex4(program.end - 1)}`, call: `CALL &H${hex4(program.entry())}` };
  if (json) print(JSON.stringify({ file: target, outside, origin: hex4(program.origin), end: hex4(program.end - 1), bytes: program.binary.length, entry: hex4(program.entry()), ...lines }, undefined, 1));
  else {
    print(L(`${target}: ${program.binary.length} バイト、${hex4(program.origin)}〜${hex4(program.end - 1)}、開始 ${hex4(program.entry())}`, `${target}: ${program.binary.length} bytes, ${hex4(program.origin)}-${hex4(program.end - 1)}, starts at ${hex4(program.entry())}`));
    for (const l of [lines.reserve, lines.call]) if (l) print(`  ${l}`);
  }
  return 0;
}

/** A BASIC source as text in the machine's characters. */
function basicFile(a: Arguments, file: string): number {
  const { bytes, unsupported, skipped } = basicText(read(file));
  if (bytes.length === 0) { note(L("行番号のある行がありません。", "No line has a number.")); return 1; }
  const target = last(a, "out") ?? file.replace(/\.[^./\\]*$/, "") + ".txt";
  if (samePath(file, target)) throw new UsageError(L(`出力がソースと同じファイルになります（${target}）。-o で別の名前を指定してください。`, `The output would be the source itself (${target}). Give another name with -o.`));
  if (unsupported) note(L(`本体の文字にない文字があるため省きました: ${unsupported}`, `Left out characters the machine does not have: ${unsupported}`));
  if (skipped) note(L(`行番号のない行を ${skipped} 行省きました。`, `Left out ${skipped} line(s) with no line number.`));
  writeAll([[target, bytes]]);
  if (last(a, "json") !== undefined) print(JSON.stringify({ file: target, bytes: bytes.length, unsupported, skipped }, undefined, 1));
  else print(L(`${target}: ${bytes.length} バイト`, `${target}: ${bytes.length} bytes`));
  return 0;
}

function helpCommand(a: Arguments): number {
  if (a.words.length === 0 && last(a, "json") !== undefined) { print(JSON.stringify(Object.fromEntries(words()), undefined, 1)); return 0; }
  if (a.words.length === 0) { for (const [kind, list] of words()) print(`${kind}: ${list.join(" ")}`); return 0; }
  let bad = 0;
  const all: Record<string, string[]> = {};
  for (const w of a.words) {
    const lines = all[w] = lookup(w);
    if (lines.length === 0) bad++;
    if (last(a, "json") === undefined) print(lines.length > 0 ? lines.join("\n") : L(`${w}: ありません`, `${w}: not found`));
  }
  if (last(a, "json") !== undefined) print(JSON.stringify(all, undefined, 1));
  return bad > 0 ? 1 : 0;
}

function newCommand(a: Arguments): number {
  const list = templatesModule!.templates();
  if (a.words.length > 2) throw new UsageError(L("名前とフォルダのほかに言葉があります。", "There is more than a name and a folder."));
  const [word, where] = a.words;
  if (word === undefined) throw new UsageError(L("名前を書いてください。", "Give a name."));
  const file = /^(.*)\.(asm|bas|c)$/i.exec(word), stem = file ? file[1] : word;
  const name = path.basename(stem), folder = where === undefined ? path.dirname(stem) : path.join(where, path.dirname(stem));
  if (fs.existsSync(folder) && !fs.statSync(folder).isDirectory()) throw new UsageError(L(`フォルダではありません: ${folder}`, `Not a folder: ${folder}`));
  if (!(templatesModule!.isProgramName?.(name) ?? /^[A-Za-z][A-Za-z0-9_]{0,7}$/.test(name))) throw new UsageError(L("名前は、英字で始まる 8 文字までの英数字と _ です。", "The name: up to 8 letters, digits and _, a letter first."));
  const kind = last(a, "kind") ?? (file?.[2].toLowerCase() === "bas" ? list.find(t => /basic/.test(t.id))?.id : file?.[2].toLowerCase() === "c" ? list.find(t => t.id === "c")?.id : undefined) ?? list[0].id;
  const template = list.find(t => t.id === kind);
  if (!template) throw new UsageError(L(`テンプレートは次のどれかです: ${list.map(t => `${t.id}（${t.label}）`).join("、")}`, `Templates: ${list.map(t => `${t.id} (${t.label})`).join(", ")}`));
  const made = template.files(name).map(f => ({ ...f, to: path.join(folder, f.name) }));
  const there = made.filter(f => fs.existsSync(f.to));
  if (there.length > 0 && last(a, "force") === undefined) throw new UsageError(L(`既に存在します: ${there.map(f => f.to).join("、")}（--force で上書きします）`, `Already there: ${there.map(f => f.to).join(", ")} (--force replaces)`));
  fs.mkdirSync(folder, { recursive: true });
  for (const f of made) { fs.writeFileSync(f.to, f.content); print(f.to); }
  return 0;
}

function skillCommand(a: Arguments): number {
  const { written, kept } = skillModule!.installSkill(path.resolve(a.words[0] ?? "."), extensionRoot, last(a, "force") !== undefined);
  for (const f of written) print(f);
  for (const f of kept) print(L(`残しました（--force で上書き）: ${f}`, `Kept (--force replaces): ${f}`));
  if (written.length + kept.length === 0) print(L("既に最新です。", "It is up to date."));
  return 0;
}

function setupCommand(a: Arguments): number {
  if (a.words.length > 0) throw new UsageError(L("setup はフォルダを取りません（ホームに置きます）。フォルダに置くのは g850 skill です。", "setup takes no folder (it uses your home folder). g850 skill puts the skill into a folder."));
  const home = last(a, "home") ?? os.homedir();
  const { written, kept } = skillModule!.installStub!(path.resolve(home), extensionRoot, last(a, "force") !== undefined);
  for (const f of written) print(f);
  for (const f of kept) print(L(`残しました（別のスキルです。--force で置き換え）: ${f}`, `Kept (another skill; --force replaces it): ${f}`));
  if (written.length + kept.length === 0) print(L("既に置いてあります。", "It is in place."));
  return 0;
}

function guideCommand(a: Arguments): number {
  if (a.words.length > 1) throw new UsageError(L("名前は 1 つだけです。", "Give one name."));
  const text = skillModule!.guideText(extensionRoot, a.words[0], "g850");
  if (text === undefined) throw new UsageError(L(`ありません: ${a.words[0]}（${skillModule!.guideTopics(extensionRoot).join("、")}）`, `No such topic: ${a.words[0]} (${skillModule!.guideTopics(extensionRoot).join(", ")})`));
  print(text.replace(/\n+$/, ""));
  return 0;
}

async function checkCommand(a: Arguments): Promise<number> {
  const found = find(a), state: Record<string, unknown> = { ...found, node: process.version };
  let ok = true;
  try {
    const started = Date.now(), client = await startMachine(machine(a));
    state.started = `${client.info?.family}, ROM ${client.info?.romKB} KB, LCD ${client.info?.width}x${client.info?.height}, ${Date.now() - started} ms`;
    client.dispose();
  } catch (error) { ok = false; state.error = error instanceof Error ? error.message : String(error); }
  if (last(a, "json") !== undefined) print(JSON.stringify(state, undefined, 1));
  else for (const [k, v] of Object.entries(state)) print(`${k}: ${v ?? "-"}`);
  return ok ? 0 : 2;
}

function usage(): string {
  return [
    L("g850: PC-G850 シリーズのプログラムを、書く、確かめる、動かす", "g850: write, check and run programs for the PC-G850 series"), "",
    ...Object.values(COMMANDS).map(c => `  g850 ${c.usage}`), "",
    L("  結果を JSON で: --json（lint、test、run、bin、help、check）、アセンブリ: --include フォルダ --define 名前=値 --syntax auto|builtin|g850asm|sdas --sdcc フォルダ", "  results as JSON: --json (lint, test, run, bin, help, check); assembly: --include FOLDER --define NAME=VALUE --syntax auto|builtin|g850asm|sdas --sdcc FOLDER"),
    L("  エミュレータ: --emulator フォルダ --rom ファイルか名前の一部（G815 など）", "  emulator: --emulator FOLDER --rom FILE or part of its name (G815)"),
    L("  終了コード: 0 成功、1 間違い・テストの失敗、2 使い方・環境", "  exit code: 0 done, 1 mistakes or a failed test, 2 usage or setup")
  ].join("\n");
}

export async function main(args: readonly string[]): Promise<number> {
  const language = process.env.G850_LANG ?? Intl.DateTimeFormat().resolvedOptions().locale;
  setLanguage(/^ja/i.test(language) ? "ja" : "en");
  const [name, ...rest] = args;
  if (!name || name === "--help" || name === "-h") { print(usage()); return name ? 0 : 2; }
  if (name === "--version") { print((JSON.parse(fs.readFileSync(path.join(extensionRoot, "package.json"), "utf8")) as { version: string }).version); return 0; }
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  try {
    if (!command) throw new UsageError(L(`知らないコマンドです: ${name}`, `Unknown command: ${name}`));
    const a = parseArguments(rest, new Set(command.options));
    if (a.options.has("help")) { print(`g850 ${command.usage}`); return 0; }
    return await command.run(a);
  } catch (error) {
    note(error instanceof Error ? error.message : String(error));
    if (rest.includes("--json")) print(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }, undefined, 1));
    if (error instanceof UsageError && command) note(`g850 ${command.usage}`);
    return 2;
  }
}

// "g850 ... | head" closes the pipe early: that is no mistake.
process.stdout.on("error", (error: NodeJS.ErrnoException) => { if (error.code === "EPIPE") process.exit(0); else throw error; });

if (require.main === module) void main(process.argv.slice(2)).then(code => { process.exitCode = code; });
