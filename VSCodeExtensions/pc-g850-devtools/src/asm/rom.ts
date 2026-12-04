// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/asm/iocs.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The names of the ROM: its entries, the routines of page 0, the work area and the routines of pages 1-21, as
// inc/g850.inc (a copy of Assembler/include/g850.inc, made from the tables of docs/analysis; see
// docs/design/04_INCLUDE_FILES.md) has them. The PC-E500 extension keeps its IOCS table in the code and makes
// iocs.inc from it; here g850.inc is the table, and this module reads it for the completion list and the hover.
import * as fs from "node:fs";
import * as path from "node:path";
import { L } from "../l10n";

/** The four parts of g850.inc. */
export type RomPart = 1 | 2 | 3 | 4;

export interface RomEntry {
  readonly name: string;
  readonly value: number;
  readonly part: RomPart;
  /** The ROM page a part-4 routine is in (1-21); undefined for the others. */
  readonly page?: number;
  /** The comment on its line. */
  readonly comment: string;
  /** The lines of comment under it: 入 (what goes in) and 出 (what comes back). */
  readonly more: readonly string[];
  /** 0-based line in g850.inc. */
  readonly line: number;
}

export const PARTS: Readonly<Record<RomPart, { readonly ja: string; readonly en: string }>> = {
  1: { ja: "ROM の呼び出し口（頁 0 の BC00h〜BFFFh）", en: "ROM entry (BC00h-BFFFh of page 0)" },
  2: { ja: "頁 0 の内部のルーチン（ROM の版で番地が違うかもしれない）", en: "Routine inside page 0 (its address may differ between ROM versions)" },
  3: { ja: "ワークエリア（RAM）", en: "Work area (RAM)" },
  4: { ja: "頁 1〜21 の中のルーチン（その頁を選んでいるときだけ。FARCALLX で呼ぶ）", en: "Routine in pages 1-21 (only with its page selected; call it through FARCALLX)" }
};

/** The include file of the extension. */
export const ROM_INCLUDE = path.join(__dirname, "..", "..", "inc", "g850.inc");

/** The names of a g850.inc text, in its order. */
export function parseRomEntries(text: string): RomEntry[] {
  const entries: RomEntry[] = [];
  let part: RomPart = 1, page: number | undefined, last: { more: string[] } | undefined;
  text.replace(/\r\n?/g, "\n").split("\n").forEach((line, n) => {
    const heading = /^;\s*([1-4])\.\s/.exec(line);
    if (heading) { part = Number(heading[1]) as RomPart; page = undefined; last = undefined; return; }
    const pageHeading = /^;\s*頁\s*(\d+)\s*$/.exec(line);
    if (pageHeading && part === 4) { page = Number(pageHeading[1]); last = undefined; return; }
    const m = /^([A-Za-z_][A-Za-z0-9_]*)\s+EQU\s+\$([0-9A-Fa-f]+)\s*(?:;\s*(.*))?$/.exec(line);
    if (m) {
      const entry = { name: m[1], value: parseInt(m[2], 16), part, page: part === 4 ? page : undefined, comment: (m[3] ?? "").trim(), more: [] as string[], line: n };
      entries.push(entry);
      last = entry;
      return;
    }
    const continued = /^\s+;\s*(.*)$/.exec(line);
    if (continued && last) last.more.push(continued[1].trim());
    else last = undefined;
  });
  return entries;
}

let loaded: readonly RomEntry[] | undefined;
let byName: Map<string, RomEntry> | undefined;

/** The names of the extension's g850.inc (none when it cannot be read). */
export function romEntries(): readonly RomEntry[] {
  if (!loaded) {
    try { loaded = parseRomEntries(fs.readFileSync(ROM_INCLUDE, "utf8")); } catch { loaded = []; }
  }
  return loaded;
}

/** A name of g850.inc, in any case. */
export function romEntryNamed(name: string): RomEntry | undefined {
  byName ??= new Map(romEntries().map(e => [e.name.toUpperCase(), e]));
  return byName.get(name.toUpperCase());
}

/** The names of an address: the entry first, then the routines and the work area. */
export function romEntriesAt(value: number): RomEntry[] {
  return romEntries().filter(e => e.value === value).sort((a, b) => a.part - b.part);
}

/** The entries a CALL or JP is usually written with (part 1). */
export function callEntries(): RomEntry[] {
  return romEntries().filter(e => e.part === 1);
}

const hex4 = (n: number): string => n.toString(16).toUpperCase().padStart(4, "0") + "h";

/** What a name is, in lines: where it is, what it does, what goes in and comes back. */
export function entryLines(e: RomEntry): string[] {
  const where = e.part === 4 && e.page !== undefined ? L(`頁 ${e.page} の ${hex4(e.value)}`, `${hex4(e.value)} of page ${e.page}`) : hex4(e.value);
  return [`${where}: ${L(PARTS[e.part].ja, PARTS[e.part].en)}`, ...(e.comment ? [e.comment] : []), ...e.more];
}

const NUMBER = /^(?:\$|&H?|0x)([0-9A-F]+)$|^([0-9][0-9A-F]*)H$|^([0-9]+)$/i;
/** A number as the assembler writes it. */
export function literal(text: string): number | undefined {
  const m = NUMBER.exec(text.trim());
  if (!m) return undefined;
  return m[3] !== undefined ? parseInt(m[3], 10) : parseInt(m[1] ?? m[2], 16);
}

/** The address of "CALL $BE62", "JP NZ,0BE62h", "LD A,($7D00)": the number and its columns, when the line has one. */
export function addressOperand(line: string): { value: number; start: number; end: number } | undefined {
  const m = /^(\s*(?:[A-Za-z_.][\w.]*\s*:)?\s*(?:CALL|JP|LD|RST)\s+(?:(?:NZ|Z|NC|C|PO|PE|P|M|[A-Z]{1,2})\s*,\s*)?\(?\s*)([$&]H?[0-9A-F]+|[0-9][0-9A-F]*H?)\b/i.exec(line);
  if (!m) return undefined;
  const value = literal(m[2]);
  return value === undefined ? undefined : { value, start: m[1].length, end: m[1].length + m[2].length };
}
