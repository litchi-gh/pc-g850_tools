// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/core.ts (2026-12-01) and made over for the PC-G850 (Z80).
export type Severity = "error" | "warning" | "information";

export interface SourceRange {
  readonly line: number;
  readonly start: number;
  readonly end: number;
}

export interface LintIssue {
  readonly code: string;
  readonly message: string;
  readonly severity: Severity;
  readonly range: SourceRange;
  /** For an issue in an INCLUDEd file (range and message then point at the INCLUDE line of the source): where it really is. */
  readonly origin?: IssueOrigin;
}

/** An INCLUDE line on the way to an issue: the file it is in, where, and the name written there. */
export interface IncludeStep {
  readonly file: string;
  readonly range: SourceRange;
  readonly name: string;
}

export interface IssueOrigin {
  /** Absolute path of the INCLUDEd file. */
  readonly file: string;
  readonly range: SourceRange;
  /** The message without the "file(n): " in front. */
  readonly message: string;
  /** The INCLUDE lines that led there, outermost first. */
  readonly via: readonly IncludeStep[];
}

export interface ParsedLine {
  readonly sourceLine: number;
  readonly source: string;
  readonly lineNumber?: number;
  readonly bodyOffset: number;
  readonly body: string;
}

export interface LintOptions {
  readonly requireLineNumbers: boolean;
  readonly checkMissingTargets: boolean;
}

export interface Dialect {
  readonly id: string;
  readonly displayName: string;
  readonly minLineNumber: number;
  readonly maxLineNumber: number;
  readonly statements: ReadonlySet<string>;
  readonly functions: ReadonlySet<string>;
  readonly structuralPairs: ReadonlyMap<string, string>;
  readonly targetStatements: ReadonlySet<string>;
  isCommentStart(text: string, index: number): boolean;
}
