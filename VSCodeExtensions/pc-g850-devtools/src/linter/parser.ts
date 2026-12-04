// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/linter/parser.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The syntax check of PC-G850 BASIC (docs/manual/04_BASIC_BASICS.md, 05_BASIC_PROGRAMMING.md, 13_BASIC_COMMANDS.md;
// docs/analysis/18_BASIC_INTERNALS.md, 19_BASIC_INTERPRETER.md).
import { Dialect, LintIssue, LintOptions, ParsedLine } from "../core";
import { checkedAbbreviation, DIRECT_ONLY, keywordAt } from "../dialects/pcG850";
import { L } from "../l10n";
import { maskStringsAndComments, splitStatements } from "./text";

/** A label at the start of a line: *NAME or "NAME" (docs/manual/05_BASIC_PROGRAMMING.md §5.2.3). */
const labelPattern = /^(?:\*[A-Z][A-Z0-9]*\b|"[^"]*"\s*(?=:|$|[A-Z]))/i;
/** The most a line may take in the machine: its body and 0Dh (docs/analysis/18_BASIC_INTERNALS.md §18.2.1). */
const LONGEST = 255;
/** Statements that must stand right after the line number (docs/manual/13_BASIC_COMMANDS.md, SWITCH). */
const LINE_START = new Set(["SWITCH", "CASE", "DEFAULT", "ENDSWITCH"]);

/** Whether a statement sets a variable or an element, A=, A$(B(1)+1)=, the subscripts read to their closing parenthesis. */
function isAssignment(masked: string): boolean {
  const name = /^(?:LET\s*)?[A-Z][A-Z0-9]*\$?\s*/i.exec(masked);
  if (!name) return false;
  let i = name[0].length;
  if (masked[i] === "(") {
    let depth = 0;
    do {
      if (masked[i] === "(") depth += 1;
      if (masked[i] === ")") depth -= 1;
      i += 1;
    } while (i < masked.length && depth > 0);
  }
  return /^\s*=/.test(masked.slice(i));
}

/** The parts of a text split at the commas outside parentheses (strings are blanked already). */
function topLevelParts(masked: string): string[] {
  const parts: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < masked.length; i++) {
    if (masked[i] === "(") depth++;
    else if (masked[i] === ")") depth = Math.max(0, depth - 1);
    else if (masked[i] === "," && depth === 0) { parts.push(masked.slice(from, i)); from = i + 1; }
  }
  parts.push(masked.slice(from));
  return parts.map(p => p.trim());
}

/**
 * What the machine refuses (ERROR 10) in the arguments after the points of LINE, PSET and PRESET,
 * tried on the PC-G850V ROM (2026-12-02): LINE takes [,S|R|X] [,pattern] [,B|BF] in this order, so
 * "LINE (0,0)-(9,9),PSET,BF" and "…,S,B,&HF0F0" stop; PSET takes only X ("PSET (1,2),S" stops);
 * PRESET takes nothing more. undefined when they are right.
 */
function graphicsArguments(word: string, masked: string): string | undefined {
  const args = topLevelParts(masked).slice(1).map(a => a.toUpperCase().replace(/\s+/g, ""));
  if (word === "PRESET") return args.length > 0 ? L("PRESET は座標のほかに何も取りません（本体では ERROR 10）。", "PRESET takes nothing after the point (ERROR 10 on the machine).") : undefined;
  if (word === "PSET") return args.length > 1 || (args.length === 1 && args[0] !== "X") ? L("PSET の座標の後ろに書けるのは X だけです（本体では ERROR 10）。", "PSET takes only X after the point (ERROR 10 on the machine).") : undefined;
  // LINE: the mode, the pattern and the box, each at most once and in this order.
  let stage = 0;
  for (const a of args) {
    const kind = a === "" ? -1 : ["S", "R", "X"].includes(a) ? 0 : ["B", "BF"].includes(a) ? 2 : /^(?:PSET|PRESET)$/.test(a) ? 9 : 1;
    if (kind === 9) return L(`LINE の点の付け方は S、R、X です（${a} は書けません。本体では ERROR 10）。`, `The mode of LINE is S, R or X (not ${a}; ERROR 10 on the machine).`);
    if (kind < 0) { stage++; continue; }
    if (kind < stage) return L("LINE の引数は、点の付け方（S、R、X）、模様、B か BF の順です（本体では ERROR 10）。", "The arguments of LINE are the mode (S, R, X), the pattern, then B or BF (ERROR 10 on the machine).");
    stage = kind + 1;
  }
  return undefined;
}

/** The statement a text starts with, as the machine reads it: keywords are found anywhere (PRINTA), and a word may be cut with a period (P.). */
function statementWord(masked: string, dialect: Dialect): { word: string; length: number; known: boolean } | undefined {
  const match = /^([A-Z][A-Z0-9]*\$?)/i.exec(masked);
  if (!match) return undefined;
  const cut = /^([A-Z]+)\./i.exec(masked);
  if (cut) {
    const word = checkedAbbreviation(cut[1]);
    if (word) return { word, length: cut[0].length, known: dialect.statements.has(word) };
  }
  const keyword = keywordAt(masked, 0);
  if (keyword) return { word: keyword, length: keyword.length, known: dialect.statements.has(keyword) };
  return { word: match[1].toUpperCase(), length: match[0].length, known: false };
}

/** The bytes a line body takes in the machine (BASIC programs are kept as intermediate code: a keyword is 2 bytes, the spaces next to it go). */
export function encodedLength(body: string, dialect: Dialect): number {
  let n = 0, i = 0, spaces = 0, lineNumbers = false;
  const text = body.replace(/^ +/, "");
  while (i < text.length) {
    const c = text[i];
    if (c === "\"") {
      const end = text.indexOf("\"", i + 1);
      const stop = end < 0 ? text.length : end + 1;
      n += stop - i; i = stop; spaces = 0; lineNumbers = false;
      continue;
    }
    if (dialect.isCommentStart(text, i) && c === "'") return n + 1 + (text.length - i);
    if (lineNumbers) {
      const digits = /^\d+/.exec(text.slice(i));
      if (digits && Number(digits[0]) <= 0xffff) { n += 3; i += digits[0].length; spaces = 0; continue; }
      if (c === ",") { n += 1; i += 1; spaces = 0; continue; }
      lineNumbers = false;
    }
    const keyword = keywordAt(text, i);
    if (keyword) {
      n += 2 - spaces; spaces = 0; i += keyword.length;
      while (text[i] === " ") i += 1;
      if (keyword === "ELSE") n += 1;
      if (keyword === "REM") return n + (text.length - i);
      if (keyword === "DATA") {
        let j = i, quoted = false;
        while (j < text.length && (quoted || text[j] !== ":")) { if (text[j] === "\"") quoted = !quoted; j += 1; }
        n += j - i; i = j;
        continue;
      }
      lineNumbers = ["GOTO", "GOSUB", "THEN", "ELSE", "RESTORE"].includes(keyword);
      continue;
    }
    spaces = c === " " ? spaces + 1 : 0;
    n += 1; i += 1;
  }
  return n;
}

function issue(code: string, message: string, severity: LintIssue["severity"], line: number, start: number, end: number): LintIssue {
  return { code, message, severity, range: { line, start, end: Math.max(start + 1, end) } };
}

function parseLines(source: string, dialect: Dialect, options: LintOptions, issues: LintIssue[]): ParsedLine[] {
  const parsed: ParsedLine[] = [];
  const seen = new Map<number, number>();
  let previous: number | undefined;

  // Lines as the editor takes them; 1Ah ends a file of the machine's.
  source.replace(/\u001a\s*$/, "").split(/\r\n?|\n/).forEach((text, sourceLine) => {
    if (!text.trim()) return;
    const match = /^(\s*)(\d+)\s*(.*)$/.exec(text);
    if (!match) {
      if (options.requireLineNumbers) {
        issues.push(issue("G850001", L("行番号がありません。", "Missing line number."), "error", sourceLine, 0, text.length));
      }
      parsed.push({ sourceLine, source: text, bodyOffset: 0, body: text });
      return;
    }

    const lineNumber = Number(match[2]);
    const numberStart = match[1].length;
    if (lineNumber < dialect.minLineNumber || lineNumber > dialect.maxLineNumber) {
      issues.push(issue("G850002", L(`行番号は ${dialect.minLineNumber}～${dialect.maxLineNumber} の範囲で指定します。`, `A line number must be ${dialect.minLineNumber} to ${dialect.maxLineNumber}.`), "error", sourceLine, numberStart, numberStart + match[2].length));
    }
    if (seen.has(lineNumber)) {
      issues.push(issue("G850003", L(`行番号 ${lineNumber} が重複しています（後の行だけが残ります）。`, `Duplicate line number ${lineNumber}.`), "warning", sourceLine, numberStart, numberStart + match[2].length));
    } else {
      seen.set(lineNumber, sourceLine);
    }
    if (previous !== undefined && lineNumber < previous) {
      issues.push(issue("G850004", L("行番号が昇順になっていません。", "Line numbers are not in ascending order."), "warning", sourceLine, numberStart, numberStart + match[2].length));
    }
    previous = lineNumber;
    const bodyOffset = text.length - match[3].length;
    if (!match[3].trim()) issues.push(issue("G850006", L("行番号だけの行です（本体で打つと、その行を消します）。", "A line with only a number (typed on the machine, it deletes that line)."), "warning", sourceLine, numberStart, numberStart + match[2].length));
    const size = encodedLength(match[3], dialect) + 1;
    if (size > LONGEST) issues.push(issue("G850007", L(`行が長すぎます（中間コードで ${size} バイト。${LONGEST} バイトまで）。`, `The line is too long (${size} bytes of intermediate code; ${LONGEST} at most).`), "error", sourceLine, bodyOffset, text.length));
    parsed.push({ sourceLine, source: text, lineNumber, bodyOffset, body: match[3] });
  });
  return parsed;
}

/** Whether a string is not closed (quotes in a comment do not count). */
function hasOpenQuote(body: string, dialect: Dialect): boolean {
  let inString = false;
  for (let i = 0; i < body.length; i += 1) {
    if (body[i] === '"') inString = !inString;
    else if (!inString && dialect.isCommentStart(body, i)) return false;
  }
  return inString;
}

/**
 * Keywords inside the name a statement sets: SCORE is S, C, OR and E to the machine, which finds keywords anywhere
 * (docs/manual/04_BASIC_BASICS.md §4.2, docs/analysis/18_BASIC_INTERNALS.md §18.1.4).
 */
function hiddenKeywords(masked: string): Array<{ name: string; keyword: string; at: number }> {
  const m = /^(LET\s*)?([A-Z][A-Z0-9]*)/i.exec(masked);
  if (!m) return [];
  const name = m[2], found: Array<{ name: string; keyword: string; at: number }> = [];
  for (let i = 0; i < name.length;) {
    const keyword = keywordAt(name, i);
    if (keyword && i > 0) found.push({ name, keyword, at: (m[1]?.length ?? 0) + i });
    i += keyword ? keyword.length : 1;
  }
  return found;
}

export function lint(source: string, dialect: Dialect, options: LintOptions): LintIssue[] {
  const issues: LintIssue[] = [];
  const lines = parseLines(source, dialect, options, issues);
  const lineNumbers = new Set(lines.flatMap(line => line.lineNumber === undefined ? [] : [line.lineNumber]));
  const labels = new Set<string>();
  /** `doubtful`: what may be read another way. */
  const stack: Array<{ opener: string; closer: string; line: ParsedLine; start: number; doubtful: boolean }> = [];

  for (const line of lines) {
    const label = /^\s*(\*[A-Z][A-Z0-9]*\b|"[^"]*")/i.exec(line.body);
    if (label) {
      const normalized = label[1].toUpperCase();
      if (labels.has(normalized)) {
        issues.push(issue("G850005", L(`ラベル ${label[1]} が重複しています。`, `Duplicate label ${label[1]}.`), "error", line.sourceLine, line.bodyOffset + (label.index ?? 0), line.bodyOffset + (label.index ?? 0) + label[0].length));
      }
      labels.add(normalized);
    }
  }

  for (const line of lines) {
    const masked = maskStringsAndComments(line.body, dialect);
    const isData = /(?:^|:)\s*(?:\*[A-Z][A-Z0-9]*\s*:?\s*)?DATA/i.test(masked);
    checkCharacters(line, issues, dialect);
    // The machine closes it at the end of the line.
    if (hasOpenQuote(line.body, dialect) && !isData) {
      issues.push(issue("G850010", L("文字列リテラルの引用符が閉じていません。", "Unterminated string literal."), "warning", line.sourceLine, line.bodyOffset + line.body.lastIndexOf('"'), line.source.length));
    }
    if (!isData) {
      let depth = 0;
      for (let i = 0; i < masked.length; i += 1) {
        if (masked[i] === "(") depth += 1;
        if (masked[i] === ")") depth -= 1;
        if (depth < 0) {
          issues.push(issue("G850011", L("対応する開き括弧がありません。", "No matching opening parenthesis."), "error", line.sourceLine, line.bodyOffset + i, line.bodyOffset + i + 1));
          depth = 0;
        }
      }
      if (depth > 0) {
        issues.push(issue("G850012", L("閉じ括弧が不足しています。", "Missing closing parenthesis."), "error", line.sourceLine, line.bodyOffset, line.source.length));
      }
    }

    splitStatements(line.body, dialect).forEach((segment, index) => {
      const text = segment.text, leading = text.length - text.trimStart().length;
      check(line, text.trim(), masked.slice(segment.offset + leading, segment.offset + text.length), line.bodyOffset + segment.offset + leading, false, index === 0);
    });
  }

  // One statement: its text, the same with strings blanked, and where it starts.
  function check(line: ParsedLine, text: string, blank: string, at: number, inIf: boolean, first: boolean): void {
    let statement = text, masked = blank, start = at;
    if (!statement || dialect.isCommentStart(statement, 0)) return;
    const label = labelPattern.exec(statement);
    if (label) {
      const rest = statement.slice(label[0].length);
      const skip = label[0].length + rest.length - rest.trimStart().length;
      statement = statement.slice(skip); masked = masked.slice(skip); start += skip;
      if (!statement || dialect.isCommentStart(statement, 0)) return;
    }
    // FORI=1TO3 is FOR, as the machine reads it.
    const isFor = /^FOR\s*[A-Z][A-Z0-9]*\s*=.*TO/i.test(masked);
    const assignment = !isFor && !/^(?:IF.*(?:THEN|GOTO|GOSUB)|WHILE|UNTIL|CASE)/i.test(masked) && isAssignment(masked);
    if (assignment && (keywordAt(masked, 0) === undefined || /^LET/i.test(masked))) {
      for (const h of hiddenKeywords(masked)) {
        issues.push(issue("G850013", L(`${h.name} の中の ${h.keyword} はキーワードとして読まれます（名前にキーワードは使えません）。`, `${h.keyword} in ${h.name} is read as a keyword (names cannot contain keywords).`), "warning", line.sourceLine, start + h.at, start + h.at + h.keyword.length));
      }
      if (inIf && !/^LET/i.test(masked)) issues.push(issue("G850023", L("THEN や ELSE のすぐ後で代入するときは LET を付けます。", "An assignment right after THEN or ELSE needs LET."), "error", line.sourceLine, start, start + statement.length));
      return;
    }

    const found = isFor ? { word: "FOR", length: 3, known: true } : statementWord(masked, dialect);
    if (!found) {
      issues.push(issue("G850020", L("文の先頭を解釈できません。", "Cannot read the start of the statement."), "error", line.sourceLine, start, start + statement.length));
      return;
    }
    const { word } = found;
    if (!found.known) {
      const message = dialect.functions.has(word)
        ? L(`${word} は関数であり、文の先頭では使用できません。`, `${word} is a function and cannot start a statement.`)
        : assignment
          ? L(`${word} はキーワードなので、変数の名前には使えません。`, `${word} is a keyword and cannot be the name of a variable.`)
          : L(`PC-G850 BASIC にない命令 '${word}' です。`, `'${word}' is not a PC-G850 BASIC statement.`);
      issues.push(issue("G850021", message, "error", line.sourceLine, start, start + found.length));
      return;
    }
    if (word === "REM" || word === "DATA") return;
    if (line.lineNumber !== undefined && DIRECT_ONLY.has(word)) {
      issues.push(issue("G850024", L(`${word} は直接入力だけで使う命令です（プログラムの中では ERROR 12）。`, `${word} is typed directly only (ERROR 12 in a program).`), "error", line.sourceLine, start, start + found.length));
    }
    if (LINE_START.has(word) && !(first && !label && !inIf)) {
      issues.push(issue("G850025", L(`${word} は行番号のすぐ後に書きます（ほかの所では ERROR 10）。`, `${word} goes right after the line number (ERROR 10 elsewhere).`), "error", line.sourceLine, start, start + found.length));
    }

    // What a line runs after THEN, ELSE or the condition is its statements too.
    if (word === "IF") {
      const inner = /THEN|ELSE/gi, parts: number[] = [];
      for (const m of masked.matchAll(inner)) parts.push(m.index! + m[0].length);
      parts.forEach((from, i) => {
        const next = parts[i + 1];
        const to = next === undefined ? masked.length : next - 4;
        const blanks = masked.slice(from, to).length - masked.slice(from, to).trimStart().length;
        const body = statement.slice(from + blanks, to).trimEnd();
        if (!/^(?:\d|\*|"|$)/.test(body)) check(line, body, masked.slice(from + blanks, to), start + from + blanks, true, false);
      });
      // IF ... THEN at the end of a line opens a block to ENDIF.
      if (/THEN\s*$/i.test(masked) && first && !inIf) stack.push({ opener: "IF", closer: "ENDIF", line, start, doubtful: false });
    }

    const expectedCloser = dialect.structuralPairs.get(word);
    if (expectedCloser) {
      stack.push({ opener: word, closer: expectedCloser, line, start, doubtful: false });
    } else if (inIf) {
      // One that a condition leaves out ends nothing.
    } else if ([...dialect.structuralPairs.values(), "ENDIF"].includes(word)) {
      const open = stack.at(-1);
      if (!open || open.closer !== word) {
        // A FOR may be left by a jump and have more than one NEXT.
        issues.push(issue("G850030", L(`${word} に対応する開始文がありません。`, `${word} has no matching opening statement.`), word === "NEXT" ? "warning" : "error", line.sourceLine, start, start + word.length));
      } else {
        stack.pop();
      }
    }

    if (word === "FOR" && !/TO/i.test(masked.slice(3))) {
      issues.push(issue("G850022", L("FOR 文に TO がありません。", "FOR has no TO."), "error", line.sourceLine, start, start + statement.length));
    }
    if (word === "ON") {
      if (/^ON\s*ERROR/i.test(masked)) {
        issues.push(issue("G850026", L("PC-G850 には ON ERROR がありません（ON ER GOTO と読まれ、何もしません）。", "The PC-G850 has no ON ERROR (it is read as ON ER GOTO, and does nothing)."), "warning", line.sourceLine, start, start + statement.length));
      } else if (!/GOTO|GOSUB/i.test(masked)) {
        issues.push(issue("G850022", L("ON 文に GOTO か GOSUB がありません。", "ON has no GOTO or GOSUB."), "error", line.sourceLine, start, start + statement.length));
      }
    }

    if (word === "LINE" || word === "PSET" || word === "PRESET") {
      const wrong = graphicsArguments(word, masked.slice(found.length));
      if (wrong) issues.push(issue("G850022", wrong, "error", line.sourceLine, start, start + statement.length));
    }

    if (options.checkMissingTargets && (dialect.targetStatements.has(word) || word === "ON" || word === "IF")) {
      for (const target of extractTargets(masked, statement, word, found.length)) {
        if (target.kind === "line" && !lineNumbers.has(Number(target.value))) {
          issues.push(issue("G850040", L(`参照先の行番号 ${target.value} がありません。`, `Line ${target.value} does not exist.`), "warning", line.sourceLine, start + target.index, start + target.index + target.value.length));
        }
        if (target.kind === "label" && !labels.has(target.value.toUpperCase())) {
          issues.push(issue("G850041", L(`参照先のラベル ${target.value} がありません。`, `Label ${target.value} does not exist.`), "warning", line.sourceLine, start + target.index, start + target.index + target.value.length));
        }
      }
    }
  }

  for (const open of stack) {
    issues.push(issue("G850031", L(`${open.opener} に対応する ${open.closer} がありません。`, `${open.opener} has no matching ${open.closer}.`), open.opener === "FOR" || open.doubtful ? "warning" : "error", open.line.sourceLine, open.start, open.start + open.opener.length));
  }
  return issues;
}

interface Target { kind: "line" | "label"; value: string; index: number }

/** Line numbers and labels (*NAME, "NAME") a statement goes to; `text` has the strings that `masked` blanks. */
function extractTargets(masked: string, text: string, firstWord: string, length: number): Target[] {
  const result: Target[] = [];
  const add = (index: number, value: string): void => {
    result.push({ kind: /^\d/.test(value) ? "line" : "label", value: /^\d/.test(value) ? value : text.slice(index, index + value.length), index });
  };
  // "NAME" is blanked in `masked`: its quotes are spaces there, so the text is looked at for them.
  const target = /(\d+|\*[A-Z][A-Z0-9]*|"[^"]*")/;
  if (firstWord === "IF") {
    for (const m of text.matchAll(new RegExp(`(?:THEN|ELSE|GOTO|GOSUB)\\s*${target.source}`, "gi"))) {
      if (masked.slice(m.index!, m.index! + 4).trim() === "") continue;
      add(m.index! + m[0].length - m[1].length, m[1]);
    }
    return result;
  }
  let offset = length;
  if (firstWord === "ON") {
    const branch = /GOTO|GOSUB/i.exec(masked);
    if (!branch) return [];
    offset = branch.index + branch[0].length;
  }
  for (const m of text.slice(offset).matchAll(new RegExp(`(?:^|,)\\s*${target.source}(?![A-Z0-9])`, "gi"))) add(offset + m.index! + m[0].lastIndexOf(m[1]), m[1]);
  return result;
}

/** Characters the machine does not have: they would be left out, and code would mean something else. */
function checkCharacters(line: ParsedLine, issues: LintIssue[], dialect: Dialect): void {
  // In a comment too (2026-12-02): g850 run and F5 cannot put such a line into the machine either
  // (src/emu/basic.ts), while g850 bin leaves the character out; so a warning, as in a string.
  let inString = false, inComment = false;
  for (let i = 0; i < line.body.length; i += 1) {
    const c = line.body[i];
    if (!inComment && c === '"') { inString = !inString; continue; }
    if (!inString && !inComment && dialect.isCommentStart(line.body, i)) inComment = true;
    if (/[\t -~｡-ﾟ¥]/.test(c)) continue;
    const message = c === "�"
      ? L("UTF-8 で保存されていないファイルです。", "The file is not saved as UTF-8.")
      : L(`本体にない文字 '${c}' です。`, `'${c}' is not a character of the machine.`);
    issues.push(issue("G850008", message, (inString || inComment) && c !== "�" ? "warning" : "error", line.sourceLine, line.bodyOffset + i, line.bodyOffset + i + 1));
    return;
  }
}
