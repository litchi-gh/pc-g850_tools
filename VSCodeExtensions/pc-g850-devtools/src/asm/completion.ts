// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/asm/completion.ts (2026-12-01) and made over for the PC-G850 (Z80).
// What can be typed at a place in an assembly source: an instruction or directive, or the registers, conditions and
// symbols an operand takes.
import { DIRECTIVES } from "./assembler";
import { InstructionEncoder } from "./encoder";
import { evaluate } from "./expression";
import { INSTRUCTIONS } from "./instructions";

export interface CompletionContext {
  /** "op": an instruction or directive; "equ": EQU after a name; "operand": registers and symbols. */
  readonly kind: "op" | "equ" | "operand";
  /** Column where the word being typed starts. */
  readonly start: number;
  readonly prefix: string;
  /** The operand's instruction or directive, in capitals. */
  readonly op?: string;
  /** The registers (and conditions) that fit there. */
  readonly registers: readonly string[];
}

const R8 = ["A", "B", "C", "D", "E", "H", "L"];
const GROUPS: Readonly<Record<string, readonly string[]>> = {
  r: R8, "r'": R8, x: ["IXH", "IXL", "IYH", "IYL"], ii: ["IX", "IY"], rp: ["BC", "DE", "HL", "SP"], qq: ["BC", "DE", "HL", "AF"],
  cc: ["NZ", "Z", "NC", "C", "PO", "PE", "P", "M"], jc: ["NZ", "Z", "NC", "C"]
};
const NAMES = new Set([...R8, "F", "I", "R", "AF", "AF'", "BC", "DE", "HL", "SP", "IX", "IY", "IXH", "IXL", "IYH", "IYL"]);

/** The registers a form's operand stands for (outside parentheses). */
function registersIn(operand: string): readonly string[] {
  return GROUPS[operand] ?? (NAMES.has(operand) ? [operand] : []);
}

/** The registers that go inside the parentheses of a form's operand: (HL) (ii+d) (BC) (C) (SP). */
function insideOf(operand: string): readonly string[] {
  const m = /^\((.+?)(?:\+d)?\)$/.exec(operand);
  if (!m || m[1] === "n" || m[1] === "nn") return [];
  return GROUPS[m[1]] ?? (NAMES.has(m[1]) ? [m[1]] : []);
}

/** Whether what is written before the comma can be the form's first operand. */
function fits(written: string, operand: string): boolean {
  const s = written.trim().toUpperCase().replace(/\s+/g, "");
  if (s.startsWith("(")) {
    if (!operand.startsWith("(")) return false;
    const inside = s.replace(/^\(|\)$/g, "").replace(/[+-].*$/, "");
    const registers = insideOf(operand);
    return registers.length === 0 ? !NAMES.has(inside) : registers.includes(inside);
  }
  const named = registersIn(operand);
  if (named.includes(s)) return true;
  // A number or a name: a value, a bit number, an interrupt mode.
  return !NAMES.has(s) && named.length === 0 && !operand.startsWith("(");
}

/** The registers an operand may start with, from the instruction's forms; inside: those within its parentheses. */
function registersOf(op: string, index: number, first: string, inside: boolean): string[] {
  const out = new Set<string>();
  for (const form of INSTRUCTIONS[op].forms) {
    const operands = form.split(",");
    if (operands[index] === undefined || (index > 0 && !fits(first, operands[0]))) continue;
    (inside ? insideOf(operands[index]) : registersIn(operands[index])).forEach(r => out.add(r));
  }
  // The forms say more than there is: ADD IX,IY, LD H,IXH and LD IXH,IYL are not instructions.
  return index === 1 && !inside ? [...out].filter(r => encodes(op, [first, r])) : [...out];
}

/** Whether the encoder takes an instruction, with any name in it as a number. */
function encodes(op: string, operands: readonly string[]): boolean {
  try {
    return new InstructionEncoder(e => evaluate(e, () => 0n, 0), 0, true).encode(op, operands).length > 0;
  } catch {
    return false;
  }
}

/** Whether the code before the cursor is inside a string or a comment (the quote of AF' opens none). */
function inTextOrComment(before: string): boolean {
  let quote = "";
  for (let i = 0; i < before.length; i++) {
    if (quote) {
      if (before[i] === "\\") i++;
      else if (before[i] === quote) quote = "";
    } else if (before[i] === "\"" || (before[i] === "'" && !/(?:^|[^A-Za-z0-9_.'"])AF$/i.test(before.slice(0, i)))) quote = before[i];
    else if (before[i] === ";") return true;
  }
  return quote !== "";
}

/** What may be typed at the end of `before`, the line up to the cursor. */
export function completionContext(before: string): CompletionContext | undefined {
  if (inTextOrComment(before)) return undefined;
  const prefix = /[A-Za-z_.][A-Za-z_0-9.]*$/.exec(before)?.[0] ?? "";
  const start = before.length - prefix.length;
  const ahead = before.slice(0, start);
  // A number being typed: $7D, &H7D, 0C0.
  if (/[$&0-9]$/.test(ahead)) return undefined;
  // A label: "name:", and sdasz80's "name::" and "1$:".
  const statement = ahead.replace(/^\s*(?:[A-Za-z_.$][A-Za-z_0-9.$]*|\d+\$)\s*::?/, "");
  if (statement.trim() === "") return { kind: "op", start, prefix, registers: [] };
  const m = /^\s*(\.?[A-Za-z_][A-Za-z_0-9.]*)\s+(.*)$/s.exec(statement);
  if (!m) {
    // "name =": the value of a constant.
    return /^\s*[A-Za-z_.][A-Za-z_0-9.]*\s*=/.test(statement) ? { kind: "operand", start, prefix, op: "EQU", registers: [] } : undefined;
  }
  const first = m[1].toUpperCase();
  const op = first.startsWith(".") ? first.slice(1) : first;
  if (!(first in INSTRUCTIONS) && !DIRECTIVES.has(op)) {
    if (m[2] === "") return { kind: "equ", start, prefix, registers: [] };
    return /^(?:\.?EQU\s|=)/i.test(m[2]) ? { kind: "operand", start, prefix, op: "EQU", registers: [] } : undefined;
  }
  if (DIRECTIVES.has(op)) return op === "END" || op === "INCLUDE" || op === "INCBIN" ? undefined : { kind: "operand", start, prefix, op, registers: [] };
  const info = INSTRUCTIONS[first];
  if (info.forms.length === 1 && info.forms[0] === "") return undefined;
  // Which operand, and whether inside parentheses.
  let index = 0, depth = 0;
  for (const c of m[2]) {
    if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (c === "," && depth === 0) index++;
  }
  const operand = m[2].slice(m[2].lastIndexOf(",") + 1);
  // Right after a value or a closing bracket there is nothing to add but an operator.
  if (prefix === "" && /[A-Za-z0-9_.)']\s*$/.test(operand)) return undefined;
  const firstOperand = m[2].slice(0, m[2].indexOf(",") + 1).replace(/,$/, "");
  let registers: string[] = [];
  if (depth > 0) {
    const bracket = operand.slice(operand.lastIndexOf("(") + 1).trim();
    if (bracket === "") registers = registersOf(first, index, firstOperand, true);
  } else if (operand.trim() === "") registers = registersOf(first, index, firstOperand, false);
  return { kind: "operand", start, prefix, op: first, registers };
}
