// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/cli/output.ts (2026-12-01) and made over for the PC-G850 (Z80).
// What g850asm writes besides the bytes, the same to the byte (Assembler/src/G850Assembler.Core/Assembler.cs):
// Intel HEX of the bytes the source puts out (the gaps between ORG left out), the listing and the symbols.
// Lines end as the system's do (CR LF on Windows), as .NET's AppendLine ends them.
import * as path from "node:path";
import { AsmResult } from "../asm/assembler";

const hex = (n: number, width: number): string => n.toString(16).toUpperCase().padStart(width, "0");
const NEWLINE = process.platform === "win32" ? "\r\n" : "\n";

/** The blocks of bytes the source puts out, in address order; the gaps between ORG are not in them. */
export function blocks(result: AsmResult): Array<{ address: number; data: number[] }> {
  const out: Array<{ address: number; data: number[] }> = [];
  for (const line of [...result.listing].filter(l => l.data.length > 0).sort((a, b) => a.address - b.address)) {
    const last = out[out.length - 1];
    if (last && last.address + last.data.length === line.address) last.data.push(...line.data);
    else out.push({ address: line.address, data: [...line.data] });
  }
  return out;
}

/**
 * Intel HEX as g850asm writes it. With `startRecord`, the address of END goes before the end record as a
 * start linear address record (type 05), as g850asm --start-record writes it: the emulator runs the program
 * there, but the monitor's R stops at it (I/O DEVICE ERROR), so it is only written when asked for.
 */
export function intelHex(result: AsmResult, startRecord = false): string {
  const record = (address: number, type: number, data: readonly number[]): string => {
    const bytes = [data.length, (address >> 8) & 255, address & 255, type, ...data];
    return ":" + bytes.map(b => hex(b, 2)).join("") + hex(-bytes.reduce((n, b) => n + b, 0) & 255, 2);
  };
  const out: string[] = [];
  for (const { address, data } of blocks(result))
    for (let offset = 0; offset < data.length; offset += 16) out.push(record(address + offset, 0, data.slice(offset, offset + 16)));
  if (startRecord && result.run !== undefined) out.push(record(0, 5, [0, 0, (result.run >> 8) & 255, result.run & 255]));
  out.push(record(0, 1, []));
  return out.join(NEWLINE) + NEWLINE;
}

/** Address, bytes and source of every line. `text` gives a source file. */
export function listingText(result: AsmResult, text: (file: string) => string): string {
  const files = new Map<string, string[]>();
  const lineOf = (file: string, line: number): string | undefined => {
    if (!files.has(file)) files.set(file, text(file).replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n"));
    const lines = files.get(file)!;
    // Nothing comes after the last newline.
    return line === lines.length - 1 && lines[line] === "" ? undefined : lines[line] ?? "";
  };
  const out = ["Address  Machine code              Source"];
  for (const l of result.listing) {
    const text = lineOf(l.file, l.line);
    if (text === undefined) continue;
    const source = `${path.basename(l.file)}(${l.line + 1}): ${text}`;
    if (l.data.length === 0) out.push(`${hex(l.address, 4)}                               ${source}`);
    for (let i = 0; i < l.data.length; i += 8) out.push(`${hex((l.address + i) & 0xffff, 4)}     ${[...l.data.subarray(i, i + 8)].map(b => hex(b, 2)).join(" ").padEnd(23)}   ${i === 0 ? source : ""}`);
  }
  return out.join(NEWLINE) + NEWLINE;
}

/** "name EQU $value", a line each: can be INCLUDEd. */
export function symbolText(result: AsmResult): string {
  const named = [...result.symbols].map(([key, value]) => [result.names.get(key) ?? key, value] as const);
  named.sort(([a], [b]) => { const x = a.toUpperCase(), y = b.toUpperCase(); return x < y ? -1 : x > y ? 1 : 0; });
  return named.map(([name, v]) => v >= 0n && v <= 0xffffn ? `${name} EQU $${hex(Number(v), 4)}` : `${name} EQU ${v}`).join(NEWLINE) + NEWLINE;
}
