// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/dialects/pcE500.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The keywords of PC-G850 BASIC with their codes and where they may be used, from the table of
// docs/analysis/18_BASIC_INTERNALS.md §18.1.2-18.1.3 (143 words, RESERVED among them, which does nothing).
// The PC-G850, G850V and G850VS have these; the PC-G850S has CLOAD and CSAVE in the place of AUTO, BLOAD and BSAVE.
import { Dialect } from "../core";

/** Keyword → code (FEh and this byte in a program), "where": D direct only, P program only, B both, "" inside a statement. */
const TABLE = `MON 0F D|RUN 10 D|NEW 11 D|CONT 12 D|PASS 13 D|LIST 14 D|LLIST 15 D|BLOAD 16 D|RENUM 17 D|LOAD 18 D|AUTO 1A D|DELETE 1B D|FILES 1C D|LCOPY 1F D|
BSAVE 20 B|OPEN 21 B|CLOSE 22 B|SAVE 23 D|RANDOMIZE 25 B|DEGREE 26 B|RADIAN 27 B|GRAD 28 B|BEEP 29 B|WAIT 2A B|GOTO 2B B|TRON 2C B|TROFF 2D B|CLEAR 2E B|
USING 2F B|DIM 30 B|CALL 31 B|POKE 32 B|GPRINT 33 B|PSET 34 B|PRESET 35 B|ERASE 3A B|LFILES 3B D|KILL 3C D|OUT 45 B|PIOSET 48 B|PIOPUT 49 B|SPOUT 4A B|
SPINP 4B B|HDCOPY 4C B|ENDIF 4D P|REPEAT 4E P|UNTIL 4F P|CLS 50 P|LOCATE 51 P|TO 52 |STEP 53 |THEN 54 |ON 55 P|IF 56 P|FOR 57 P|LET 58 P|REM 59 P|
END 5A P|NEXT 5B P|STOP 5C P|READ 5D P|DATA 5E P|PRINT 60 B|INPUT 61 P|GOSUB 62 P|LNINPUT 63 P|LPRINT 64 B|RETURN 65 P|RESTORE 66 P|GCURSOR 68 B|LINE 69 B|
CIRCLE 6F B|PAINT 70 B|OUTPUT 71 |APPEND 72 |AS 73 |ELSE 76 P|WHILE 7A P|WEND 7B P|SWITCH 7C P|CASE 7D P|DEFAULT 7E P|ENDSWITCH 7F P|
MDF 80 |REC 81 |POL 82 |TEN 86 |RCP 87 |SQU 88 |CUR 89 |HSN 8A |HCS 8B |HTN 8C |AHS 8D |AHC 8E |AHT 8F |FACT 90 |LN 91 |LOG 92 |EXP 93 |SQR 94 |SIN 95 |
COS 96 |TAN 97 |INT 98 |ABS 99 |SGN 9A |DEG 9B |DMS 9C |ASN 9D |ACS 9E |ATN 9F |RND A0 |AND A1 |OR A2 |NOT A3 |PEEK A4 |XOR A5 |INP A6 |PIOGET A8 |POINT AD |
PI AE |FRE AF |EOF B0 |LOF B2 |NCR B6 |NPR B7 |CUB BF |MOD C6 |FIX C7 |ASC D0 |VAL D1 |LEN D2 |VDEG D3 |INKEY$ E9 |MID$ EA |LEFT$ EB |RIGHT$ EC |CHR$ F0 |
STR$ F1 |HEX$ F2 |DMS$ F3 `;

const rows = TABLE.replace(/\n/g, "").split("|").map(row => row.trim().split(" ")).filter(r => r[0]);

/** Every keyword and its code. */
export const KEYWORD_CODES: ReadonlyMap<string, number> = new Map(rows.map(([word, code]) => [word, parseInt(code, 16)]));
/**
 * Statements of other models that the PC-G850, G850V and G850VS do not have, read from the keyword tables of the ROMs
 * (2026-12-02): CLOAD (16h) and CSAVE (20h) of the PC-E200/E220, PC-G802, G813, G815 and the PC-G850S. Tried on those
 * ROMs in the emulator: CLOAD is typed directly only (ERROR 12 in a program), CSAVE is taken in a program too.
 * They are not in KEYWORD_CODES: their codes are BLOAD's and BSAVE's on the PC-G850, and a program goes into a machine
 * with the codes of that machine's own table (src/emu/basic.ts romKeywords). The checker takes them so that a program
 * of those models is not marked wrong. ROT, an operator of the PC-E220 only, is explained (src/basic/help.ts) but not
 * looked for: the checker does not read expressions, and ROTA is a variable on the PC-G850.
 */
export const OTHER_MODEL_STATEMENTS: readonly string[] = ["CLOAD", "CSAVE"];
/** The keywords, longest first: the order they are looked for in a line (the other models' statements among them). */
export const KEYWORDS_LONGEST_FIRST: readonly string[] = [...KEYWORD_CODES.keys(), ...OTHER_MODEL_STATEMENTS].sort((a, b) => b.length - a.length || a.localeCompare(b));
/** Commands that are typed directly only: in a program they are ERROR 12. */
export const DIRECT_ONLY: ReadonlySet<string> = new Set([...rows.filter(r => r[2] === "D").map(r => r[0]), "CLOAD"]);
/** Words that are only inside other statements. */
const INNER = new Set(["TO", "STEP", "THEN", "OUTPUT", "APPEND", "AS"]);
/**
 * The keywords in the order of the ROM's own table (the PC-G850V's; RESERVED is in it but does nothing).
 * A word cut with a period is the first of this table that starts with its letters, as typing makes it on the
 * machine (2026-12-02, typed on the PC-G850V ROM and LISTed): P. PRINT, F. FOR, N. NEXT, G. GOTO, E. END,
 * W. WAIT, BE. BEEP, RA. RANDOMIZE, CL. CLEAR, C. CONT, I. INPUT, T. THEN, L. LIST, DE. DEGREE, AB. ABS,
 * INP. INPUT, PI. PIOSET, LN. LNINPUT, X. XOR, CH. CHR$; letters no keyword starts with (Q.) stay as they are.
 */
export const KEYWORD_ORDER: readonly string[] = `ABS AND ASC ATN ASN ACS AHS AHC AHT AS APPEND AUTO BEEP BLOAD BSAVE CONT CLEAR COS CUB CUR CHR$ CLOSE CALL CLS
CASE CIRCLE DIM DEGREE DEG DATA DMS$ DMS DELETE DEFAULT END EXP ELSE EOF ERASE ENDIF ENDSWITCH FOR FRE FACT FILES FIX GOTO GOSUB GCURSOR
GPRINT GRAD HEX$ HSN HCS HTN HDCOPY INPUT IF INT INKEY$ INP KILL LIST LINE LLIST LPRINT LOAD LOG LNINPUT LN LET LEN LEFT$ LFILES LOCATE
LOF LCOPY MDF MID$ MON MOD NEXT NEW NOT NCR NPR ON OPEN OR OUTPUT OUT PRINT PRESET PASS POL PEEK POKE POINT PSET PAINT PIOSET PIOPUT
PIOGET PI RUN RETURN READ RESTORE RND RANDOMIZE RIGHT$ RADIAN REM REC RCP RENUM REPEAT STOP SQR SIN SGN STR$ STEP SAVE SQU SWITCH
SPOUT SPINP THEN TAN TRON TROFF TO TEN USING UNTIL VAL VDEG WAIT WHILE WEND XOR`.split(/\s+/);

/** The keyword a word cut with a period stands for ("P" of P. is PRINT), or undefined. `order` is the table to look in. */
export function abbreviation(letters: string, order: readonly string[] = KEYWORD_ORDER): string | undefined {
  const upper = letters.toUpperCase();
  return upper === "" ? undefined : order.find(w => w.startsWith(upper));
}

/**
 * The statement a word cut with a period stands for in the syntax check: the PC-G850's table first, so that what it
 * reads is not changed (CLO. is CLOSE), then the other models' statements for letters none of the PC-G850's starts
 * with (CS. is CSAVE, CLOA. is CLOAD). On the PC-E200's ROM CLO. is CLOAD; a program goes in with its own table.
 */
export function checkedAbbreviation(letters: string): string | undefined {
  return abbreviation(letters) ?? abbreviation(letters, OTHER_MODEL_STATEMENTS);
}

/** The keyword at a place of a line (a name that starts with one is read as it: PIX is PI and X; inside a name the ROM looks for none). */
export function keywordAt(text: string, index: number): string | undefined {
  if (!/[A-Za-z]/.test(text[index] ?? "")) return undefined;
  const rest = text.slice(index, index + 9).toUpperCase();
  return KEYWORDS_LONGEST_FIRST.find(k => rest.startsWith(k));
}

export const pcG850Dialect: Dialect = {
  id: "pc-g850",
  displayName: "SHARP PC-G850 series",
  minLineNumber: 1,
  maxLineNumber: 65279,
  statements: new Set([...rows.filter(r => parseInt(r[1], 16) < 0x80 && !INNER.has(r[0])).map(r => r[0]), ...OTHER_MODEL_STATEMENTS]),
  functions: new Set(rows.filter(r => parseInt(r[1], 16) >= 0x80).map(r => r[0])),
  structuralPairs: new Map([
    ["FOR", "NEXT"],
    ["WHILE", "WEND"],
    ["REPEAT", "UNTIL"],
    ["SWITCH", "ENDSWITCH"]
  ]),
  targetStatements: new Set(["GOTO", "GOSUB", "RESTORE", "RUN", "LIST"]),
  isCommentStart(text: string, index: number): boolean {
    if (text[index] === "'") return true;
    if (!/^REM/i.test(text.slice(index, index + 3))) return false;
    // Keywords are read wherever they are, so REM starts a comment unless it is the end of another keyword or in a string.
    for (let i = 0; i < index;) {
      if (text[i] === "\"") { const end = text.indexOf("\"", i + 1); if (end < 0) return false; i = end + 1; continue; }
      const word = keywordAt(text, i);
      if (word && i + word.length > index) return false;
      i += word ? word.length : 1;
    }
    return true;
  }
};
