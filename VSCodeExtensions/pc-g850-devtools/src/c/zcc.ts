// C programs built with z88dk's zcc (zcc +g800), which is not part of this repository: where zcc is, what it is
// given, its messages read as mistakes (file, line), and what it puts out made into a Program with the lines and
// variables of the map. docs/tools/30_Z88DK.md, 31_C_DEBUG.md.
import { execFile, spawnSync } from "node:child_process";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { AsmLine } from "../asm/assembler";
import { Program } from "../emu/program";
import { L } from "../l10n";
import { CDebugInfo, readDebugInfo } from "./debugInfo";

export const C_FILE = /\.c$/i;

/**
 * What zcc is given unless the settings say otherwise (docs/tools/30_Z88DK.md): the ROM's characters (g850b),
 * the program from 0200h with the stack below it (0100h-01FFh; the ROM's stack is too small for printf),
 * and the maths library.
 */
export const DEFAULT_C_OPTIONS: readonly string[] = ["-clib=g850b", "-pragma-define:CRT_ORG_CODE=0x200", "-pragma-define:REGISTER_SP=0x200", "-lm"];

/** A mistake zcc told: file, 1-based line and column. */
export interface CIssue { readonly file: string; readonly line: number; readonly column: number; readonly severity: "error" | "warning"; readonly message: string }

export interface CSettings {
  /** zcc itself: the setting pcG850.c.zccPath (or --zcc), else G850_ZCC, else zcc on PATH. */
  readonly zcc?: string;
  /** Instead of DEFAULT_C_OPTIONS (pcG850.c.options). */
  readonly options?: readonly string[];
  /** With -debug: the lines of C and the variables' types (sccz80 then keeps a frame pointer in each function). */
  readonly debug?: boolean;
  /** Which compiler a .c file is for: "z88dk", "builtin" or "auto" (pcG850.c.compiler, --compiler; src/c/builtin.ts). */
  readonly compiler?: string;
}

export interface CBuild {
  readonly ok: boolean;
  readonly issues: readonly CIssue[];
  /** What zcc wrote. */
  readonly output: string;
  /** The command, as it would be typed. */
  readonly command: string;
  /** The Intel HEX it put out (in a folder of the system's temporary files). */
  readonly ihx: string;
  readonly program?: Program;
}

/** zcc on PATH. */
export function zccOnPath(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const names = process.platform === "win32" ? ["zcc.exe"] : ["zcc"];
  for (const folder of (env.PATH ?? env.Path ?? "").split(path.delimiter).filter(f => f))
    for (const name of names) { const f = path.join(folder, name); if (fs.existsSync(f)) return f; }
  return undefined;
}

/** zcc: the one set, else G850_ZCC, else the one on PATH (undefined when there is none). */
export function findZcc(setting?: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (setting && setting.trim()) return setting.trim();
  if (env.G850_ZCC && env.G850_ZCC.trim()) return env.G850_ZCC.trim();
  return zccOnPath(env);
}

export function missingZcc(): string {
  return L("z88dk の zcc が見つかりません。設定 pcG850.c.zccPath、環境変数 G850_ZCC、PATH のどれかで指定してください（docs/tools/30_Z88DK.md）。",
    "z88dk's zcc was not found. Set it in pcG850.c.zccPath, G850_ZCC in the environment, or PATH (docs/tools/30_Z88DK.md).");
}

/** missingZcc for a file judged to be for z88dk (`reason`: why), with how to run it with the built-in C instead. */
export function missingZccFor(reason?: string): string {
  return missingZcc() + L(
    ` このファイルは z88dk 用と判定しました${reason ? `（${reason}）` : ""}。本体内蔵の C で動かすには、launch.json に "compiler": "builtin" を書くか、設定 pcG850.c.compiler を builtin にしてください（コマンド g850 では --compiler builtin。docs/tools/32_BUILTIN_C.md）。`,
    ` The file was judged to be for z88dk${reason ? ` (${reason})` : ""}. To run it with the built-in C, put "compiler": "builtin" in launch.json or set pcG850.c.compiler to builtin (--compiler builtin for the command g850; docs/tools/32_BUILTIN_C.md).`);
}

const ascii = (text: string): boolean => /^[\x20-\x7e]*$/.test(text);

/**
 * Where zcc's files go: the system's temporary files, or, when that path has characters beyond ASCII (a Windows
 * user name in Japanese), a folder of ASCII that can be made, as z88dk cannot open files there (z88dk v2.5; its
 * own temporary files go there too, through TEMP and TMP). Undefined when there is none.
 */
export function zccTemp(env: NodeJS.ProcessEnv = process.env, tmp: string = os.tmpdir()): string | undefined {
  if (ascii(tmp)) return path.join(tmp, "pc-g850-c");
  const places = process.platform === "win32"
    ? [env.ProgramData && path.join(env.ProgramData, "pc-g850-c"), env.PUBLIC && path.join(env.PUBLIC, "pc-g850-c"), path.join((env.SystemDrive ?? "C:") + "\\", "pc-g850-c")]
    : ["/tmp/pc-g850-c", "/var/tmp/pc-g850-c"];
  for (const place of places) {
    if (!place || !ascii(place)) continue;
    try { fs.mkdirSync(place, { recursive: true }); fs.accessSync(place, fs.constants.W_OK); return place; } catch { /* the next */ }
  }
  return undefined;
}

/** Where a C file's build goes: a folder of its own in zccTemp (undefined when there is none). */
export function buildFolder(source: string, debug: boolean, temp: string | undefined = zccTemp()): string | undefined {
  const hash = crypto.createHash("sha1").update(path.resolve(source).toLowerCase()).digest("hex").slice(0, 12);
  return temp && path.join(temp, `${path.basename(source, path.extname(source)).replace(/[^\w.-]/g, "_")}-${hash}${debug ? "-debug" : ""}`);
}

/** zcc's arguments (run in the source's folder). */
export function zccArguments(source: string, out: string, settings: CSettings): string[] {
  return ["+g800", "-create-app", ...(settings.options ?? DEFAULT_C_OPTIONS), "-m", ...(settings.debug ? ["-debug"] : []), `-o${out}`, path.basename(source)];
}

/**
 * zcc's environment: its own tools beside it on PATH, its lib/config (ZCCCFG) beside its bin unless set, and
 * TEMP and TMP in zccTemp when the system's are not ASCII.
 */
function zccEnvironment(zcc: string, temp: string): NodeJS.ProcessEnv {
  const bin = path.dirname(path.resolve(zcc));
  const env: NodeJS.ProcessEnv = { ...process.env, PATH: bin + path.delimiter + (process.env.PATH ?? process.env.Path ?? "") };
  delete env.Path;
  const config = path.resolve(bin, "..", "lib", "config");
  if (!env.ZCCCFG && fs.existsSync(config)) env.ZCCCFG = config;
  if (!ascii(os.tmpdir())) { env.TEMP = temp; env.TMP = temp; env.TMPDIR = temp; }
  return env;
}

/** What zcc wrote, read as mistakes: "file:line:column: error: ...", "file:line: warning 154: ...", "file::func::0::1:3: error: ..." (the linker). */
export function zccIssues(output: string, source: string): CIssue[] {
  const folder = path.dirname(path.resolve(source));
  const issues: Array<{ file: string; line: number; column: number; severity: "error" | "warning"; message: string }> = [];
  for (const raw of output.split(/\r?\n/)) {
    const text = raw.trimEnd();
    if (!text.trim()) continue;
    const m = /^(.+?\.[ch])(?:::[^:]*::\d+::\d+)?:(\d+)(?::(\d+))?:\s*(.*)$/i.exec(text);
    if (m) {
      const said = m[4].trim();
      const severity = /^warning\b/i.test(said) ? "warning" : "error";
      issues.push({ file: path.resolve(folder, m[1]), line: Math.max(1, Number(m[2])), column: Math.max(1, Number(m[3] ?? 1)), severity, message: said.replace(/^(?:fatal error|error|warning)\s*\d*\s*:\s*/i, "") || said });
    } else if (issues.length > 0 && (/^\s/.test(raw) || /^(?:from|to) /.test(text))) issues[issues.length - 1].message += "\n" + text.trim();
  }
  // A line past the end (sdcc counts the preprocessed text) is put on the last line.
  const lengths = new Map<string, number>();
  return issues.map(i => {
    if (!lengths.has(i.file)) { try { lengths.set(i.file, fs.readFileSync(i.file, "utf8").split(/\r?\n/).length); } catch { lengths.set(i.file, Infinity); } }
    return { ...i, line: Math.min(i.line, lengths.get(i.file)!) };
  });
}

/** The mistakes as "file(line): message", as Program.errors has them. */
export function issueLines(issues: readonly CIssue[], severity: "error" | "warning" = "error"): string[] {
  return issues.filter(i => i.severity === severity).map(i => `${path.basename(i.file)}(${i.line}): ${i.message}`);
}

const quoted = (a: string): string => /[\s"]/.test(a) ? `"${a}"` : a;

interface Prepared { zcc: string; args: string[]; folder: string; out: string; ihx: string; map: string; command: string; env: NodeJS.ProcessEnv }

function prepare(source: string, settings: CSettings): Prepared | string {
  const zcc = settings.zcc ?? findZcc();
  if (!zcc) return missingZcc();
  if (!fs.existsSync(zcc)) return L(`zcc がありません: ${zcc}`, `zcc is not there: ${zcc}`);
  if (!fs.existsSync(source)) return L(`ファイルがありません: ${source}`, `The file is not there: ${source}`);
  const temp = zccTemp();
  const folder = buildFolder(source, !!settings.debug, temp);
  if (!temp || !folder)
    return L(`一時フォルダ ${os.tmpdir()} のパスに ASCII でない文字があり、z88dk はそこにファイルを作れません。ASCII だけのパスのフォルダを作り、環境変数 TEMP と TMP をそこにしてください（docs/tools/30_Z88DK.md）。`,
      `The path of the temporary folder ${os.tmpdir()} has characters beyond ASCII, where z88dk cannot make its files. Make a folder whose path is ASCII and set TEMP and TMP to it (docs/tools/30_Z88DK.md).`);
  fs.mkdirSync(folder, { recursive: true });
  const name = path.basename(source, path.extname(source)).replace(/[^\w.-]/g, "_");
  const ihx = path.join(folder, name + ".ihx"), map = path.join(folder, name + ".map");
  // What an earlier build left is not taken for this one's.
  for (const f of fs.readdirSync(folder)) fs.rmSync(path.join(folder, f), { force: true, recursive: true });
  const args = zccArguments(source, ihx, settings);
  return { zcc, args, folder, out: folder, ihx, map, command: [zcc, ...args].map(quoted).join(" "), env: zccEnvironment(zcc, temp) };
}

function finish(source: string, p: Prepared, code: number | null, output: string): CBuild {
  const issues = zccIssues(output, source);
  const built = code === 0 && fs.existsSync(p.ihx);
  if (!built && !issues.some(i => i.severity === "error"))
    issues.push({ file: path.resolve(source), line: 1, column: 1, severity: "error", message: L(`zcc が失敗しました（終了コード ${code}）: ${output.trim().split(/\r?\n/).slice(-3).join(" / ")}`, `zcc failed (exit code ${code}): ${output.trim().split(/\r?\n/).slice(-3).join(" / ")}`) });
  const program = built ? cProgram(source, fs.readFileSync(p.ihx, "latin1"), fs.existsSync(p.map) ? fs.readFileSync(p.map, "latin1") : "", path.dirname(path.dirname(path.resolve(p.zcc)))) : undefined;
  return { ok: built && !!program && program.errors.length === 0, issues, output, command: p.command, ihx: p.ihx, program };
}

/** Builds a C file with zcc (the extension: not to hold up VS Code). */
export function buildC(source: string, settings: CSettings): Promise<CBuild> {
  const file = path.resolve(source);
  const p = prepare(file, settings);
  if (typeof p === "string") return Promise.resolve(failed(file, p));
  return new Promise(resolve => {
    execFile(p.zcc, p.args, { cwd: path.dirname(file), env: p.env, windowsHide: true, timeout: 300000, maxBuffer: 16 * 1024 * 1024, encoding: "utf8" }, (error, stdout, stderr) => {
      const code = error ? (typeof (error as NodeJS.ErrnoException & { code?: unknown }).code === "number" ? (error as unknown as { code: number }).code : 1) : 0;
      resolve(finish(file, p, code, `${stdout ?? ""}${stderr ?? ""}` || (error && !stdout && !stderr ? error.message : "")));
    });
  });
}

/** Builds a C file with zcc and waits (the command g850, the tests). */
export function buildCSync(source: string, settings: CSettings): CBuild {
  const file = path.resolve(source);
  const p = prepare(file, settings);
  if (typeof p === "string") return failed(file, p);
  const r = spawnSync(p.zcc, p.args, { cwd: path.dirname(file), env: p.env, windowsHide: true, timeout: 300000, maxBuffer: 16 * 1024 * 1024, encoding: "utf8" });
  return finish(file, p, r.status, `${r.stdout ?? ""}${r.stderr ?? ""}` || (r.error ? r.error.message : ""));
}

function failed(file: string, why: string): CBuild {
  return { ok: false, issues: [{ file, line: 1, column: 1, severity: "error", message: why }], output: why, command: "", ihx: "" };
}

/**
 * A Program of what zcc put out: the Intel HEX as it is, the lines of C (with -debug) as its lines, the map's
 * symbols as its labels. A global variable is a symbol by its own name too (result as well as _result).
 */
export function cProgram(source: string, hexText: string, mapText: string, zccRoot?: string): Program {
  const file = path.resolve(source);
  const plain = Program.fromHex(file, hexText);
  if (plain.errors.length > 0 || !mapText) return plain;
  const inside = (f: string, folder: string): boolean => { const r = path.relative(folder, f); return !r.startsWith("..") && !path.isAbsolute(r); };
  const info = readDebugInfo(mapText, {
    source: file, origin: plain.origin, binary: plain.binary,
    isOwn: f => fs.existsSync(f) && inside(f, path.dirname(file)) && !(zccRoot && inside(f, zccRoot))
  });
  const lines: AsmLine[] = info.lines.map(l => ({ file: l.file, line: l.line - 1, address: l.address, length: l.length, code: true }));
  const labels = new Map<string, number>(), symbols = new Map<string, bigint>();
  for (const s of mapSymbols(mapText)) {
    if (s.kind !== "addr" || /^__(?:C_LINE|CDBINFO|ASM_LINE)_/.test(s.name)) continue;
    labels.set(s.name, s.address);
    symbols.set(s.name.toUpperCase(), BigInt(s.address));
  }
  // The program's own names win over the library's labels (crt0's start, end, loop ...).
  for (const g of info.globals) if (g.place.kind === "memory") symbols.set(g.name.toUpperCase(), BigInt(g.place.address));
  for (const f of info.functions) { labels.set(f.name, f.start); symbols.set(f.name.toUpperCase(), BigInt(f.start)); }
  // Of labels at one address, the C name stays (main, not _main).
  for (const f of info.functions) labels.delete("_" + f.name);
  const own = [...new Set(info.lines.map(l => l.file))];
  return Program.fromHex(file, hexText, { lines, labels, symbols, inputFiles: own.length > 0 ? own : [file], c: info });
}

function mapSymbols(text: string): Array<{ name: string; address: number; kind: string }> {
  const out: Array<{ name: string; address: number; kind: string }> = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^(\S+)\s*=\s*\$([0-9A-Fa-f]+)\s*;\s*([^,]*),/.exec(line.trim());
    if (m) out.push({ name: m[1], address: parseInt(m[2], 16) & 0xffff, kind: m[3].trim() });
  }
  return out;
}

export type { CDebugInfo };
