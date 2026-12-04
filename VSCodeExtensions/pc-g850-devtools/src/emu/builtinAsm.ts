// Assembling a source with the PC-G850's own assembler in the emulator, as a user does on the machine: the
// machine-code area (the monitor's USER) is reserved for the bytes, the source goes into TEXT (src/emu/textArea.ts,
// shared with the built-in C), then 2ndF BASIC and A bring the assembler's menu and A assembles. What the screen
// shows tells each mistake (DOWN goes on to the next) and the end; CLS and BASIC go back to BASIC's RUN mode.
// What was tried on the PC-G850V ROM: docs/tools/33_BUILTIN_ASM.md.
import * as path from "node:path";
import { builtinLines } from "../asm/builtinSyntax";
import { BuiltinIssue, machineByte, MAX_LINE_LENGTH, SourceFile, SourceLine } from "../c/builtin";
import { EmulatorClient } from "./client";
import { reserveArea } from "./prepare";
import { hex4, MACHINE_CODE_BOTTOM, MACHINE_CODE_TOP, Program } from "./program";
import { loadText, placeOf, placeText, runUntil, tapKeys, TextPlace } from "./textArea";
import { L } from "../l10n";

/** How long an assembly may take, in seconds of the machine. */
const ASSEMBLE_SECONDS = 120;

/**
 * A source for the built-in assembler as lines of TEXT: a source whose every line starts with a line number keeps
 * them (the text right after the number is the line: a label, or blanks and an instruction); the others are
 * numbered when they go in. Blank lines are left out; characters the machine does not have are in `issues`.
 */
export function asmSourceFile(file: string, text: string): { source: SourceFile; issues: BuiltinIssue[] } {
  const { lines: found, numbered, issues: numbers } = builtinLines(text.replace(/^﻿/, ""));
  const issues: BuiltinIssue[] = numbers.map(i => ({ file, line: i.range.line + 1, column: i.range.start + 1, message: i.message, severity: i.severity === "error" ? "error" : "warning" }));
  const lines: SourceLine[] = [];
  for (const l of found) {
    const bytes: number[] = [];
    let bad = "";
    [...l.body].forEach((c, i) => {
      const b = machineByte(c);
      if (b !== undefined) { bytes.push(b); return; }
      if (bad.includes(c)) return;
      bad += c;
      issues.push({ file, line: l.index + 1, column: l.column + [...l.body].slice(0, i).join("").length + 1, severity: "error",
        message: L(`本体にない文字「${c}」（U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}）があります。`, `"${c}" (U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}) is not a character of the machine.`) });
    });
    if (bytes.length > MAX_LINE_LENGTH) issues.push({ file, line: l.index + 1, column: 1, severity: "error", message: L(`行が長すぎます（${bytes.length} 文字。本体の TEXT は 1 行 ${MAX_LINE_LENGTH} 文字まで）。`, `The line is too long (${bytes.length} characters; a line of TEXT holds ${MAX_LINE_LENGTH}).`) });
    lines.push({ index: l.index, number: l.number, bytes: Uint8Array.from(bytes) });
  }
  return { source: { file, lines, numbered, encoding: "utf8" }, issues };
}

// ---- What the screen shows ----

export type AsmScreenState = "select" | "menu" | "assembling" | "error" | "result" | "other";

export interface AsmScreen {
  readonly state: AsmScreenState;
  /** A mistake's message, its spaces made one ("FORMAT ERROR (3)", "UNDEFINED SYMBOL"). */
  readonly message?: string;
  /** The line number of TEXT a mistake is at, and the address it was at. */
  readonly line?: number;
  readonly address?: number;
  /** The result: where the object is, how many labels and errors, and whether it ended with "complete !". */
  readonly object?: { readonly start: number; readonly end: number };
  readonly labels?: number;
  readonly errors?: number;
  readonly complete?: boolean;
}

/**
 * What the screen of the built-in assembler shows (the text g850dbg reads off the LCD): the select screen of 2ndF
 * BASIC (Assembler Casl Pic on the PC-G850V), the menu "***** ASSEMBLER *****" ... "< Asm Display Print >", a mistake
 * ("*FORMAT ERROR (3)", then "0102 **** 30" and the line), or the result ("object:0100H-010AH" ... "error : 0
 * complete !").
 */
export function readAsmScreen(text: string): AsmScreen {
  const lines = text.split("\n").map(l => l.replace(/\s+$/, ""));
  const object = lines.map(l => /^object\s*:\s*([0-9A-F]{4})H-([0-9A-F]{4})H/i.exec(l.trim())).find(m => m);
  const errors = lines.map(l => /^error\s*:\s*(\d+)/i.exec(l.trim())).find(m => m);
  if (errors) {
    const labels = lines.map(l => /^label\s*:\s*(\d+)/i.exec(l.trim())).find(m => m);
    return {
      state: "result", errors: Number(errors[1]), complete: lines.some(l => /complete\s*!/i.test(l)),
      ...(object ? { object: { start: parseInt(object[1], 16), end: parseInt(object[2], 16) } } : {}),
      ...(labels ? { labels: Number(labels[1]) } : {})
    };
  }
  if (lines.some(l => /\*{5}\s*ASSEMBLER\s*\*{5}/.test(l))) {
    const at = lines.findIndex(l => /^\*[A-Z]/.test(l.trim()));
    if (at >= 0) {
      const message = lines[at].trim().slice(1).replace(/\s*\((\d+)\)$/, " ($1)").replace(/\s+/g, " ");
      const where = lines.slice(at + 1).map(l => /^([0-9A-F]{4})\s+\S+\s+(\d+)$/.exec(l.trim())).find(m => m);
      return { state: "error", message, ...(where ? { address: parseInt(where[1], 16), line: Number(where[2]) } : {}) };
    }
    if (lines.some(l => /<\s*Asm\b/.test(l))) return { state: "menu" };
    return { state: "assembling" };
  }
  if (lines.some(l => /\bAssembler\b/.test(l))) return { state: "select" };
  return { state: "other" };
}

// ---- Assembling on the machine ----

/** A mistake the machine's assembler showed, where it is in the source. */
export interface AsmMistake {
  readonly where: TextPlace;
  /** The line number of TEXT, and the address, the screen showed. */
  readonly line?: number;
  readonly address?: number;
  readonly message: string;
  /** It stopped the assembly (DOWN went on to nothing: USER AREA OVER). */
  readonly fatal: boolean;
  readonly screen: string;
}

export interface MachineAssembly {
  readonly mistakes: readonly AsmMistake[];
  /** The result screen, when it came (not after a mistake that stops the assembly). */
  readonly result?: AsmScreen;
  readonly screen: string;
}

/** A mistake as the Problems show it. */
export function mistakeIssue(m: AsmMistake): BuiltinIssue {
  const at = m.line !== undefined ? L(`（本体のアセンブラ、行番号 ${m.line}${m.address !== undefined ? `、${hex4(m.address)}H` : ""}）`, ` (the built-in assembler, line number ${m.line}${m.address !== undefined ? `, ${hex4(m.address)}H` : ""})`) : L("（本体のアセンブラ）", " (the built-in assembler)");
  return { file: m.where.file, line: m.where.line, column: 1, severity: "error", message: `${m.message}${at}` };
}

/**
 * Assembles a source with the machine's own assembler: it goes into TEXT at BASIC's prompt (in place of what is
 * there), the assembler is brought (2ndF BASIC, A) and run (A), and every mistake is read (DOWN for the next one).
 * The machine is left at BASIC's RUN mode prompt. The machine-code area must be reserved before (assembleProgram).
 */
export async function assembleOnMachine(client: EmulatorClient, source: SourceFile, log: (text: string) => void = () => undefined): Promise<MachineAssembly> {
  const { text } = await loadText(client, source, [], log);
  const shown = async (): Promise<string> => (await client.screen()).text ?? "";
  await client.tap("2ndF");
  await tapKeys(client, ["BASIC"]);
  // The PC-G850V asks which (Assembler Casl Pic); a machine with the assembler only may bring its menu at once.
  if (readAsmScreen(await shown()).state === "select") await tapKeys(client, ["A"]);
  const menu = await shown();
  if (readAsmScreen(menu).state !== "menu") throw new Error(L(`アセンブラのメニューが出ませんでした（2ndF BASIC、A）。画面:\n${menu}`, `The assembler's menu did not come (2ndF BASIC, A). Screen:\n${menu}`));
  if (/NOT RESERVED/i.test(menu)) log(L("機械語の領域（モニタの USER）がありません。アセンブラは USER AREA OVER で止まります。", "There is no machine-code area (the monitor's USER): the assembler stops with USER AREA OVER."));
  await client.tap("A");
  // A mistake or the result, once the screen has stopped changing (it is drawn a line at a time).
  const over = (unlike?: string): ((t: string) => AsmScreen | undefined) => {
    let before: string | undefined;
    return t => {
      const same = t === before;
      before = t;
      if (!same || t === unlike) return undefined;
      const s = readAsmScreen(t);
      return s.state === "error" || s.state === "result" ? s : undefined;
    };
  };
  const first = await runUntil(client, over(), ASSEMBLE_SECONDS);
  if (!first) throw new Error(L(`アセンブルが ${ASSEMBLE_SECONDS} 秒で終わりませんでした。`, `The assembly did not end in ${ASSEMBLE_SECONDS} seconds.`));
  const mistakes: AsmMistake[] = [];
  let result: AsmScreen | undefined, got: { value: AsmScreen; screen: string } = first;
  for (;;) {
    const { value: s, screen } = got;
    if (s.state === "result") { result = s; break; }
    const where = placeOf(text, s.line ?? 0, source.file);
    // DOWN goes on to the next mistake or the result; after a mistake that stops the assembly it does nothing.
    await client.tap("DOWN");
    const next: { value: AsmScreen; screen: string } | undefined = await runUntil(client, over(screen), 3);
    mistakes.push({ where, ...(s.line !== undefined ? { line: s.line } : {}), ...(s.address !== undefined ? { address: s.address } : {}), message: s.message ?? "", fatal: !next, screen });
    if (!next) break;
    got = next;
  }
  for (const m of mistakes) log(`${placeText(m.where)}: ${m.message}${m.line !== undefined ? L(`（行番号 ${m.line}）`, ` (line number ${m.line})`) : ""}`);
  if (result) {
    const o = result.object;
    log(L(`本体のアセンブラ: ${o ? `${hex4(o.start)}〜${hex4(o.end)}、` : ""}ラベル ${result.labels ?? "?"} 個、エラー ${result.errors} 件${result.complete ? "、complete !" : ""}`,
      `The built-in assembler: ${o ? `${hex4(o.start)}-${hex4(o.end)}, ` : ""}${result.labels ?? "?"} labels, ${result.errors} errors${result.complete ? ", complete !" : ""}`));
  }
  const screen = await shown();
  // After "complete !" CLS goes to the monitor, after mistakes to the menu; BASIC then goes to RUN mode.
  await tapKeys(client, ["CLS", "BASIC"]);
  if (!(await client.mode()).run) {
    await tapKeys(client, ["BASIC"]);
    if (!(await client.mode()).run) log(L("BASIC の RUN モードに戻れませんでした。", "Could not get back to BASIC's RUN mode."));
  }
  return { mistakes, ...(result ? { result } : {}), screen };
}

/**
 * Runs a program's source through the machine's own assembler, after reserving the machine-code area for its bytes
 * (as g850asm's syntax "builtin" makes them: `program`). An Error, after `report` has the mistakes with their places,
 * when the machine found any; the bytes the machine wrote are compared with g850asm's (a difference is logged).
 */
export async function assembleProgram(client: EmulatorClient, program: Program, text: string, log: (text: string) => void = () => undefined,
  report: (issues: readonly BuiltinIssue[]) => void = () => undefined): Promise<MachineAssembly> {
  const { source, issues } = asmSourceFile(program.file, text);
  const errors = issues.filter(i => i.severity === "error");
  if (errors.length > 0) { report(issues); throw new Error(issueText(errors)); }
  if (program.errors.length > 0) {
    // g850asm's bytes stop short where it found mistakes: room for more, so that the machine tells its own mistakes
    // and not USER AREA OVER.
    const size = Math.min((program.areaSize() ?? 0) + 0x100, MACHINE_CODE_TOP - MACHINE_CODE_BOTTOM);
    try { await client.reserve(size); } catch (error) { log(error instanceof Error ? error.message : String(error)); }
  } else if (program.areaSize() !== undefined) await reserveArea(client, program, log);
  else if (program.binary.length > 0) log(L(`${hex4(program.origin)}〜${hex4(program.end - 1)} は機械語の領域（0100h〜76FFh）ではありません。本体のアセンブラは USER の外には書きません。`, `${hex4(program.origin)}-${hex4(program.end - 1)} is not in the machine-code area (0100h-76FFh): the built-in assembler does not write outside USER.`));
  const done = await assembleOnMachine(client, source, log);
  const found = done.mistakes.map(mistakeIssue);
  report(found);
  if (found.length > 0) throw new Error(L(`本体のアセンブラがエラーを ${found.length} 件出しました。\n`, `The built-in assembler found ${found.length} error(s).\n`) + issueText(found));
  const differs = await firstDifference(client, program);
  if (program.errors.length > 0) return done;
  if (differs !== undefined) log(L(`本体のアセンブラが書いたバイトが g850asm（--syntax builtin）と ${hex4(differs)}H で違います。`, `The bytes the built-in assembler wrote differ from g850asm's (--syntax builtin) at ${hex4(differs)}H.`));
  else log(L(`本体のアセンブラが書いたバイトは g850asm（--syntax builtin）と同じです（${program.binary.length} バイト）。`, `The bytes the built-in assembler wrote are the same as g850asm's (--syntax builtin, ${program.binary.length} bytes).`));
  return done;
}

/** The first address where RAM is not what the program's bytes are, or undefined. */
export async function firstDifference(client: EmulatorClient, program: Program): Promise<number | undefined> {
  for (const s of program.segments) {
    const got = await client.read(s.origin, s.data.length);
    const at = s.data.findIndex((b, i) => got[i] !== b);
    if (at >= 0) return s.origin + at;
  }
  return undefined;
}

const issueText = (issues: readonly BuiltinIssue[]): string => issues.map(i => `${path.basename(i.file)}(${i.line}): ${i.message}`).join("\n");
