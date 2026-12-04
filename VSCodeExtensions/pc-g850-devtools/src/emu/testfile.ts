// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/emu/testfile.ts (2026-12-01) and made over for the PC-G850 (Z80).
// *.g850test.json: tests that call a routine of an assembly or BASIC program (or type a
// BASIC line) in the emulator and check registers, memory, variables and the screen.
import * as fs from "node:fs";
import * as path from "node:path";
import { decodeLcd, WIDTH } from "../lcd/lcdFile";
import { EmulatorClient, Registers } from "./client";
import { loadProgram } from "./prepare";
import { assembleProgram } from "./builtinAsm";
import { BuildOptions, HEX_FILE, hex4, parseNumber, Program } from "./program";
import { pcG850Dialect } from "../dialects/pcG850";
import { lint } from "../linter/parser";
import { charCode, findVariable, readBasicVariables, shownText, sourceLineNumbers, variableTop } from "./basic";
import { FLAGS, registerValue, setRegister } from "./asmValues";
import { BasicSession } from "./basicSession";
import { BasicWatch } from "./basicState";
import { plainJson } from "../jsonc";
import { L } from "../l10n";
import { buildCSync, C_FILE, CSettings, issueLines } from "../c/zcc";
import { buildBuiltinProgram, BuiltinProgram, chooseCCompiler, CScreen, readFromDisk, SourceReader } from "../c/builtin";
import { BuiltinCSession, placeText } from "./builtinC";

export type Value = number | string;

export interface Expectations {
  /** A, F, BC, DE, HL, IX, IY, SP, the halves (B, C, D, E, H, L ...), AF, and the flags CY, Z, S, PV (0 or 1). */
  readonly registers?: Readonly<Record<string, Value>>;
  /** Address (label, expression or number) → bytes, or text (its character codes). */
  readonly memory?: Readonly<Record<string, readonly number[] | string>>;
  /** Text that must be on the LCD (each one, when a list). */
  readonly screen?: string | readonly string[];
  /** A .lcd or .pixels file (relative to the test file) the LCD must be the same as, dot for dot. */
  readonly picture?: string;
  /** BASIC variables: A, XY, B$, P(1). Numbers and text are compared as such. */
  readonly variables?: Readonly<Record<string, Value>>;
  /** How BASIC is left: at its prompt, still running, or with an error (which is a failure otherwise). */
  readonly state?: "ended" | "running" | "error";
  /** Text of the error ("ERROR 21", "ERROR 21 IN 20", "BREAK IN 10"). */
  readonly error?: string;
}

export interface TestCase {
  readonly name: string;
  /** Routine to call: a label, or an address; in a BASIC program the line of a subroutine. */
  readonly call?: string | number;
  /** BASIC to type at the prompt instead of calling (a newline ends each line). */
  readonly basic?: string;
  /** Typed when the BASIC line has run or waits (INPUT), line by line. */
  readonly type?: string;
  /** BASIC variables set before. */
  readonly variables?: Readonly<Record<string, Value>>;
  /** Keys pressed one after another when the BASIC line has run (or not ended in time); "wait:1" waits a second. */
  readonly keys?: readonly string[];
  /** Registers set before the call. */
  readonly registers?: Readonly<Record<string, Value>>;
  /** Memory written before the call. */
  readonly memory?: Readonly<Record<string, readonly number[] | string>>;
  readonly expect?: Expectations;
  /** CPU cycles the routine may take (8000000 a second on the PC-G850 series; 5 seconds by default). */
  readonly maxCycles?: number;
}

export interface TestFile {
  /** The assembly, BASIC or C program (or an Intel HEX), relative to the test file. */
  readonly program: string;
  /**
   * For an assembly source: "builtin" assembles it with the machine's own assembler (in TEXT, src/emu/builtinAsm.ts)
   * before the tests, "g850asm" (the default) writes g850asm's bytes.
   */
  readonly assembler?: "builtin" | "g850asm";
  readonly tests: readonly TestCase[];
}

export interface TestResult {
  readonly name: string;
  readonly passed: boolean;
  readonly messages: string[];
  readonly durationMs: number;
}

/** The names of what can be set and checked as registers. */
const REGISTER_NAME = /^(?:A|F|B|C|D|E|H|L|AF|BC|DE|HL|IX|IY|SP|PC|AF'|BC'|DE'|HL'|I|R|IXH|IXL|IYH|IYL|CY|Z|S|PV)$/i;

/** Reads the JSON of a test file; // and /* *\/ comments are allowed. */
export function parseTestFile(text: string, options: { builtinC?: (program: string) => boolean } = {}): TestFile {
  const spec = JSON.parse(plainJson(text)) as TestFile;
  if (typeof spec.program !== "string") throw new Error(L("\"program\"（.asm、.bas、.c、または Intel HEX の .hex・.ihx のファイル）がありません。", "\"program\" (a .asm, .bas, .c, or Intel HEX .hex or .ihx file) is missing."));
  const isBasic = BASIC_FILE.test(spec.program);
  if (!Array.isArray(spec.tests)) throw new Error(L("\"tests\" の配列がありません。", "The \"tests\" array is missing."));
  // A name that is not known would check nothing, and the test would pass.
  const known = (where: string, o: object, names: readonly string[]): void => {
    if (typeof o !== "object" || o === null || Array.isArray(o)) throw new Error(L(`${where} は { } で書きます。`, `${where} must be an object.`));
    const wrong = Object.keys(o).filter(k => !names.includes(k));
    if (wrong.length > 0) throw new Error(L(`${where} に知らない項目があります: ${wrong.join("、")}（使えるもの: ${names.join(" ")}）`, `${where} has unknown items: ${wrong.join(", ")} (known: ${names.join(" ")})`));
  };
  const bytes = (where: string, o: unknown): void => {
    if (o === undefined) return;
    if (typeof o !== "object" || o === null || Array.isArray(o)) throw new Error(L(`${where} は { } で書きます。`, `${where} must be an object.`));
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === "string") continue;
      if (!Array.isArray(v) || v.length === 0 || v.some(b => !Number.isInteger(b) || b < -128 || b > 255)) throw new Error(L(`${where} の ${k} は、0〜255 の数の配列か文字列です。`, `${where}: ${k} must be a list of numbers 0-255, or text.`));
    }
  };
  const isText = (v: unknown): boolean => typeof v === "string" || (Array.isArray(v) && v.length > 0 && v.every(x => typeof x === "string"));
  known(L("テストのファイル", "The test file"), spec, ["$schema", "program", "assembler", "tests"]);
  if (spec.assembler !== undefined && !["builtin", "g850asm"].includes(spec.assembler)) throw new Error(L("\"assembler\" は \"builtin\" か \"g850asm\" です。", "\"assembler\" is \"builtin\" or \"g850asm\"."));
  if (spec.assembler === "builtin" && (isBasic || C_FILE.test(spec.program) || HEX_FILE.test(spec.program))) throw new Error(L("\"assembler\" はアセンブリのソースのテストに使います。", "\"assembler\" is for tests of an assembly source."));
  const names = new Set<string>();
  // A program of the built-in C is started as it is: no call, no BASIC, no registers or variables to set or check.
  const builtin = C_FILE.test(spec.program) && (options.builtinC?.(spec.program) ?? false);
  spec.tests.forEach((t, i) => {
    if (builtin) {
      const not = ["call", "basic", "registers", "variables"].filter(k => k in t).concat(["registers", "variables"].filter(k => typeof t.expect === "object" && t.expect !== null && k in t.expect).map(k => `expect.${k}`));
      if (not.length > 0) throw new Error(L(`tests[${i}]: 本体の C のプログラムには使えません: ${not.join("、")}（使えるのは type、keys、memory、maxCycles、expect の screen、picture、memory、state、error）`, `tests[${i}]: not for a program of the built-in C: ${not.join(", ")} (it takes type, keys, memory, maxCycles, and expect's screen, picture, memory, state, error)`));
    }
    known(`tests[${i}]`, t, ["name", "call", "basic", "type", "keys", "registers", "variables", "memory", "maxCycles", "expect"]);
    if (typeof t.name !== "string") throw new Error(L(`tests[${i}] に "name" がありません。`, `tests[${i}] has no "name".`));
    if (names.has(t.name)) throw new Error(L(`同じ名前のテストがあります: ${t.name}`, `Two tests have the name ${t.name}`));
    names.add(t.name);
    const where = `"${t.name}"`;
    if (isBasic) {
      const not = ["registers"].filter(k => k in t);
      if (not.length > 0) throw new Error(L(`${where}: BASIC のプログラムには使えません: ${not.join("、")}`, `${where}: not for a BASIC program: ${not.join(", ")}`));
      if (t.call !== undefined && (!/^\d+$|^\*[A-Z][A-Z0-9]*$/i.test(String(t.call)))) throw new Error(L(`${where}: "call" はサブルーチンの行番号か *ラベル です。`, `${where}: "call" is the line or *label of a subroutine.`));
    } else if (t.call !== undefined && typeof t.call !== "string") throw new Error(L(`${where}: "call" はラベルか式です。`, `${where}: "call" is a label or an expression.`));
    else if (!builtin && t.basic === undefined && ("type" in t || "variables" in t)) throw new Error(L(`${where}: "type" と "variables" は "basic" と一緒に使います。`, `${where}: "type" and "variables" go with "basic".`));
    const plain = (what: string, o: unknown): void => {
      if (o === undefined) return;
      if (typeof o !== "object" || o === null || Array.isArray(o)) throw new Error(L(`${what} は { } で書きます。`, `${what} must be an object.`));
      for (const [k, v] of Object.entries(o)) {
        if (!/^[A-Z][A-Z0-9]*[$]?(?:\([0-9]+(?:,[0-9]+)?\))?$/i.test(k)) throw new Error(L(`${what}: 変数の名前ではありません: ${k}`, `${what}: not the name of a variable: ${k}`));
        if (typeof v !== "string" && !Number.isFinite(v)) throw new Error(L(`${what} の ${k} は、数か文字列です。`, `${what}: ${k} must be a number or text.`));
        if (/\$/.test(k) !== (typeof v === "string")) throw new Error(L(`${what} の ${k}: 文字変数（$）には文字列、ほかには数を書きます。`, `${what}: ${k}: text for $ variables, numbers for the others.`));
      }
    };
    if (t.type !== undefined && typeof t.type !== "string") throw new Error(L(`${where}: "type" は文字列です。`, `${where}: "type" is text.`));
    plain(`${where} "variables"`, t.variables);
    if (t.basic !== undefined && typeof t.basic !== "string") throw new Error(L(`${where}: "basic" は文字列です。`, `${where}: "basic" is text.`));
    if (!isBasic && t.basic !== undefined && t.call !== undefined) throw new Error(L(`${where}: "basic" と "call" は一緒に書けません。`, `${where}: "basic" and "call" do not go together.`));
    if (!isBasic && !builtin && t.basic === undefined && t.keys !== undefined) throw new Error(L(`${where}: "keys" は "basic" と一緒に使います。`, `${where}: "keys" goes with "basic".`));
    const registers = (what: string, o: unknown): void => { if (o !== undefined) known(what, o as object, Object.keys(o as object).filter(k => REGISTER_NAME.test(k))); };
    registers(`${where} "registers"`, t.registers);
    registers(`${where} "expect.registers"`, t.expect?.registers);
    if (t.maxCycles !== undefined && !(Number.isInteger(t.maxCycles) && t.maxCycles > 0)) throw new Error(L(`${where}: "maxCycles" は 1 以上の数です。`, `${where}: "maxCycles" is a number above 0.`));
    if (t.keys !== undefined && !(Array.isArray(t.keys) && t.keys.length === 0) && !isText(t.keys)) throw new Error(L(`${where}: "keys" は文字列の配列です。`, `${where}: "keys" is a list of names.`));
    bytes(`${where} "memory"`, t.memory);
    if (t.expect === undefined) return;
    known(`${where} "expect"`, t.expect, ["registers", "memory", "screen", "picture", "variables", "state", "error"]);
    plain(`${where} "expect.variables"`, t.expect.variables);
    if (t.expect.state !== undefined && !["ended", "running", "error"].includes(t.expect.state)) throw new Error(L(`${where}: "state" は "ended"、"running"、"error" のどれかです。`, `${where}: "state" is "ended", "running" or "error".`));
    if (t.expect.error !== undefined && typeof t.expect.error !== "string") throw new Error(L(`${where}: "error" は文字列です。`, `${where}: "error" is text.`));
    if (!isBasic && !builtin && t.basic === undefined && ["variables", "state", "error"].some(k => k in t.expect!)) throw new Error(L(`${where}: "variables"、"state"、"error" は "basic" のテストで調べます。`, `${where}: "variables", "state" and "error" are checked in tests with "basic".`));
    if (isBasic && t.expect.registers) throw new Error(L(`${where}: BASIC のプログラムでは registers は調べられません。`, `${where}: registers cannot be checked in a BASIC program.`));
    bytes(`${where} "expect.memory"`, t.expect.memory);
    if (t.expect.screen !== undefined && !isText(t.expect.screen)) throw new Error(L(`${where}: "screen" は文字列か文字列の配列です。`, `${where}: "screen" is text or a list of texts.`));
    if (t.expect.picture !== undefined && typeof t.expect.picture !== "string") throw new Error(L(`${where}: "picture" はファイル名です。`, `${where}: "picture" is a file name.`));
  });
  return spec;
}

/** The 0-based line of a test's "name" in the file text (for showing failures there). */
export function testLine(text: string, name: string): number {
  const lines = text.split(/\r?\n/);
  const quoted = JSON.stringify(name);
  const index = lines.findIndex(l => /"name"\s*:/.test(l) && l.includes(quoted));
  return Math.max(0, index);
}

/** What is tested: an assembled (or built, for C) program, or the source of a BASIC program. */
export interface BasicTarget { readonly file: string; readonly source: string; readonly errors: readonly string[] }
export type TestTarget = Program | BasicTarget | BuiltinCTarget;
export const BASIC_FILE = /\.(?:bas|basic|g850)$/i;

/**
 * A program to be tested, by its file name; its mistakes are in `errors`. A C file is for the built-in C or for
 * z88dk (`c`'s compiler, else judged from the source: src/c/builtin.ts); one for z88dk is built with zcc (`c` gives
 * where it is and its options; the caller sees that zcc is there before).
 */
export function testTarget(file: string, source: string, options: () => BuildOptions, c?: () => CSettings, read?: SourceReader): TestTarget {
  if (HEX_FILE.test(file)) return Program.fromHex(file, source);
  if (C_FILE.test(file) && chooseCCompiler(source, c?.().compiler).compiler === "builtin") return builtinCTarget(file, read);
  if (C_FILE.test(file)) {
    const build = buildCSync(file, c?.() ?? {});
    return build.program ?? { file, source, errors: issueLines(build.issues).length > 0 ? issueLines(build.issues) : [build.output.trim() || L("C のビルドに失敗しました。", "The C build failed.")] };
  }
  if (!BASIC_FILE.test(file)) return Program.build(file, source, options());
  const errors = lint(source, pcG850Dialect, { requireLineNumbers: true, checkMissingTargets: true }).filter(i => i.severity === "error");
  return { file, source, errors: errors.map(i => `${path.basename(file)}(${i.range.line + 1}): ${i.message}`) };
}

function valueOf(program: Program | undefined, v: Value): number {
  if (typeof v === "number") return v;
  const n = parseNumber(v);
  if (n === undefined && !program) throw new Error(L(`アドレスではありません: ${v}`, `Not an address: ${v}`));
  return n ?? program!.resolve(v);
}

/** What the line that calls a subroutine POKEs into its own REM when the subroutine has come back. */
const MARK = 165, PLACE = "00000";

/**
 * A subroutine of a BASIC program is run from a line put after its last: GOSUB, then a POKE
 * of a mark into the REM at the end of that same line (the address is put in once the
 * program is in RAM), so that a RETURN tells itself from an END in the subroutine.
 */
function withCalls(source: string, spec: TestFile): { source: string; lines: Map<string, number> } {
  const lines = new Map<string, number>(), added: string[] = [];
  let next = Math.max(0, ...sourceLineNumbers(source).map(n => n ?? 0));
  // A program that runs past its last line must not come into these.
  if (spec.tests.some(t => t.call !== undefined)) added.push(`${++next} END`);
  for (const call of spec.tests.map(t => t.call).filter(c => c !== undefined).map(String)) {
    if (lines.has(call)) continue;
    if (++next > 65279) throw new Error(L("行番号 65279 の後に、テスト用の行を足せません。", "There is no line number after 65279 for the test."));
    lines.set(call, next);
    added.push(`${next} GOSUB ${call}:POKE ${PLACE},${MARK}:END:REM X`);
  }
  return { source: added.length > 0 ? `${source.replace(/\u001a\s*$/, "").replace(/\s*$/, "")}\n${added.join("\n")}\n` : source, lines };
}

/** Where a call line's mark is, once its POKE has been given the address. */
async function placeMarks(client: EmulatorClient, session: BasicSession, calls: ReadonlyMap<string, number>): Promise<Map<number, number>> {
  const marks = new Map<number, number>();
  for (const number of new Set(calls.values())) {
    const line = session.lineNumbered(number);
    if (!line) continue;
    const bytes = await client.read(line.first, line.length);
    const place = bytes.indexOf(Buffer.from(PLACE, "latin1"));
    const rem = bytes.indexOf(Buffer.from([0xfe, 0x59]));
    if (place < 0 || rem < 0) continue;
    const mark = line.first + rem + 2;
    await client.write(line.first + place, Buffer.from(String(mark).padStart(5, "0"), "latin1"));
    marks.set(number, mark);
  }
  return marks;
}

/** A text as BASIC typed on the keys makes it: pieces in quotes, CHR$ for what has no key (small letters, kana, quotes). */
function textExpression(t: string): string {
  const typable = (c: string): boolean => /^[A-Z0-9 !#$%&'<>@[\]{}\\|~_:?,.=+\-*/();^]$/.test(c);
  const parts: string[] = [];
  let piece = "";
  for (const c of t) {
    if (typable(c)) { piece += c; continue; }
    if (piece) { parts.push(`"${piece}"`); piece = ""; }
    const code = charCode(c) ?? c.charCodeAt(0);
    if (code > 0xff) throw new Error(L(`本体にない文字です: ${c}`, `Not a character of the machine: ${c}`));
    parts.push(`CHR$(${code})`);
  }
  if (piece) parts.push(`"${piece}"`);
  return parts.join("+") || '""';
}

/** What is typed at the prompt to set variables, a line each. */
function assignments(variables: Readonly<Record<string, Value>>): string {
  return Object.entries(variables).map(([name, v]) => `${name.toUpperCase()}=${typeof v === "string" ? textExpression(v) : v}\n`).join("");
}

function bytesOf(v: readonly number[] | string): number[] {
  return typeof v === "string" ? [...v].map(c => c.charCodeAt(0) & 0xff) : v.map(x => x & 0xff);
}

const hex = (n: number, width = 2): string => n.toString(16).toUpperCase().padStart(width, "0") + "h";

function register(registers: Registers, name: string): number | undefined {
  const key = name.toUpperCase();
  if (key in FLAGS) return (registers.F & FLAGS[key]) !== 0 ? 1 : 0;
  const value = registerValue(registers, key);
  return typeof value === "number" ? value : undefined;
}

/**
 * Runs the tests of one file on a machine that already has BASIC at its prompt.
 * The machine is saved once with the program in it, and every test starts from there.
 */
export async function runTests(
  client: EmulatorClient,
  target: TestTarget,
  spec: TestFile,
  options: { folder?: string; only?: ReadonlySet<string>; log?: (text: string) => void; onResult?: (result: TestResult) => void; cancelled?: () => boolean; assembler?: string } = {}
): Promise<TestResult[]> {
  if (isBuiltinCTarget(target)) return runBuiltinC(client, target, spec, options);
  const program = target instanceof Program ? target : undefined;
  let session: BasicSession | undefined, calls = new Map<string, number>(), marks = new Map<number, number>();
  if (program && machineAssembler(program, spec, options.assembler)) {
    // Assembled by the machine's own assembler, into the place g850asm's bytes (--syntax builtin) tell.
    if (!program.builtinSyntax) throw new Error(L("本体のアセンブラで組むソースは、内蔵アセンブラの書式で読みます（--syntax builtin）。", "A source the built-in assembler assembles is read in its syntax (--syntax builtin)."));
    await assembleProgram(client, program, program.source ?? "", options.log);
  } else if (program) await loadProgram(client, program, options.log);
  else {
    const { source, lines } = withCalls((target as BasicTarget).source, spec);
    calls = lines;
    session = await BasicSession.load(client, path.basename(target.file), source, options.log);
    marks = await placeMarks(client, session, calls);
  }
  try { return await runEach(client, target, program, calls, marks, spec, options); } finally { session?.dispose(); }
}

type RunOptions = Parameters<typeof runTests>[3] & object;

/** Whether an assembly source is assembled by the machine's own assembler: `given` (--assembler), else the test file's "assembler". */
export function machineAssembler(program: Program | string, spec: Pick<TestFile, "assembler">, given?: string): boolean {
  const file = typeof program === "string" ? program : program.file;
  if (C_FILE.test(file) || HEX_FILE.test(file) || BASIC_FILE.test(file)) return false;
  if (typeof program !== "string" && program.c) return false;
  return (given ?? spec.assembler) === "builtin";
}

/** Whether a variable has this value; text with the codes the machine has for it. */
function hasValue(got: string | undefined, want: Value): boolean {
  if (got === undefined) return false;
  if (typeof want === "number") return Number(got) === want || Math.abs(Number(got) - want) <= Math.abs(want) * 1e-9;
  return got === JSON.stringify(shownText(Uint8Array.from([...want].map(c => charCode(c) ?? c.charCodeAt(0) & 0xff))));
}

async function runEach(client: EmulatorClient, target: TestTarget, program: Program | undefined, calls: ReadonlyMap<string, number>, marks: ReadonlyMap<number, number>, spec: TestFile, options: RunOptions): Promise<TestResult[]> {
  const base = await client.saveState(), watch = await BasicWatch.create(client);
  const hz = client.info?.cpuHz ?? 8000000, top = variableTop(client.info?.family);
  const results: TestResult[] = [];
  for (const test of spec.tests) {
    if (options.only && !options.only.has(test.name)) continue;
    if (options.cancelled?.()) break;
    const started = Date.now();
    const messages: string[] = [];
    try {
      await client.loadState(base);
      for (const [where, data] of Object.entries(test.memory ?? {})) await client.write(valueOf(program, where), Uint8Array.from(bytesOf(data)));
      let registers: Registers | undefined, running = "", error: string | undefined, broken = false, returned = true;
      // In a BASIC program a line given with a call gets things ready for it (DIM ...).
      const callLine = !program && test.call !== undefined ? calls.get(String(test.call)) : undefined;
      const call = callLine !== undefined ? `GOTO ${callLine}` : undefined;
      const line = call ?? test.basic ?? (program ? undefined : "RUN");
      const look = async (): Promise<string> => {
        const now = await watch.look(broken);
        error ??= now.error;
        return now.state;
      };
      const enter = async (text: string): Promise<void> => {
        const typed = await client.typeLines(text, hz / 2);
        if (typed.skipped) messages.push(L(`キーで入力できない文字を省きました: ${typed.skipped}`, `Left out characters that cannot be typed on the keys: ${typed.skipped}`));
      };
      const limit = test.maxCycles ?? hz * 5;
      if (line !== undefined) {
        await client.tap("CLS");
        if (call !== undefined && test.basic !== undefined) {
          await enter(test.basic.endsWith("\n") ? test.basic : test.basic + "\n");
          const ready = await watch.look();
          if (ready.state !== "ended") throw new Error(L(`準備の "basic" が終わりません（${ready.error ?? ready.state}）。`, `The "basic" before the call did not end (${ready.error ?? ready.state}).`));
        }
        if (test.variables) {
          await enter(assignments(test.variables));
          const { variables } = await readBasicVariables((at, n) => client.read(at, n), top);
          for (const [name, v] of Object.entries(test.variables))
            if (!hasValue(findVariable(variables, name)?.value, v)) throw new Error(L(`変数 ${name} に ${JSON.stringify(v)} を入れられません（今の値 ${findVariable(variables, name)?.value ?? "なし"}）。`, `The variable ${name} cannot be set to ${JSON.stringify(v)} (it is ${findVariable(variables, name)?.value ?? "not there"}).`));
          await client.tap("CLS");
        }
        const mark = callLine !== undefined ? marks.get(callLine) : undefined;
        if (mark !== undefined) await client.write(mark, Uint8Array.of(0));
        // Typing a line takes its time too: it does not count.
        await enter(line.endsWith("\n") ? line : line + "\n");
        // Wait for a program started by the line to finish (BUSY goes out), within the limit.
        let spent = hz / 2;
        const answers = (test.type ?? "").split("\n");
        for (const [i, answer] of answers.entries()) {
          const more = i < answers.length - 1;
          if (answer === "" && !more) break;
          await enter(answer + (more ? "\n" : ""));
        }
        while ((await client.mode()).busy && spent < limit) spent += (await client.run(hz / 4)).cycles;
        // The message of an error takes a moment more.
        if (!(await client.mode()).busy) await client.run(hz / 4);
        await look();
        if (spent >= limit && !test.keys && (await client.mode()).busy) running = L(`（まだ実行中です。maxCycles ${limit}）`, ` (still running: maxCycles ${limit})`);
        for (const key of test.keys ?? []) {
          const pause = /^wait:(\d+(?:\.\d+)?)$/i.exec(key);
          if (pause) await client.run(hz * Number(pause[1]));
          else {
            broken = broken || /^(ON\/BRK|BREAK|BRK|ON)$/i.test(key);
            await client.key(key, true);
            await client.run(hz / 5);
            await client.key(key, false);
            await client.run(hz);
          }
          await look();
        }
        registers = await client.registers();
        returned = mark === undefined || (await client.read(mark, 1))[0] === MARK;
      } else {
        const entry = program!.entry(test.call as string | undefined);
        await client.call(entry);
        for (const [name, v] of Object.entries(test.registers ?? {})) {
          const key = name.toUpperCase(), value = valueOf(program, v);
          if (key in FLAGS) { const f = (await client.registers()).F; await client.setRegister("F", value ? f | FLAGS[key] : f & ~FLAGS[key]); }
          else await setRegister(client, key, value);
        }
        const run = await client.run(limit);
        if (run.reason === "return") registers = run.registers;
        else if (run.reason === "timeout") {
          const at = `PC=${hex4(run.pc)}${program!.symbolFor(run.pc) ? " " + program!.symbolFor(run.pc) : ""}`;
          messages.push(L(`${limit} サイクル以内に戻りませんでした（${at}）。`, `Did not return within ${limit} cycles (${at}).`));
        }
        else messages.push(L(`ブレークポイントで止まりました（PC=${hex4(run.pc)}）。`, `Stopped at a breakpoint (PC=${hex4(run.pc)}).`));
      }
      const expect = test.expect ?? {};
      if (registers) {
        for (const [name, v] of Object.entries(expect.registers ?? {})) {
          const got = register(registers, name);
          const want = valueOf(program, v);
          if (got === undefined) messages.push(L(`レジスタ ${name} はありません。`, `There is no register ${name}.`));
          else if (got !== want) messages.push(L(`${name.toUpperCase()}: 期待 ${want}（${hex(want)}）、実際 ${got}（${hex(got)}）`, `${name.toUpperCase()}: expected ${want} (${hex(want)}), got ${got} (${hex(got)})`));
        }
      }
      await checkMemory(client, program, expect, messages);
      if (line !== undefined) {
        const now = await look(), state = now === "menu" || now === "running" ? now : error !== undefined ? "error" : "ended";
        const wanted = expect.state ?? (expect.error !== undefined ? "error" : undefined);
        const shown = ((await client.screen()).text ?? "").trim();
        // A subroutine comes back; a program may go on.
        if (wanted !== undefined ? state !== wanted : state === "menu" || (!program && (state === "error" || (call !== undefined && state === "running"))))
          messages.push(L(`状態: 期待 ${wanted ?? "ended か running"}、実際 ${state === "menu" ? "BASIC の外" : state}${error ? `（${error}）` : ""}。画面:\n${shown}`, `State: expected ${wanted ?? "ended or running"}, got ${state === "menu" ? "out of BASIC" : state}${error ? ` (${error})` : ""}. Screen:\n${shown}`));
        if (call !== undefined && wanted === undefined && state === "ended" && !returned)
          messages.push(L("RETURN で戻りませんでした（サブルーチンの中で終わっています）。", "It did not RETURN: the program ended inside the subroutine."));
        if (expect.error !== undefined && !(error ?? "").includes(expect.error)) messages.push(L(`エラー: 期待「${expect.error}」、実際「${error ?? "なし"}」`, `Error: expected "${expect.error}", got "${error ?? "none"}"`));
      }
      if (expect.variables) {
        const { variables } = await readBasicVariables((at, n) => client.read(at, n), top);
        for (const [name, want] of Object.entries(expect.variables)) {
          const got = findVariable(variables, name)?.value;
          if (!hasValue(got, want)) messages.push(L(`${name}: 期待 ${JSON.stringify(want)}、実際 ${got ?? "（変数がない）"}`, `${name}: expected ${JSON.stringify(want)}, got ${got ?? "(no such variable)"}`));
        }
      }
      await checkScreen(client, expect, options.folder ?? path.dirname(target.file), running, messages);
    } catch (error) {
      messages.push(error instanceof Error ? error.message : String(error));
    }
    const result: TestResult = { name: test.name, passed: messages.length === 0, messages, durationMs: Date.now() - started };
    results.push(result);
    options.onResult?.(result);
  }
  return results;
}

/** expect.memory: the bytes at each address (a label or expression of the program, or a number). */
async function checkMemory(client: EmulatorClient, program: Program | undefined, expect: Expectations, messages: string[]): Promise<void> {
  for (const [where, data] of Object.entries(expect.memory ?? {})) {
    const want = bytesOf(data), address = valueOf(program, where);
    const got = [...await client.read(address, want.length)];
    if (got.length !== want.length || got.some((b, i) => b !== want[i])) {
      const wanted = want.map(b => hex(b, 2).slice(0, 2)).join(" "), actual = got.map(b => hex(b, 2).slice(0, 2)).join(" ");
      messages.push(L(`${where}（${hex4(address)}h）: 期待 ${wanted}、実際 ${actual}`, `${where} (${hex4(address)}h): expected ${wanted}, got ${actual}`));
    }
  }
}

/** expect.screen (text on the LCD) and expect.picture (the LCD dot for dot, a .lcd or .pixels file in `folder`). */
async function checkScreen(client: EmulatorClient, expect: Expectations, folder: string, running: string, messages: string[]): Promise<void> {
  if (expect.screen !== undefined) {
    const text = (await client.screen()).text ?? "";
    for (const want of typeof expect.screen === "string" ? [expect.screen] : expect.screen)
      if (!text.includes(want)) messages.push(L(`画面に「${want}」がありません${running}。画面:\n${text}`, `"${want}" is not on the screen${running}. Screen:\n${text}`));
  }
  if (expect.picture !== undefined) {
    const want = decodeLcd(fs.readFileSync(path.resolve(folder, expect.picture)));
    const screen = await client.screen();
    const shown = Buffer.from(screen.pixels, "base64");
    if (!want) messages.push(L(`${expect.picture} は LCD の絵ではありません。`, `${expect.picture} is not an LCD picture.`));
    else {
      // The char-cell glasses (144 x 32) are checked against the top of the picture.
      const count = Math.min(want.dots.length, screen.width * screen.height);
      const wrong: number[] = [];
      for (let i = 0; i < count; i++) if (((shown[i >> 3] >> (7 - (i & 7))) & 1) !== want.dots[i]) wrong.push(i);
      if (wrong.length > 0) messages.push(L(`${expect.picture} と ${wrong.length} ドット違います（最初は x=${wrong[0] % WIDTH}, y=${Math.floor(wrong[0] / WIDTH)}。全部で ${count} ドット）。`, `${wrong.length} of ${count} dots differ from ${expect.picture} (the first at x=${wrong[0] % WIDTH}, y=${Math.floor(wrong[0] / WIDTH)}).`));
    }
  }
}

// ---- The built-in C ----

/** A program of the built-in C: its files as they go into TEXT and the RAM disk (src/c/builtin.ts). */
export interface BuiltinCTarget { readonly kind: "builtin-c"; readonly file: string; readonly program?: BuiltinProgram; readonly errors: readonly string[] }

export const isBuiltinCTarget = (t: TestTarget): t is BuiltinCTarget => (t as BuiltinCTarget).kind === "builtin-c";

/** A C file for the built-in C, its files read with `read` (from the disk unless said); what cannot go into the machine is in `errors`. */
export function builtinCTarget(file: string, read: SourceReader = readFromDisk): BuiltinCTarget {
  const { program, issues } = buildBuiltinProgram(file, read);
  return { kind: "builtin-c", file: path.resolve(file), program, errors: issues.filter(i => i.severity === "error").map(i => `${path.basename(i.file)}(${i.line}): ${i.message}`) };
}

/** How a run of the built-in C stands, in the words of the test files. */
function builtinState(screen: CScreen): "running" | "ended" | "error" {
  return screen.state === "running" ? "running" : screen.state === "runtimeError" || screen.state === "compileError" ? "error" : "ended";
}

/**
 * The tests of a built-in C program: it goes into TEXT and onto the RAM disk and is compiled and started once
 * (the C menu's G); every test starts from that moment. Then, as for BASIC: half a second, "type", the run up to
 * its end (*EXIT, an error) or maxCycles, the "keys"; then what is expected.
 */
async function runBuiltinC(client: EmulatorClient, target: BuiltinCTarget, spec: TestFile, options: RunOptions): Promise<TestResult[]> {
  const results: TestResult[] = [];
  const tests = spec.tests.filter(t => !options.only || options.only.has(t.name));
  const report = (test: TestCase, messages: string[], started: number): void => {
    const result: TestResult = { name: test.name, passed: messages.length === 0, messages, durationMs: Date.now() - started };
    results.push(result);
    options.onResult?.(result);
  };
  const session = await BuiltinCSession.load(client, target.program!, options.log);
  const mistake = await session.compileAndRun(options.log);
  if (mistake) {
    const why = L(`コンパイルのエラー: ${placeText(mistake.where)}: ${mistake.message}（TEXT の ${mistake.line} 行）`, `Compile error: ${placeText(mistake.where)}: ${mistake.message} (line ${mistake.line} of TEXT)`);
    for (const test of tests) report(test, [why], Date.now());
    return results;
  }
  const base = await client.saveState(), hz = client.info?.cpuHz ?? 8000000;
  for (const test of tests) {
    if (options.cancelled?.()) break;
    const started = Date.now(), messages: string[] = [];
    try {
      await client.loadState(base);
      for (const [where, data] of Object.entries(test.memory ?? {})) await client.write(valueOf(undefined, where), Uint8Array.from(bytesOf(data)));
      const limit = test.maxCycles ?? hz * 5;
      let spent = (await client.run(hz / 2)).cycles;
      if (test.type) {
        const typed = await client.typeAndRun(test.type, hz / 20);
        if (typed.skipped) messages.push(L(`キーで入力できない文字を省きました: ${typed.skipped}`, `Left out characters that cannot be typed on the keys: ${typed.skipped}`));
      }
      let now = await session.look();
      while (now.screen.state === "running" && spent < limit) { spent += (await client.run(hz / 4)).cycles; now = await session.look(); }
      const running = now.screen.state === "running" && !test.keys ? L(`（まだ実行中です。maxCycles ${limit}）`, ` (still running: maxCycles ${limit})`) : "";
      for (const key of test.keys ?? []) {
        const pause = /^wait:(\d+(?:\.\d+)?)$/i.exec(key);
        if (pause) await client.run(hz * Number(pause[1]));
        else {
          await client.key(key, true);
          await client.run(hz / 5);
          await client.key(key, false);
          await client.run(hz);
        }
      }
      now = await session.look();
      const expect = test.expect ?? {}, state = builtinState(now.screen);
      const said = now.screen.message !== undefined ? session.describe(now.screen, now.where) : undefined;
      const wanted = expect.state ?? (expect.error !== undefined ? "error" : undefined);
      if (wanted !== undefined ? state !== wanted : state === "error")
        messages.push(L(`状態: 期待 ${wanted ?? "ended か running"}、実際 ${state}${said ? `（${said}）` : ""}。画面:\n${now.text}`, `State: expected ${wanted ?? "ended or running"}, got ${state}${said ? ` (${said})` : ""}. Screen:\n${now.text}`));
      if (expect.error !== undefined && !(state === "error" && (now.screen.message ?? "").includes(expect.error)))
        messages.push(L(`エラー: 期待「${expect.error}」、実際「${state === "error" ? said : "なし"}」`, `Error: expected "${expect.error}", got "${state === "error" ? said : "none"}"`));
      await checkMemory(client, undefined, expect, messages);
      await checkScreen(client, expect, options.folder ?? path.dirname(target.file), running, messages);
    } catch (error) {
      messages.push(error instanceof Error ? error.message : String(error));
    }
    report(test, messages, started);
  }
  return results;
}
