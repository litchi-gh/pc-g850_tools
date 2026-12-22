// Sources for SDCC's assembler sdasz80 (not part of this repository), built with it and its linker sdldz80 into an
// Intel HEX: where they are, what they are given, their messages read as mistakes (file, line), and the listing the
// linker writes with the addresses (.rst) read into the lines and labels of a Program. docs/tools/34_SDAS.md,
// docs/design/14_SDAS.md. What was tried with SDCC 4.6.0 (sdas V05.50) and is relied on here:
// - sdasz80 -plosffw [-Idir] out.rel src.s writes out.rel, out.lst, out.sym; on a mistake it says "file:line: Error: <x> ..."
//   and leaves no .rel. A mistake in an .include'd file is told with the name out.sym (not the file): the listing tells where.
// - .include names a file from the folder sdasz80 runs in (the source's), then the -I folders (-Idir, with no blank).
// - sdldz80 -i -m -u -w -b _CODE=0x100 out.ihx out.rel writes out.ihx, out.map, and out.rst (the listing with the
//   linked addresses). _CODE comes first (sdasz80 makes it for every module), the other areas after it in the order
//   they are first named; an (ABS) area is where its .org puts it.
// - In the listing a line is: error letters (columns 0-3), the address (4-11), the bytes (13-), the cycles, the line
//   number in its file (right-aligned to column 38), a blank, the source (40-). An .include'd file's lines and a macro's
//   lines are numbered from 1 again; more bytes go on lines with no number.
import { execFile, spawnSync } from "node:child_process";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { AsmLine } from "./assembler";
import { Program } from "../emu/program";
import { L } from "../l10n";

/** How the program is linked unless the settings say otherwise: _CODE (the program) from 0100h, the machine-code area. */
export const DEFAULT_LINK_OPTIONS: readonly string[] = ["-b", "_CODE=0x100"];
/** sdasz80's options: listing with no pages, object, symbols, relocations flagged, wide symbol table. */
export const SDAS_OPTIONS: readonly string[] = ["-plosffw"];

export interface SdasTools { readonly sdas: string; readonly sdld: string }

export interface SdasSettings {
  /** SDCC: its bin folder or sdasz80 itself (pcG850.sdas.sdccPath, --sdcc), else G850_SDCC, PATH, the usual places. */
  readonly sdcc?: string;
  /** Folders .include looks in after the source's (pcG850.asm.includeDirectories, and the extension's inc/sdas). */
  readonly includeDirectories?: readonly string[];
  /** Instead of DEFAULT_LINK_OPTIONS (pcG850.sdas.linkOptions). */
  readonly linkOptions?: readonly string[];
}

/** A mistake sdasz80 or sdldz80 told: file, 1-based line and column. */
export interface SdasIssue { readonly file: string; readonly line: number; readonly column: number; readonly severity: "error" | "warning"; readonly message: string }

export interface SdasBuild {
  readonly ok: boolean;
  readonly issues: readonly SdasIssue[];
  /** What sdasz80 and sdldz80 wrote. */
  readonly output: string;
  /** The commands, as they would be typed. */
  readonly command: string;
  /** The Intel HEX (in a folder of the system's temporary files). */
  readonly ihx: string;
  readonly program?: Program;
}

const exe = (name: string): string => process.platform === "win32" ? `${name}.exe` : name;

/** The tools in a folder (or beside sdasz80 when a file is named), or undefined when sdasz80 is not there. */
export function sdasToolsIn(place: string): SdasTools | undefined {
  const p = place.trim();
  if (!p) return undefined;
  const folder = fs.existsSync(p) && fs.statSync(p).isDirectory() ? p : path.dirname(p);
  const sdas = fs.existsSync(p) && fs.statSync(p).isFile() ? p : path.join(folder, exe("sdasz80"));
  if (!fs.existsSync(sdas)) return undefined;
  return { sdas, sdld: path.join(path.dirname(sdas), exe("sdldz80")) };
}

/** Where SDCC usually is when it was installed with its installer. */
export function usualSdccFolders(env: NodeJS.ProcessEnv = process.env): string[] {
  if (process.platform !== "win32") return ["/usr/local/bin", "/usr/bin", "/opt/homebrew/bin"];
  return [env.ProgramFiles, env["ProgramFiles(x86)"], "C:\\Program Files", "C:\\Program Files (x86)"]
    .filter((f): f is string => !!f).map(f => path.join(f, "SDCC", "bin"));
}

/**
 * SDCC's tools: in the folder (or at the sdasz80) set, else G850_SDCC, else on PATH, else where its installer puts
 * them. undefined when they are not there: a place that is set and has no sdasz80 is not looked past.
 */
export function findSdas(setting?: string, env: NodeJS.ProcessEnv = process.env): SdasTools | undefined {
  if (setting && setting.trim()) return sdasToolsIn(setting);
  if (env.G850_SDCC && env.G850_SDCC.trim()) return sdasToolsIn(env.G850_SDCC);
  for (const folder of (env.PATH ?? env.Path ?? "").split(path.delimiter).filter(f => f)) { const t = sdasToolsIn(folder); if (t) return t; }
  for (const folder of usualSdccFolders(env)) { const t = sdasToolsIn(folder); if (t) return t; }
  return undefined;
}

export function missingSdas(): string {
  return L("SDCC の sdasz80 が見つかりません。SDCC を入れて、設定 pcG850.sdas.sdccPath（bin のフォルダ）、環境変数 G850_SDCC、PATH のどれかで指定してください（docs/tools/34_SDAS.md）。",
    "SDCC's sdasz80 was not found. Install SDCC and set its bin folder in pcG850.sdas.sdccPath, G850_SDCC in the environment, or PATH (docs/tools/34_SDAS.md).");
}

/** Where a source's build goes: a folder of its own among the system's temporary files. */
export function sdasBuildFolder(source: string): string {
  const hash = crypto.createHash("sha1").update(path.resolve(source).toLowerCase()).digest("hex").slice(0, 12);
  return path.join(os.tmpdir(), "pc-g850-sdas", `${path.basename(source, path.extname(source)).replace(/[^\w.-]/g, "_")}-${hash}`);
}

/** sdasz80's arguments (run in the source's folder): the object goes to `rel`. */
export function sdasArguments(source: string, rel: string, includeDirectories: readonly string[] = []): string[] {
  return [...SDAS_OPTIONS, ...includeDirectories.map(d => `-I${d}`), rel, path.basename(source)];
}

/** sdldz80's arguments: Intel HEX, map, the listing with addresses (.rst), wide map. */
export function sdldArguments(ihx: string, rel: string, linkOptions: readonly string[] = DEFAULT_LINK_OPTIONS): string[] {
  return ["-i", "-m", "-u", "-w", ...linkOptions, ihx, rel];
}

// ---- The listing ----

/** A line of sdasz80's listing (.lst) or the linker's (.rst), with the file it is from. */
export interface ListedSdasLine {
  /** Absolute path of the file the line is in. */
  readonly file: string;
  /** 0-based line in that file (a macro's lines: the line that called it). */
  readonly line: number;
  /** The line as the listing has it. */
  readonly text: string;
  readonly address?: number;
  /** The value of an assignment (NAME = ...). */
  readonly value?: number;
  readonly bytes: number[];
  /** sdasz80's error letters. */
  readonly errors: string;
  /** A line a macro (or .rept) made. */
  readonly expanded: boolean;
}

/** How .include finds a file: as it is if absolute, else from `base` (the source's folder), then the folders. */
export function resolveSdasInclude(name: string, base: string, folders: readonly string[], exists: (f: string) => boolean = fs.existsSync): string | undefined {
  const n = process.platform === "win32" ? name : name.replace(/\\/g, "/");
  if (path.isAbsolute(n)) return exists(n) ? path.resolve(n) : undefined;
  for (const folder of [base, ...folders]) { const f = path.resolve(folder, n); if (exists(f)) return f; }
  return undefined;
}

const INCLUDE = /^\s*(?:(?:[A-Za-z_.$][\w.$]*::?|\d+\$:)\s*)*\.include\s+(?:"([^"]*)"|<([^>]*)>|'([^']*)'|(\S+))/i;
const splitText = (text: string): string[] => text.replace(/\r\n?/g, "\n").split("\n");
/** Whether a file's line is the listing's: the same, or the listing has cut a long line short. */
const same = (a: string | undefined, b: string): boolean => {
  if (a === undefined) return false;
  const x = a.replace(/\s+$/, ""), y = b.replace(/\s+$/, "");
  return x === y || (y.length >= 60 && x.startsWith(y));
};

/**
 * Reads a listing: each numbered line is put in the file it is from. The files are followed by their text: a line
 * that is the next .include'd file's line n (or an outer file's, when the .include'd one has ended) is that file's;
 * one that is no file's line is a line a macro made, and goes with the line that called it.
 */
export function readSdasListing(text: string, source: string, read: (file: string) => string | undefined, includeDirectories: readonly string[] = []): ListedSdasLine[] {
  const main = path.resolve(source);
  const linesOf = (f: string): string[] => { const t = read(f); return t === undefined ? [] : splitText(t); };
  // Each file's .macro, .rept, .irp, .irpc not yet ended: the lines a .rept makes go with its first line.
  const stack: Array<{ file: string; lines: string[]; last: number; open: Array<{ line: number; op: string }> }> = [{ file: main, lines: linesOf(main), last: 0, open: [] }];
  const out: ListedSdasLine[] = [];
  let pending: string | undefined;
  for (const raw of splitText(text)) {
    // The number ends at column 38, after the cycles ("[ 7]", up to column 33) when there are some.
    const number = /(?:^|[\s\]])(\d+)$/.exec(raw.slice(0, 39))?.[1];
    if (number === undefined || raw.length < 39) {
      // More bytes of the line before.
      const more = raw.slice(13).trim();
      if (out.length > 0 && raw.slice(0, 13).trim() === "" && /^[0-9A-F]{2}(?:[\s\w]*)$/.test(more)) {
        const last = out[out.length - 1] as { bytes: number[] };
        for (const m of more.matchAll(/[0-9A-F]{2}/g)) last.bytes.push(parseInt(m[0], 16));
      }
      continue;
    }
    const n = Number(number), src = raw.length > 40 ? raw.slice(40) : "";
    if (pending !== undefined) {
      const f = resolveSdasInclude(pending, path.dirname(main), includeDirectories, x => read(x) !== undefined);
      if (f) stack.push({ file: f, lines: linesOf(f), last: 0, open: [] });
      pending = undefined;
    }
    let level = -1;
    for (let k = stack.length - 1; k >= 0; k -= 1) if (same(stack[k].lines[n - 1], src)) { level = k; break; }
    let file: string, line: number, expanded = false;
    if (level >= 0) {
      stack.length = level + 1;
      const top = stack[level];
      top.last = n - 1;
      file = top.file; line = n - 1;
      const code = src.replace(/;.*$/, "");
      const inc = INCLUDE.exec(code);
      if (inc) pending = inc[1] ?? inc[2] ?? inc[3] ?? inc[4];
      const block = /^\s*(?:(?:[A-Za-z_.$][\w.$]*::?|\d+\$:)\s*)*(\.macro|\.rept|\.irpc?|\.endm)\b/i.exec(code)?.[1].toLowerCase();
      if (block === ".endm") { const opened = top.open.pop(); if (opened && opened.op !== ".macro") top.last = opened.line; }
      else if (block) top.open.push({ line: n - 1, op: block });
    } else {
      const top = stack[stack.length - 1];
      file = top.file; line = top.last; expanded = true;
    }
    const flags = raw.slice(0, 4).trim(), at = raw.slice(4, 12), field = raw.slice(13, 33).split("[")[0];
    const bytes = [...field.matchAll(/[0-9A-F]{2}/g)].map(m => parseInt(m[0], 16));
    const address = /^[0-9A-F]{8}$/.test(at) ? parseInt(at, 16) & 0xffff : undefined;
    const valueText = raw.slice(25, 33);
    const value = address === undefined && /^[0-9A-F]{8}$/.test(valueText) ? parseInt(valueText, 16) : undefined;
    out.push({ file, line, text: src, address, value, bytes, errors: /^[a-z]+$/.test(flags) ? flags : "", expanded });
  }
  return out;
}

/** Whether a source line (its labels taken off) is an instruction, not a directive, an assignment or nothing. */
export function isInstructionLine(text: string): boolean {
  const code = text.replace(/;.*$/, "").replace(/^\s*(?:(?:[A-Za-z_.$][\w.$]*::?|\d+\$:)\s*)*/, "").trim();
  if (!code || code.startsWith(".")) return false;
  return !/^[A-Za-z_.$][\w.$]*\s*(?:=|\.equ\b|\.gblequ\b|\.lclequ\b)/i.test(code) && /^[A-Za-z]/.test(code);
}

/** The labels a line defines ("name:", "name::"; not "1$:"), and an assignment's name. */
export function labelsOfLine(text: string): { labels: string[]; assigned?: string } {
  const labels: string[] = [];
  let rest = text.replace(/;.*$/, "");
  for (;;) {
    const m = /^\s*([A-Za-z_.$][\w.$]*|\d+\$)\s*::?/.exec(rest);
    if (!m || rest[m[0].length] === "=") break;
    if (!/^\d+\$$/.test(m[1])) labels.push(m[1]);
    rest = rest.slice(m[0].length);
  }
  const a = /^\s*([A-Za-z_.$][\w.$]*)\s*(?:==?|=:|\.equ\b|\.gblequ\b|\.lclequ\b)/i.exec(rest);
  return { labels, ...(a ? { assigned: a[1] } : {}) };
}

// ---- Mistakes ----

/**
 * What sdasz80 and sdldz80 wrote, read as mistakes. "file:line: Error: <a> ..." is in that file, unless the file is
 * not a source (sdasz80 names out.sym for an .include'd file's line): then it is the listing's line with that
 * number and error letters. The linker's "Undefined Global NAME" goes where NAME is first used.
 */
export function sdasIssues(output: string, source: string, listing: readonly ListedSdasLine[] = []): SdasIssue[] {
  const main = path.resolve(source), folder = path.dirname(main);
  const issues: SdasIssue[] = [];
  const flagged = listing.filter(l => l.errors);
  let from = 0;
  for (const raw of output.split(/\r?\n/)) {
    const text = raw.trim();
    if (!text || /^ASlink >>/.test(text) || /^removing\b/.test(text)) continue;
    let m = /^(.+?):(\d+):\s*(Error|Warning):\s*(.*)$/i.exec(text);
    if (m) {
      const named = path.resolve(folder, m[1]), line = Number(m[2]);
      const real = /\.(?:s|asm|inc|z80|a80|h)$/i.test(named) && fs.existsSync(named);
      let file = real ? named : main, at = line;
      // The line in the listing with that number and error letters (from where the last one was found).
      let k = -1;
      for (let i = from; i < flagged.length; i += 1) if (flagged[i].line === line - 1 && (!real || flagged[i].file.toLowerCase() === named.toLowerCase())) { k = i; break; }
      if (k >= 0) { file = flagged[k].file; at = flagged[k].line + 1; from = k; }
      else if (!real) {
        // Not found: on the .include line of the source.
        const inc = listing.find(l => l.file === main && INCLUDE.test(l.text));
        at = inc ? inc.line + 1 : 1;
      }
      issues.push({ file, line: Math.max(1, at), column: 1, severity: /^warning$/i.test(m[3]) ? "warning" : "error", message: m[4].replace(/^<(\w)>\s*/, "<$1> ").trim() });
      continue;
    }
    m = /^\?ASlink-(Warning|Error)-Undefined Global\s+'?([^\s']+)'?/i.exec(text);
    if (m) {
      const name = m[2], word = new RegExp(`(?<![\\w.$])${name.replace(/[.$]/g, "\\$&")}(?![\\w.$])`);
      const use = listing.find(l => word.test(l.text.replace(/;.*$/, "")));
      issues.push({ file: use?.file ?? main, line: (use?.line ?? 0) + 1, column: 1, severity: "error", message: L(`${name} がどこにも決められていません（リンカ: Undefined Global）。`, `${name} is not defined anywhere (the linker: Undefined Global).`) });
      continue;
    }
    m = /^\?AS(?:xxxx|link)-(?:Error|Warning)-(.*)$/i.exec(text);
    if (m) issues.push({ file: main, line: 1, column: 1, severity: "error", message: m[1].trim() });
  }
  return issues;
}

/** The mistakes as "file(line): message", as Program.errors has them. */
export function sdasIssueLines(issues: readonly SdasIssue[], severity: "error" | "warning" = "error"): string[] {
  return issues.filter(i => i.severity === severity).map(i => `${path.basename(i.file)}(${i.line}): ${i.message}`);
}

// ---- Building ----

export const quoted = (a: string): string => /[\s"]/.test(a) ? `"${a}"` : a;

interface Prepared {
  tools: SdasTools; source: string; folder: string; rel: string; lst: string; rst: string; ihx: string; map: string;
  sdasArgs: string[]; sdldArgs: string[]; includes: string[]; command: string;
}

function prepare(source: string, settings: SdasSettings): Prepared | string {
  const tools = findSdas(settings.sdcc);
  if (!tools) return missingSdas();
  if (!fs.existsSync(tools.sdas)) return L(`sdasz80 がありません: ${tools.sdas}`, `sdasz80 is not there: ${tools.sdas}`);
  if (!fs.existsSync(tools.sdld)) return L(`sdldz80 がありません: ${tools.sdld}`, `sdldz80 is not there: ${tools.sdld}`);
  if (!fs.existsSync(source)) return L(`ファイルがありません: ${source}`, `The file is not there: ${source}`);
  const folder = sdasBuildFolder(source);
  fs.mkdirSync(folder, { recursive: true });
  // What an earlier build left is not taken for this one's.
  for (const f of fs.readdirSync(folder)) fs.rmSync(path.join(folder, f), { force: true, recursive: true });
  const name = path.basename(source, path.extname(source)).replace(/[^\w.-]/g, "_");
  const at = (ext: string): string => path.join(folder, name + ext);
  const includes = [...(settings.includeDirectories ?? [])].filter(d => fs.existsSync(d));
  const sdasArgs = sdasArguments(source, at(".rel"), includes);
  const sdldArgs = sdldArguments(at(".ihx"), at(".rel"), settings.linkOptions ?? DEFAULT_LINK_OPTIONS);
  return {
    tools, source, folder, rel: at(".rel"), lst: at(".lst"), rst: at(".rst"), ihx: at(".ihx"), map: at(".map"), sdasArgs, sdldArgs, includes,
    command: [[tools.sdas, ...sdasArgs].map(quoted).join(" "), [tools.sdld, ...sdldArgs].map(quoted).join(" ")].join("\n")
  };
}

const readText = (f: string): string | undefined => { try { return fs.readFileSync(f, "latin1"); } catch { return undefined; } };
// The sources as the listing has them: byte by byte (a UTF-8 comment is the same bytes in both).
const readSource = readText;

function finish(p: Prepared, assembled: number | null, linked: number | null | undefined, output: string): SdasBuild {
  const listingText = readText(p.rst) ?? readText(p.lst) ?? "";
  const listing = readSdasListing(listingText, p.source, readSource, p.includes);
  const issues = sdasIssues(output, p.source, listing);
  const built = assembled === 0 && linked !== undefined && fs.existsSync(p.ihx) && !issues.some(i => i.severity === "error");
  if (!built && !issues.some(i => i.severity === "error")) {
    const tail = output.trim().split(/\r?\n/).filter(l => !/^ASlink >>/.test(l)).slice(-3).join(" / ");
    const tool = linked === undefined ? "sdasz80" : "sdldz80", code = linked ?? assembled;
    // sdasz80 stops with nothing said on some lines it cannot read (1FH, 10., [ ], in (c) ...: SDCC 4.6.0).
    const message = tail
      ? L(`${tool} が失敗しました（終了コード ${code}）: ${tail}`, `${tool} failed (exit code ${code}): ${tail}`)
      : L(`${tool} が何も言わずに止まりました（終了コード ${code}）。sdasz80 が読めない書き方の行があると止まります。エディタの印（拡張のアセンブラ）を見てください（docs/tools/34_SDAS.md）。`,
        `${tool} stopped with nothing said (exit code ${code}). sdasz80 stops on a line written in a way it cannot read: see the marks in the editor (the extension's assembler; docs/tools/34_SDAS.md).`);
    issues.push({ file: p.source, line: 1, column: 1, severity: "error", message });
  }
  const program = built ? sdasProgram(p.source, fs.readFileSync(p.ihx, "latin1"), listing, readText(p.map) ?? "") : undefined;
  return { ok: built && !!program && program.errors.length === 0, issues, output, command: p.command, ihx: p.ihx, program };
}

const runOptions = (cwd: string) => ({ cwd, windowsHide: true, timeout: 120000, maxBuffer: 16 * 1024 * 1024, encoding: "latin1" as const });

/** Builds an sdasz80 source (the extension: not to hold up VS Code). */
export function buildSdas(source: string, settings: SdasSettings): Promise<SdasBuild> {
  const file = path.resolve(source);
  const p = prepare(file, settings);
  if (typeof p === "string") return Promise.resolve(failed(file, p));
  const code = (error: unknown): number => error ? (typeof (error as { code?: unknown }).code === "number" ? (error as { code: number }).code : 1) : 0;
  return new Promise(resolve => {
    execFile(p.tools.sdas, p.sdasArgs, runOptions(path.dirname(file)), (e1, o1, s1) => {
      const first = `${o1 ?? ""}${s1 ?? ""}` || (e1 && !o1 && !s1 ? e1.message : "");
      if (code(e1) !== 0 || !fs.existsSync(p.rel)) { resolve(finish(p, code(e1) || 1, undefined, first)); return; }
      execFile(p.tools.sdld, p.sdldArgs, runOptions(path.dirname(file)), (e2, o2, s2) => {
        resolve(finish(p, 0, code(e2), first + (`${o2 ?? ""}${s2 ?? ""}` || (e2 && !o2 && !s2 ? e2.message : ""))));
      });
    });
  });
}

/** Builds an sdasz80 source and waits (the command g850, the tests). */
export function buildSdasSync(source: string, settings: SdasSettings): SdasBuild {
  const file = path.resolve(source);
  const p = prepare(file, settings);
  if (typeof p === "string") return failed(file, p);
  const r1 = spawnSync(p.tools.sdas, p.sdasArgs, runOptions(path.dirname(file)));
  const first = `${r1.stdout ?? ""}${r1.stderr ?? ""}` || (r1.error ? r1.error.message : "");
  if (r1.status !== 0 || !fs.existsSync(p.rel)) return finish(p, r1.status ?? 1, undefined, first);
  const r2 = spawnSync(p.tools.sdld, p.sdldArgs, runOptions(path.dirname(file)));
  return finish(p, 0, r2.status ?? 1, first + (`${r2.stdout ?? ""}${r2.stderr ?? ""}` || (r2.error ? r2.error.message : "")));
}

function failed(file: string, why: string): SdasBuild {
  return { ok: false, issues: [{ file, line: 1, column: 1, severity: "error", message: why }], output: why, command: "", ihx: "" };
}

/**
 * A Program of what sdldz80 put out: the Intel HEX as it is, the listing's lines with bytes as its lines (a macro's
 * bytes go with the line that called it), its labels and assignments as the labels and symbols, with the map's globals.
 */
export function sdasProgram(source: string, hexText: string, listing: readonly ListedSdasLine[], mapText = ""): Program {
  const file = path.resolve(source);
  const lines: AsmLine[] = [];
  const labels = new Map<string, number>(), symbols = new Map<string, bigint>();
  for (const l of listing) {
    if (l.bytes.length > 0 && l.address !== undefined) {
      const code = isInstructionLine(l.text);
      const last = lines[lines.length - 1];
      // A macro's lines, one after another, are the one line that called it.
      if (l.expanded && last && last.file === l.file && last.line === l.line && last.address + last.length === l.address)
        lines[lines.length - 1] = { ...last, length: last.length + l.bytes.length, code: last.code || code };
      else lines.push({ file: l.file, line: l.line, address: l.address, length: l.bytes.length, code });
    }
    if (l.expanded) continue;
    const { labels: names, assigned } = labelsOfLine(l.text);
    if (l.address !== undefined) for (const n of names) { labels.set(n, l.address); symbols.set(n.toUpperCase(), BigInt(l.address)); }
    if (assigned && l.value !== undefined && !symbols.has(assigned.toUpperCase())) symbols.set(assigned.toUpperCase(), BigInt(l.value));
  }
  // The map's globals (as linked), and the areas' starts (s__CODE ...).
  for (const m of mapText.matchAll(/^\s+([0-9A-F]{4,8})\s+([A-Za-z_.$][\w.$]*)/gm)) {
    const name = m[2], value = parseInt(m[1], 16) & 0xffff;
    if (!symbols.has(name.toUpperCase())) symbols.set(name.toUpperCase(), BigInt(value));
  }
  const own = [...new Set(listing.map(l => l.file))];
  return Program.fromHex(file, hexText, { lines, labels, symbols, inputFiles: own.length > 0 ? own : [file] });
}
