// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/basic/help.ts (2026-12-01) and made over for the PC-G850.
// What every BASIC keyword does and how it is written, for the completion list and the hover
// (docs/manual/12_BASIC_FUNCTIONS.md, docs/manual/13_BASIC_COMMANDS.md, docs/manual/04_BASIC_BASICS.md,
// docs/manual/05_BASIC_PROGRAMMING.md, docs/analysis/18_BASIC_INTERNALS.md, docs/analysis/19_BASIC_INTERPRETER.md).
import { isEnglish, L } from "../l10n";

/** statement: starts a statement; function: gives a value; operator: between values; word: inside another statement. */
export type BasicKind = "statement" | "function" | "operator" | "word";

/** Models of the series that lack some keywords: the PC-G850 and the PC-G850S. */
export type BasicModel = "G850S";

export interface BasicHelp {
  readonly kinds: readonly BasicKind[];
  /** In Japanese; `forms()` gives them in the language in use. */
  readonly forms: readonly string[];
  readonly ja: string;
  readonly en: string;
  readonly noteJa?: string;
  readonly noteEn?: string;
  /** Typed without a line number only: in a program it stops with ERROR 12. */
  readonly directOnly?: boolean;
  /** Models without this keyword (the PC-G850V and PC-G850VS have them all). */
  readonly lacking?: readonly BasicModel[];
  /** For a keyword of other models that the PC-G850, G850V and G850VS do not have: the models that have it. */
  readonly only?: readonly OtherModel[];
}

/** Models of the same line, older or not, whose ROMs have keywords that the PC-G850V does not. */
export type OtherModel = "E200" | "E220" | "G802" | "G813" | "G815" | "G850S";

// What stands in the forms, longer words first.
const WORDS: ReadonlyArray<readonly [string, string]> = [
  ["写し先行番号", "target line"], ["開始行番号", "first line"], ["新行番号", "new line"], ["旧行番号", "old line"], ["行番号", "line"], ["ラベル", "label"],
  ["文字列変数", "string var"], ["16進文字列", "hex string"], ["文字列", "string"], ["文字数", "count"], ["ファイル番号", "file no"], ["ファイル名", "file"], ["パスワード", "password"], ["プロンプト", "prompt"],
  ["配列", "array"], ["サイズ", "size"], ["開始番地", "first address"], ["終了番地", "last address"], ["読込番地", "load address"], ["番地", "address"], ["開始値", "first"], ["終了値", "last"], ["増分", "step"],
  ["変数", "var"], ["条件", "condition"], ["回数", "count"], ["音程", "pitch"], ["長さ", "length"], ["開始角", "start"], ["終了角", "end"], ["縦横比", "ratio"], ["半径", "radius"], ["模様", "pattern"],
  ["ポート", "port"], ["バイト", "byte"], ["頁", "page"], ["位置", "position"], ["桁", "column"], ["行", "row"], ["コメント", "comment"], ["書式", "format"], ["値", "value"], ["式", "expr"], ["文", "statement"]
];

/** The forms in the language in use. */
export function forms(help: BasicHelp): string[] {
  if (!isEnglish()) return [...help.forms];
  return help.forms.map(f => WORDS.reduce((s, [ja, en]) => s.split(ja).join(en), f));
}

type Extra = Partial<Pick<BasicHelp, "directOnly" | "lacking" | "only">> & { kinds?: BasicKind[] };
const entry = (kind: BasicKind) => (f: string, ja: string, en: string, noteJa?: string, noteEn?: string, extra: Extra = {}): BasicHelp =>
  ({ kinds: [kind], forms: f.split(" ⏎ "), ja, en, noteJa, noteEn, ...extra });
const S = entry("statement"), F = entry("function"), O = entry("operator"), W = entry("word");
const DIRECT: Extra = { directOnly: true };
// Read from the keyword tables of the ROMs: the PC-G850S has no AUTO, BLOAD or BSAVE.
const NOT_G850S: readonly BasicModel[] = ["G850S"];
// Read from the keyword tables of the ROMs (2026-12-02): CLOAD and CSAVE are on these, not on the PC-G850V; ROT is on the PC-E220 only.
const TAPE_MODELS: readonly OtherModel[] = ["E200", "E220", "G802", "G813", "G815", "G850S"];
// What was tried of them on those ROMs in the emulator, which has no tape: the forms it takes (not ERROR 10), not what they do.
const TAPE_JA = "エミュレータにはテープの装置がないので、確かめたのは書き方（`ERROR 10` にならない形）まで。働きは確かめていない。";
const TAPE_EN = "The emulator has no tape: only the forms it takes (not `ERROR 10`) were tried, not what it does.";
const ANGLE_JA = "角度の単位は `DEGREE` / `RADIAN` / `GRAD` の設定による。", ANGLE_EN = "The angle is in the unit set by `DEGREE` / `RADIAN` / `GRAD`.";
const BITS_JA = "-32768〜32767 の整数として 16 ビットごとに計算する。`IF` の条件をつなぐのにも使う。範囲の外は `ERROR 33`。", BITS_EN = "Works on the 16 bits of integers from -32768 to 32767; joins the conditions of `IF` too. Out of range: `ERROR 33`.";
const NEST_JA = "`FOR`（1 段 18 バイト）、`WHILE`（5）、`REPEAT`（4）、`SWITCH`（6）は 90 バイトの場所を分け合い、あふれると `ERROR 50`。中で `CLEAR` `DIM` `ERASE` は使わない。";
const NEST_EN = "`FOR` (18 bytes a level), `WHILE` (5), `REPEAT` (4) and `SWITCH` (6) share 90 bytes; more is `ERROR 50`. Do not use `CLEAR` `DIM` `ERASE` inside.";
const DOT_JA = "画面は 144 × 48 ドット、左上が (0,0)。座標は -32768〜32767 まで書け、画面の中だけ描く。", DOT_EN = "The screen is 144 x 48 dots, (0,0) at the top left. Coordinates from -32768 to 32767 are taken; only what is on the screen is drawn.";

const TARGET = "{行番号 | *ラベル}";
const IF_FORMS = `IF 条件 THEN {文 | ${TARGET.slice(1, -1)}} [ELSE {文 | ${TARGET.slice(1, -1)}}]`;
const IF_BLOCK = "IF 条件 THEN ⏎   ... ⏎ ELSE ⏎   ... ⏎ ENDIF";
const FOR_FORMS = "FOR 変数=開始値 TO 終了値 [STEP 増分] ⏎   ... ⏎ NEXT [変数]";
const WHILE_FORMS = "WHILE 条件 ⏎   ... ⏎ WEND";
const REPEAT_FORMS = "REPEAT ⏎   ... ⏎ UNTIL 条件";
const SWITCH_FORMS = "SWITCH 変数 ⏎ CASE 値 ⏎   ... ⏎ DEFAULT ⏎   ... ⏎ ENDSWITCH";
const SWITCH_JA = "`SWITCH` `CASE` `DEFAULT` `ENDSWITCH` は行番号のすぐ後に書く（`CASE` の後に `:` で文を続けるのはよい）。値は数でも文字列でもよい。合った `CASE` の後だけを実行する。入れ子にはできない。`ENDSWITCH` がないと `ERROR 68`、`SWITCH` なしは `ERROR 69`。";
const SWITCH_EN = "Write `SWITCH` `CASE` `DEFAULT` `ENDSWITCH` right after the line number (statements may follow `CASE` after `:`). Values may be numbers or strings. Only the matching `CASE` runs. Cannot be nested. Without `ENDSWITCH`: `ERROR 68`; without `SWITCH`: `ERROR 69`.";
const OPEN_FORMS = "OPEN \"E:ファイル名\" FOR {INPUT | OUTPUT | APPEND} AS #ファイル番号 ⏎ OPEN \"{COM: | COM1: | LPRT: | PIO:}\"";

export const BASIC_HELP: Readonly<Record<string, BasicHelp>> = {
  // Program flow
  GOTO: S(`GOTO ${TARGET}`, "指定した行へ移る", "Go to a line", "ラベルは行の初めの `*名前` か `\"名前\"`。行き先は行番号、ラベル、数字で始まる式のどれか（変数だけは `ERROR 10`）。ないと `ERROR 40`。直接打つと変数を残したまま実行を始める。", "A label is `*NAME` or `\"NAME\"` at the start of a line. The target is a line number, a label or an expression starting with a digit (a variable alone is `ERROR 10`). A missing one is `ERROR 40`. Typed directly, it runs and keeps the variables.", { kinds: ["statement", "word"] }),
  GOSUB: S(`GOSUB ${TARGET} ⏎ RETURN`, "サブルーチンを呼ぶ", "Call a subroutine", "`RETURN` で次の文へ戻る。10 段まで（11 段目で `ERROR 50`）。", "`RETURN` goes back to the next statement. Up to 10 levels (the 11th is `ERROR 50`).", { kinds: ["statement", "word"] }),
  RETURN: S("RETURN", "`GOSUB` の次の文へ戻る", "Go back to the statement after `GOSUB`", "`GOSUB` を通らずに来ると `ERROR 51`。", "Without a `GOSUB`: `ERROR 51`."),
  ON: S(`ON 式 GOTO ${TARGET}, ... ⏎ ON 式 GOSUB ${TARGET}, ...`, "値で行き先を選ぶ", "Choose where to go by a value", "式を整数にして 1 なら 1 番目、2 なら 2 番目へ。0、負、候補より大きいときは次の文へ進む。`ON ERROR` はない。", "The value made an integer: 1 takes the first, 2 the second; 0, less, or more than there are goes on. There is no `ON ERROR`."),
  IF: S(`${IF_FORMS} ⏎ ${IF_BLOCK}`, "条件で分ける", "Branch by a condition", "条件は `=` `<>` `<` `>` `<=` `>=`、`AND` `OR` でつなぐ。真は -1、偽は 0。`THEN` で行が終わると複数行の形になり、`IF` `ELSE` `ENDIF` は行番号のすぐ後に書く。`THEN` や `ELSE` の直後の代入には `LET` を付ける。", "Conditions: `=` `<>` `<` `>` `<=` `>=`, joined by `AND` `OR`; true is -1, false 0. A line ending in `THEN` starts the form over several lines, where `IF` `ELSE` `ENDIF` come right after the line number. An assignment right after `THEN` or `ELSE` needs `LET`."),
  THEN: W(IF_FORMS, "条件が真のとき", "When the condition is true"),
  ELSE: S(`${IF_FORMS} ⏎ ${IF_BLOCK}`, "条件が偽のとき", "When the condition is false", "1 行の形では `ELSE` の後の文がすべて偽のときに実行される。行の初めの `ELSE` は複数行の `IF` の一部で、単独では `ERROR 61`。", "On one line, all the statements after `ELSE` run when false. At the start of a line it belongs to an `IF` over several lines; alone it is `ERROR 61`.", { kinds: ["statement", "word"] }),
  ENDIF: S(IF_BLOCK, "複数行の `IF` の終わり", "End of an `IF` over several lines", "行番号のすぐ後に書く。ないと `ERROR 61`。", "Right after the line number. Without it: `ERROR 61`."),
  FOR: S(FOR_FORMS, "回数を決めてくり返す", "Repeat a number of times", "`STEP` の既定は 1、0 だと終わらない。終わりは `NEXT` で調べるので 1 回は実行する。入れ子は 5 段まで。`FOR` なしの `NEXT` は `ERROR 52`。" + NEST_JA, "`STEP` is 1 unless given; 0 never ends. `NEXT` checks the end, so it runs at least once. Up to 5 levels. `NEXT` without `FOR`: `ERROR 52`. " + NEST_EN, { kinds: ["statement", "word"] }),
  TO: W(FOR_FORMS, "くり返しの終わりの値", "The last value of a loop"),
  STEP: W(FOR_FORMS, "くり返しの増分", "How much a loop adds"),
  NEXT: S(FOR_FORMS, "`FOR` のくり返しの終わり", "End of a `FOR` loop", "`FOR` を通らずに来ると `ERROR 52`。", "Without a `FOR`: `ERROR 52`."),
  WHILE: S(WHILE_FORMS, "条件が真のあいだくり返す", "Repeat while a condition is true", "条件は先に調べる（1 回も実行しないことがある）。`WEND` がないと `ERROR 63`。" + NEST_JA, "Looks at the condition first, so it may not run at all. Without `WEND`: `ERROR 63`. " + NEST_EN),
  WEND: S(WHILE_FORMS, "`WHILE` の終わり", "End of `WHILE`", "`WHILE` なしで来ると `ERROR 64`。", "Without a `WHILE`: `ERROR 64`."),
  REPEAT: S(REPEAT_FORMS, "条件が真になるまでくり返す", "Repeat until a condition is true", "条件は最後に調べる（1 回は実行する）。1 行に `:` でつないでもよい。" + NEST_JA, "Looks at the condition last, so it runs at least once. May be written on one line with `:`. " + NEST_EN),
  UNTIL: S(REPEAT_FORMS, "`REPEAT` の終わり", "End of `REPEAT`", "`REPEAT` なしで来ると `ERROR 62`。", "Without a `REPEAT`: `ERROR 62`."),
  SWITCH: S(SWITCH_FORMS, "値で処理を選ぶ", "Choose by a value", SWITCH_JA, SWITCH_EN),
  CASE: S(SWITCH_FORMS, "`SWITCH` の値", "A value of `SWITCH`", SWITCH_JA, SWITCH_EN),
  DEFAULT: S(SWITCH_FORMS, "`SWITCH` のほかの値", "Any other value of `SWITCH`", SWITCH_JA, SWITCH_EN),
  ENDSWITCH: S(SWITCH_FORMS, "`SWITCH` の終わり", "End of `SWITCH`", SWITCH_JA, SWITCH_EN),
  END: S("END", "プログラムを終える", "End the program", "開いているファイルを閉じる。", "Closes the open files."),
  STOP: S("STOP", "プログラムを止める（`CONT` で続ける）", "Stop the program (`CONT` goes on)", "`BREAK IN 行番号` を表示する。ファイルは閉じない。", "Shows `BREAK IN` and the line. Leaves the files open."),
  CONT: S("CONT", "止めたプログラムを続ける", "Go on with a stopped program", "続けられるプログラムがないと `ERROR 13`。", "`ERROR 13` when there is nothing to go on with.", DIRECT),
  RUN: S(`RUN [${TARGET}]`, "変数を消してプログラムを実行する", "Clear the variables and run the program", "`DATA` の読む位置を最初に戻し、`WAIT` を 0 にする。変数を残すときは `GOTO`。", "Also sets `READ` back to the first `DATA` and `WAIT` to 0. `GOTO` keeps the variables.", DIRECT),
  REM: S("REM コメント ⏎ ' コメント", "コメント", "A comment", "行の残りはすべてコメント。`'` の前に `:` は要らない。", "The rest of the line is the comment. `'` needs no `:` before it."),
  // Variables and data
  LET: S("[LET] 変数=式 [,変数=式 ...]", "変数に値を入れる（`LET` は省ける）", "Assign to a variable (`LET` can be left out)", "`THEN` や `ELSE` の直後では `LET` が要る。固定変数 `A$`〜`Z$` は 7 文字、ほかの文字列変数は 16 文字まで入り、超えた分は切れる。", "Needed right after `THEN` or `ELSE`. `A$` to `Z$` hold 7 characters, other string variables 16; the rest is cut off."),
  DIM: S("DIM 配列(サイズ [,サイズ]) [, ...] ⏎ DIM 配列$(サイズ [,サイズ]) [*長さ] [, ...]", "配列を作る", "Make an array", "サイズは添字の最大値 0〜255（要素は 1 多い）。2 次元まで。名前は英字で始まる 2 文字まで。`*長さ` は文字列の要素の文字数 1〜255（省くと 16）。同じ名前をもう一度 `DIM` すると `ERROR 30`。", "The size is the last index, 0 to 255 (one more element). Up to 2 dimensions. The name is up to 2 characters, starting with a letter. `*length` is the characters of a string element, 1 to 255 (16 if left out). A second `DIM` of a name is `ERROR 30`."),
  ERASE: S("ERASE 配列 [,配列 ...]", "配列を消す", "Remove arrays", "配列は名前だけを書く（括弧は付けない）。", "Write the names only, without brackets."),
  CLEAR: S("CLEAR", "変数をすべて消す", "Clear all the variables", "固定変数は 0 か空の文字列になる。くり返しの中では使わない。", "Fixed variables become 0 or empty. Not inside a loop."),
  DATA: S("DATA 値 [,値 ...]", "`READ` で読む値", "Values for `READ`", "文字列は `\"` で囲む。どこに置いてもよく、前から順に読まれる。", "Put strings in `\"`. They may be anywhere and are read in order."),
  READ: S("READ 変数 [,変数 ...]", "`DATA` の値を変数に読む", "Read `DATA` values into variables", "値が残っていないと `ERROR 53`。", "`ERROR 53` when there are no more."),
  RESTORE: S(`RESTORE [${TARGET}]`, "`READ` の位置を戻す", "Set where `READ` goes on", "行を書くとその行の `DATA`（なければその後の最初の `DATA`）から読む。", "With a line, from the `DATA` of that line (or the first one after it)."),
  RANDOMIZE: S("RANDOMIZE", "乱数の並びを変える", "Change the series of `RND`", "実行しないと起動のたびに同じ並びになる。", "Without it, every start gives the same numbers."),
  DEGREE: S("DEGREE", "角度の単位を度にする", "Angles in degrees", "起動したときは度。", "Degrees at start."),
  RADIAN: S("RADIAN", "角度の単位をラジアンにする", "Angles in radians"),
  GRAD: S("GRAD", "角度の単位をグラード（直角 = 100）にする", "Angles in grads (a right angle is 100)"),
  POKE: S("POKE 番地, バイト [,バイト ...]", "メモリに書く", "Write to memory", "番地 0〜65535、バイト 0〜255。複数のバイトは続く番地に書く。", "Address 0 to 65535, bytes 0 to 255. More bytes go to the addresses after it."),
  // Screen, keys and sound
  PRINT: S("PRINT [{式 | 文字列} [{, | ;} ...]] ⏎ PRINT USING \"書式\"; {式 | 文字列} ... ⏎ PRINT #ファイル番号, {式 | 文字列} ... ⏎ PRINT = LPRINT ⏎ PRINT = PRINT", "画面に表示する（`PRINT #` はファイルや端子に書く）", "Show on the screen (`PRINT #` writes to a file or the port)", "`,` は 12 文字ずつの区画、`;` は続けて表示。末尾の `;` は改行しない。`PRINT = LPRINT` で以後プリンタへ、`PRINT = PRINT` で画面に戻す。`PRINT #` の `,` は 20 文字の区画で、配列全体は `A(*)`。", "`,` goes to the next 12 columns, `;` goes right on; one at the end keeps the line. `PRINT = LPRINT` sends it to the printer from then on, `PRINT = PRINT` back to the screen. In `PRINT #`, `,` makes 20 columns and `A(*)` is a whole array."),
  USING: S("USING \"書式\" ⏎ USING ⏎ PRINT USING \"書式\"; ...", "表示の書式を決める", "Set the format of numbers and strings", "`#` 数字（いちばん左は符号の分）、`.` 小数点、`,` 3 桁区切り、`^` 指数、`&` 文字。小数点以下は切り捨て。桁が足りないと `ERROR 70`。`USING` だけで元に戻す。", "`#` digit (the leftmost is for the sign), `.` point, `,` thousands, `^` exponent, `&` character. Decimals are cut, not rounded. Too few digits: `ERROR 70`. `USING` alone sets it back.", { kinds: ["statement", "word"] }),
  LOCATE: S("LOCATE [桁] [,行]", "表示の位置を決める", "Set where to show", "桁 0〜23、行 0〜5（画面は 24 桁 × 6 行）。外は `ERROR 33`。", "Column 0 to 23, row 0 to 5 (the screen has 24 columns and 6 rows). Outside: `ERROR 33`."),
  CLS: S("CLS", "画面を消す", "Clear the screen", "文字とグラフィックを消し、位置を左上に戻す。", "Clears the text and graphics and goes to the top left."),
  WAIT: S("WAIT [式]", "`PRINT` の後に止まる時間を決める", "Set the wait after `PRINT`", "0〜65535、単位は 1/64 秒。0 は止まらず、引数なしは `ENTER` まで止まる。", "0 to 65535 in 1/64 s. 0 does not wait; without an argument it waits for `ENTER`."),
  INPUT: S("INPUT 変数 [,変数 ...] ⏎ INPUT \"プロンプト\"; 変数 [, ...] ⏎ INPUT \"プロンプト\", 変数 [, ...] ⏎ INPUT #ファイル番号, 変数 [,変数 ...]", "キーから入力する（`INPUT #` はファイルや端子から読む）", "Enter from the keys (`INPUT #` reads a file or the port)", "プロンプトがないと `?` を出す。`;` はプロンプトの後ろに入力、`,` はキーを押すとプロンプトを消して行の初めから入力。", "Without a prompt it shows `?`. `;` enters after the prompt; `,` clears it at the first key and enters from the left.", { kinds: ["statement", "word"] }),
  "INKEY$": F("INKEY$", "押されているキー（なければ空の文字列）", "The key held (empty when none)", "待たない。", "Does not wait."),
  BEEP: S("BEEP 回数 [,[音程] [,長さ]]", "音を鳴らす", "Sound the beeper", "回数 0〜65535。音程 0〜255（大きいほど低い。省くと 7）、周波数は約 1300000 ÷ (166 + 22 × 音程) Hz。長さ 0〜65535 は波の数（省くと 1400）。", "Count 0 to 65535. Pitch 0 to 255 (higher is lower; 7 if left out), about 1300000 / (166 + 22 x pitch) Hz. Length 0 to 65535 is the number of waves (1400 if left out)."),
  // Graphics
  GCURSOR: S("GCURSOR (式, 式)", "`GPRINT` の位置を決める", "Set where `GPRINT` goes", "Y は 8 ドットの列のいちばん下の点。" + DOT_JA, "Y is the lowest dot of the 8-dot column. " + DOT_EN),
  GPRINT: S("GPRINT \"16進文字列\" [;] ⏎ GPRINT 式 [;式 ...] [;] ⏎ GPRINT", "点の模様を描く", "Draw dot columns", "1 列は縦 8 ドットで、上の点が 1、下の点が 128。文字列は 1 列を 16 進 2 桁で並べる。末尾の `;` で次の `GPRINT` が続きから描く。引数なしは 8 ドット下へ移る。", "A column has 8 dots, 1 at the top and 128 at the bottom. The string has two hex digits a column. A `;` at the end lets the next `GPRINT` go on. Without an argument it moves 8 dots down."),
  PSET: S("PSET (式, 式) [,X]", "点を点ける（`X` は反転）", "Put a dot on (`X` inverts it)", DOT_JA, DOT_EN),
  PRESET: S("PRESET (式, 式)", "点を消す", "Put a dot off", DOT_JA, DOT_EN),
  POINT: F("POINT (式, 式)", "点の状態（1 点灯、0 消灯）", "Whether a dot is on (1) or off (0)", "画面の外は -1。", "-1 outside the screen."),
  LINE: S("LINE [(式, 式)]-(式, 式) [,{S | R | X}] [,模様] [,{B | BF}]", "線・四角を描く", "Draw a line or a box", "S 点ける（既定）、R 消す、X 反転。模様は 16 ビット（0〜65535、省くと実線）。B 枠、BF 塗りつぶし。始点を省くと今の位置から。", "S on (default), R off, X invert. The pattern has 16 bits (0 to 65535, solid if left out). B box, BF filled. Without a start, from where the last one ended."),
  CIRCLE: S("CIRCLE (式, 式), 半径 [,[開始角] [,[終了角] [,[縦横比] [,[{S | R | X}] [,模様]]]]]", "円・だ円・弧・扇形を描く", "Draw a circle, an ellipse, an arc or a pie", "半径 1〜32767。角は -360〜360 度（右が 0、反時計回り）。負の角はその端から中心へ線を引く。縦横比は縦 ÷ 横。模様 0〜6 で中を塗る（0 は塗らない）。省いた引数も `,` は残す。", "Radius 1 to 32767. Angles -360 to 360 degrees (0 at the right, counterclockwise); a negative one also draws a line to the center. The ratio is height / width. Pattern 0 to 6 fills it (0 does not). Keep the `,` of the arguments left out."),
  PAINT: S("PAINT (式, 式), 模様", "囲まれた所を模様で塗る", "Fill an enclosed area with a pattern", "模様は 1〜6 で省けない。囲みに切れ目があると外まで塗る。", "Pattern 1 to 6, cannot be left out. A gap in the border lets it fill outside."),
  // Running and editing
  LIST: S(`LIST [${TARGET}]`, "プログラムを表示する（PRO モード）", "Show the program (PRO mode)", undefined, undefined, DIRECT),
  LLIST: S("LLIST [行番号] [-[行番号]]", "プログラムをプリンタに出す", "Print the program", "`100`、`100-200`、`100-`、`-200` の形。", "As `100`, `100-200`, `100-` or `-200`.", DIRECT),
  AUTO: S("AUTO [開始行番号] [,増分]", "行番号を自動で出す（PRO モード）", "Number the lines as they are typed (PRO mode)", "省くと 10 から 10 ずつ。", "From 10 by 10 unless given.", { directOnly: true, lacking: NOT_G850S }),
  RENUM: S("RENUM [新行番号] [,[旧行番号] [,増分]]", "行番号を付け直す", "Number the lines again", "`GOTO` `GOSUB` `THEN` などの行番号も直す。引数は新、旧、増分の順に働いた（ユーザーガイドの順と違う）。", "The numbers in `GOTO`, `GOSUB`, `THEN` and the like change too. The arguments worked as new, old, step (not as in the user's guide).", DIRECT),
  DELETE: S("DELETE 行番号 ⏎ DELETE 行番号- ⏎ DELETE 行番号-行番号 ⏎ DELETE -行番号", "行を消す（PRO モード）", "Delete lines (PRO mode)", "範囲は `-` で書く（`,` では何も消えない）。", "Ranges use `-` (with `,` nothing is deleted).", DIRECT),
  LCOPY: S("LCOPY 行番号, 行番号, 写し先行番号", "行を写す（PRO モード）", "Copy lines (PRO mode)", "写した行の中の飛び先は直さない。", "Line numbers inside the copied lines are not changed.", DIRECT),
  NEW: S("NEW", "プログラムと変数を消す（PRO モード）", "Erase the program and variables (PRO mode)", "RAM ディスクのファイルは残る。", "The files on the RAM disk stay.", DIRECT),
  PASS: S("PASS \"パスワード\"", "パスワードをかける・外す", "Set or remove a password", "8 文字までの英数字。同じパスワードでもう一度実行すると外れる。", "Up to 8 letters and digits. The same password again removes it.", DIRECT),
  TRON: S("TRON", "1 行ずつ止めて実行する", "Trace: stop after every line", "`TROFF` で終える。", "`TROFF` ends it."),
  TROFF: S("TROFF", "`TRON` をやめる", "End `TRON`"),
  // RAM disk files
  SAVE: S("SAVE \"ファイル名\"", "プログラムを RAM ディスクに保存する", "Save the program on the RAM disk", "名前は 8 文字まで。拡張子を省くと `.BAS`。", "Up to 8 characters; `.BAS` unless given.", DIRECT),
  LOAD: S("LOAD \"ファイル名\"", "RAM ディスクのプログラムを読む", "Load a program from the RAM disk", "ないと `ERROR 94`。開いているファイルは閉じる。", "`ERROR 94` when there is none. Closes the open files.", DIRECT),
  KILL: S("KILL \"ファイル名\"", "RAM ディスクのプログラムを消す", "Delete a program on the RAM disk", "`*` `?` は使えない。", "`*` and `?` do not work.", DIRECT),
  FILES: S("FILES", "RAM ディスクのファイルの一覧", "List the files on the RAM disk", undefined, undefined, DIRECT),
  LFILES: S("LFILES", "ファイルの一覧をプリンタに出す", "Print the list of files", undefined, undefined, DIRECT),
  OPEN: S(OPEN_FORMS, "ファイルや 11 ピン端子を開く", "Open a file or the 11-pin port", "RAM ディスクのファイル番号は 2 か 3（端子は 1）。`OPEN` ではファイルを新しく作れない（TEXT モードで先に作る）。`COM:` はシリアル、`LPRT:` はシリアルのプリンタ、`PIO:` は 8 ビットのパラレル。", "File numbers 2 or 3 on the RAM disk (1 for the port). `OPEN` cannot make a new file (make it in TEXT mode first). `COM:` serial, `LPRT:` serial printer, `PIO:` 8-bit parallel."),
  OUTPUT: W("OPEN \"E:ファイル名\" FOR OUTPUT AS #ファイル番号", "書く（前の中身は消える）", "Write (the old contents are lost)"),
  APPEND: W("OPEN \"E:ファイル名\" FOR APPEND AS #ファイル番号", "終わりに書き足す", "Write at the end of a file"),
  AS: W("OPEN \"E:ファイル名\" FOR {INPUT | OUTPUT | APPEND} AS #ファイル番号", "ファイル番号", "The file number"),
  CLOSE: S("CLOSE [#ファイル番号 [,#ファイル番号 ...]]", "ファイルや端子を閉じる", "Close files or the port", "番号を省くと全部。`END`、`RUN`、`LOAD` でも閉じる。", "Without a number, all. `END`, `RUN` and `LOAD` close them too."),
  LNINPUT: S("LNINPUT #ファイル番号, 文字列変数 [,文字列変数 ...]", "ファイルや端子から 1 行読む", "Read a line from a file or the port", "改行までを `,` も含めて 1 つの文字列に読む。長い行は `DIM A$(0)*80` のように長さを決めた配列に読む。", "Reads up to the line end, `,` included, as one string. Read long lines into an array with a length, such as `DIM A$(0)*80`."),
  EOF: F("EOF (ファイル番号)", "ファイルを読み終えたら -1、残っていれば 0", "-1 at the end of a file, else 0"),
  LOF: F("LOF (ファイル番号)", "ファイルの大きさ（バイト）", "Size of a file in bytes"),
  // Tape and another unit
  BSAVE: S("BSAVE [\"ファイル名\"] ⏎ BSAVE M 開始番地, 終了番地 [,読込番地]", "カセットか別の本体へ送る（`M` はメモリの中身）", "Send to tape or another unit (`M`: memory)", "番地が正しくないと `ERROR 15`。", "`ERROR 15` for wrong addresses.", { lacking: NOT_G850S }),
  BLOAD: S("BLOAD [\"ファイル名\"] ⏎ BLOAD? [\"ファイル名\"] ⏎ BLOAD M [開始番地]", "カセットか別の本体から受け取る（`?` は照合、`M` はメモリの中身）", "Receive from tape or another unit (`?`: compare, `M`: memory)", "名前を書くとその名前が来るまで待つ。", "With a name, waits for that name.", { directOnly: true, lacking: NOT_G850S }),
  // Tape on other models (not on the PC-G850, G850V, G850VS). Tried in the emulator on the PC-E200, PC-E220, G802, G813, G815 and G850S ROMs (2026-12-02).
  CSAVE: S("CSAVE [\"ファイル名\"] [,\"文字列\"] ⏎ CSAVE M [\"ファイル名\";] 開始番地, 終了番地", "カセットテープに書く命令と思われる（`M` はメモリの中身）", "Seems to write to tape (`M`: memory)", `ファイル名は文字列で書く（文字列変数は \`ERROR 10\`）。\`CSAVE M\` の番地は 2 つ（3 つ目は \`ERROR 10\`）。プログラムの中でも使える。2 つ目の文字列の働きは分からない。${TAPE_JA}`, `The file name is a string in quotes (a string variable is \`ERROR 10\`). \`CSAVE M\` takes two addresses (a third is \`ERROR 10\`). Taken in a program too. What the second string does is not known. ${TAPE_EN}`, { only: TAPE_MODELS }),
  CLOAD: S("CLOAD [\"ファイル名\"] ⏎ CLOAD? [\"ファイル名\"] ⏎ CLOAD M [読込番地] ⏎ CLOAD M \"ファイル名\" [;読込番地]", "カセットテープから読む命令と思われる（`?` は照合、`M` はメモリの中身）", "Seems to read from tape (`?`: compare, `M`: memory)", `ファイル名は文字列で書く。\`CLOAD? M\` は \`ERROR 10\`。${TAPE_JA}`, `The file name is a string in quotes. \`CLOAD? M\` is \`ERROR 10\`. ${TAPE_EN}`, { directOnly: true, only: TAPE_MODELS }),
  // Printer and ports
  LPRINT: S("LPRINT [USING \"書式\";] [{式 | 文字列} [{, | ;} ...]]", "プリンタに出す", "Print", "`PRINT` と同じ書き方。引数なしは紙を 1 行送る。`OPEN \"LPRT:\"` のときはそちらに出す。", "Written like `PRINT`. Without an argument, feeds a line. After `OPEN \"LPRT:\"` it goes there."),
  HDCOPY: S("HDCOPY", "画面を印刷する命令と思われる", "Seems to print the screen", "ユーザーガイドに説明がなく、確かめていない。", "Not in the user's guide; not checked."),
  INP: F("INP (ポート) ⏎ INP", "I/O ポートか 11 ピン端子を読む", "Read an I/O port or the 11-pin port", "ポートは下位 8 ビットが効く。引数なしは端子の入力（XIN 4、DIN 2、ACK 1）を 0〜7 で返す。", "Only the low 8 bits of the port count. Without an argument, the port inputs (XIN 4, DIN 2, ACK 1) as 0 to 7."),
  OUT: S("OUT ポート, バイト ⏎ OUT 値", "I/O ポートか 11 ピン端子に書く", "Write an I/O port or the 11-pin port", "1 つの値の形は端子の出力（BUSY 4、DOUT 2、XOUT 1）を 0〜7 で決める。ポートに書くと本体の動きが変わる。", "With one value, sets the port outputs (BUSY 4, DOUT 2, XOUT 1) as 0 to 7. Writing ports changes how the machine works."),
  PIOSET: S("PIOSET バイト", "PIO の入出力の向きを決める", "Set the directions of the PIO lines", "先に `OPEN \"PIO:\"`。ビット 7〜0 は EX2 EX1 ACK DIN XOUT XIN DOUT BUSY。", "`OPEN \"PIO:\"` first. Bits 7 to 0 are EX2 EX1 ACK DIN XOUT XIN DOUT BUSY."),
  PIOPUT: S("PIOPUT バイト", "PIO に書く", "Write the PIO", "開かずに使うと `ERROR 85`。", "`ERROR 85` when not open."),
  PIOGET: F("PIOGET", "PIO から 1 バイト読む", "Read a byte from the PIO", "関数として使う（`A=PIOGET`）。開かずに使うと `ERROR 85`。", "A function (`A=PIOGET`). `ERROR 85` when not open."),
  SPOUT: S("SPOUT ...", "書式の分からない命令", "A statement whose form is not known", "数や変数を付けると `ERROR 10`、文字列を付けると `ERROR 90` になった。", "With a number or variable it gave `ERROR 10`, with a string `ERROR 90`."),
  SPINP: S("SPINP ...", "書式の分からない命令", "A statement whose form is not known", "数や変数を付けると `ERROR 10`、文字列を付けると `ERROR 90` になった。", "With a number or variable it gave `ERROR 10`, with a string `ERROR 90`."),
  // Machine code
  PEEK: F("PEEK 番地", "メモリの 1 バイトを読む", "Read a byte of memory", "番地は 0〜65535。8000h〜FFFFh は ROM などの見える所。", "Address 0 to 65535; 8000h to FFFFh shows the ROM and the like."),
  CALL: S("CALL [#頁,] 番地", "機械語を呼ぶ", "Call machine code", "頁は C000h〜FFFFh に見せる ROM の頁 1〜17（省くと 1）。番地は 0〜65535。機械語は `RET` で戻る。", "The page is the ROM page 1 to 17 shown at C000h-FFFFh (1 if left out). Address 0 to 65535. The code returns with `RET`."),
  MON: S("MON", "機械語モニタに入る", "Enter the machine language monitor", undefined, undefined, DIRECT),
  // Functions: numbers
  ABS: F("ABS 式", "絶対値", "Absolute value"),
  ACS: F("ACS 式", "逆余弦", "Arc cosine", "-1〜1。" + ANGLE_JA, "-1 to 1. " + ANGLE_EN),
  AHC: F("AHC 式", "逆双曲線余弦", "Inverse hyperbolic cosine", "1 以上。", "1 or more."),
  AHS: F("AHS 式", "逆双曲線正弦", "Inverse hyperbolic sine"),
  AHT: F("AHT 式", "逆双曲線正接", "Inverse hyperbolic tangent", "-1 より大きく 1 より小さい。", "Between -1 and 1, not equal."),
  ASN: F("ASN 式", "逆正弦", "Arc sine", "-1〜1。" + ANGLE_JA, "-1 to 1. " + ANGLE_EN),
  ATN: F("ATN 式", "逆正接", "Arc tangent", ANGLE_JA, ANGLE_EN),
  COS: F("COS 式", "余弦", "Cosine", ANGLE_JA, ANGLE_EN),
  CUB: F("CUB 式", "3 乗", "Cube"),
  CUR: F("CUR 式", "立方根", "Cube root", "負の数でもよい。", "Negative numbers too."),
  DEG: F("DEG 式", "度分秒（dd.mmss）を度に変える", "Degrees, minutes, seconds (dd.mmss) to degrees"),
  DMS: F("DMS 式", "度を度分秒の形で表示する", "Show degrees as degrees, minutes, seconds", "値は変わらず、`PRINT` で `°` `'` `\"` を付けて表示する印が付く。文字列にするには `DMS$`。", "The value stays the same but `PRINT` shows it with `°` `'` `\"`. `DMS$` makes a string."),
  EXP: F("EXP 式", "e の累乗", "e to the power"),
  FACT: F("FACT 式", "階乗", "Factorial", "0〜69 の整数。", "An integer from 0 to 69."),
  FIX: F("FIX 式", "小数部を捨てる（0 の方へ）", "Drop the fraction (toward 0)", "`FIX -2.7` は -2（`INT` は -3）。", "`FIX -2.7` is -2 (`INT` gives -3)."),
  HCS: F("HCS 式", "双曲線余弦", "Hyperbolic cosine"),
  HSN: F("HSN 式", "双曲線正弦", "Hyperbolic sine"),
  HTN: F("HTN 式", "双曲線正接", "Hyperbolic tangent"),
  INT: F("INT 式", "式を超えない最大の整数", "The largest integer not above it", "`INT -2.7` は -3（`FIX` は -2）。", "`INT -2.7` is -3 (`FIX` gives -2)."),
  LN: F("LN 式", "自然対数", "Natural logarithm", "0 より大きい数。", "More than 0."),
  LOG: F("LOG 式", "常用対数", "Common logarithm", "0 より大きい数。", "More than 0."),
  MDF: F("MDF 式", "表示の形に合わせて丸める関数と思われる", "Seems to round to the display format", "ユーザーガイドに説明がなく、細かい動きは確かめていない。", "Not in the user's guide; the details are not checked."),
  // The PC-E220 only (not on the PC-E200 or the PC-G850): tried in the emulator on the PC-E220 ROM (2026-12-02).
  ROT: O("式 ROT 式", "x ROT n は x の n 乗根", "x ROT n is the n-th root of x", "`16 ROT 4` は 2、`-8 ROT 3` は -2、`4 ROT -2` は 0.5。n が 0 なら `ERROR 21`。`*` `/` `+` `-` より先に計算する（`2+27 ROT 3` は 5）。", "`16 ROT 4` is 2, `-8 ROT 3` is -2, `4 ROT -2` is 0.5. `ERROR 21` when n is 0. Worked out before `*` `/` `+` `-` (`2+27 ROT 3` is 5).", { only: ["E220"] }),
  MOD: O("式 MOD 式", "割り算の余り", "Remainder", "余りの符号は割られる数と同じ。小数は整数にしてから計算する。整数の商は `\\`。", "The sign is that of the number divided. Fractions are made integers first. `\\` gives the integer quotient."),
  NCR: F("NCR (式, 式)", "組合せ nCr", "Combinations nCr", "0 ≤ r ≤ n の整数。", "Integers with 0 ≤ r ≤ n."),
  NPR: F("NPR (式, 式)", "順列 nPr", "Permutations nPr", "0 ≤ r ≤ n の整数。", "Integers with 0 ≤ r ≤ n."),
  PI: F("PI", "円周率", "Pi"),
  POL: F("POL (式, 式)", "直交座標を極座標に変える", "Rectangular to polar", "距離が固定変数 Y、角度が Z に入る（値は Y と同じ）。", "The distance goes in Y, the angle in Z (the value is Y)."),
  RCP: F("RCP 式", "逆数", "Reciprocal", "0 は `ERROR 21`。", "0 is `ERROR 21`."),
  REC: F("REC (式, 式)", "極座標を直交座標に変える", "Polar to rectangular", "x が固定変数 Y、y が Z に入る（値は Y と同じ）。", "x goes in Y, y in Z (the value is Y)."),
  RND: F("RND 式", "乱数", "Random number", "1 未満なら 0 と 1 の間の小数、1 以上なら 1〜式（切り上げ）の整数。", "Less than 1: a fraction between 0 and 1. 1 or more: an integer from 1 to it (rounded up)."),
  SGN: F("SGN 式", "符号（1、0、-1）", "Sign (1, 0, -1)"),
  SIN: F("SIN 式", "正弦", "Sine", ANGLE_JA, ANGLE_EN),
  SQR: F("SQR 式", "平方根", "Square root", "0 以上。", "0 or more."),
  SQU: F("SQU 式", "2 乗", "Square"),
  TAN: F("TAN 式", "正接", "Tangent", ANGLE_JA, ANGLE_EN),
  TEN: F("TEN 式", "10 の累乗", "10 to the power"),
  AND: O("式 AND 式", "論理積", "And", BITS_JA, BITS_EN),
  OR: O("式 OR 式", "論理和", "Or", BITS_JA, BITS_EN),
  XOR: O("式 XOR 式", "排他的論理和", "Exclusive or", BITS_JA, BITS_EN),
  NOT: O("NOT 式", "否定（ビットの反転）", "Not (inverts the bits)", BITS_JA, BITS_EN),
  // Functions: strings
  ASC: F("ASC 文字列", "先頭の文字のコード", "Code of the first character", "空の文字列は 0。", "0 for an empty string."),
  "CHR$": F("CHR$ 式", "コードの文字", "The character of a code", "0〜255。", "0 to 255."),
  "HEX$": F("HEX$ 式", "16 進の文字列にする", "A hexadecimal string", "先頭に `&` は付かない。小数部は捨てる。負の数は 10 桁の 2 の補数。", "No `&` in front. The fraction is dropped. Negative numbers come as 10-digit two's complement."),
  "LEFT$": F("LEFT$ (文字列, 文字数)", "左から取り出す", "Characters from the left", "文字数 0〜255。", "Count 0 to 255."),
  "MID$": F("MID$ (文字列, 位置, 文字数)", "途中から取り出す", "Characters from the middle", "位置は 1 から。3 つ目の引数は省けない。", "Counts from 1. The third argument cannot be left out."),
  "RIGHT$": F("RIGHT$ (文字列, 文字数)", "右から取り出す", "Characters from the right", "文字数 0〜255。", "Count 0 to 255."),
  LEN: F("LEN 文字列", "文字数", "Number of characters"),
  "STR$": F("STR$ 式", "数を文字列にする", "A number as a string", "前に空白は付かない。", "No space in front."),
  VAL: F("VAL 文字列", "文字列を数にする", "A string as a number", "`&H` の 16 進も読む。読めない文字の手前まで（最初から読めなければ 0）。", "Takes `&H` hexadecimal too, up to a character it cannot read (0 if none)."),
  "DMS$": F("DMS$ 式", "度を度分秒の文字列にする", "Degrees as a degrees, minutes, seconds string", "`°` は文字コード 223（`&HDF`）。", "`°` is the character 223 (`&HDF`)."),
  VDEG: F("VDEG 文字列", "度分秒の文字列を度にする", "A degrees, minutes, seconds string to degrees", "`DMS$` の逆。`°` は `CHR$ &HDF`。", "The reverse of `DMS$`. `°` is `CHR$ &HDF`."),
  // Functions: the machine
  FRE: F("FRE", "空いているメモリのバイト数", "Free bytes of memory", "引数は付けない（`FRE 0` は `ERROR 10`）。", "No argument (`FRE 0` is `ERROR 10`).")
};

/** Keywords of the ROM's dictionary with nothing known to say about them. */
export const UNKNOWN: ReadonlySet<string> = new Set();

// The keywords written with "#" right after them, as in "PRINT#2,A".
const WITH_HASH: ReadonlySet<string> = new Set(["PRINT", "INPUT", "LNINPUT", "CLOSE", "CALL", "AS"]);

/** The keyword of a word in a program: "input#" is INPUT, "BLOAD?" is BLOAD, "CLOAD?" is CLOAD. */
export function keywordOf(word: string): string | undefined {
  const w = word.toUpperCase();
  if (Object.hasOwn(BASIC_HELP, w)) return w;
  const bare = w.slice(0, -1);
  return (w.endsWith("#") && WITH_HASH.has(bare)) || (w.endsWith("?") && (bare === "BLOAD" || bare === "CLOAD")) ? bare : undefined;
}

/** A keyword's explanation as Markdown, after its forms. */
export function notes(help: BasicHelp): string {
  const parts = [L(help.ja, help.en) + (/[。.]$/.test(L(help.ja, help.en)) ? "" : L("。", "."))];
  const note = L(help.noteJa ?? "", help.noteEn ?? "");
  if (note) parts.push(note);
  if (help.directOnly) parts.push(L("直接入力だけで使う（プログラムの中では `ERROR 12`）。", "Typed directly only (`ERROR 12` in a program)."));
  if (help.lacking?.length) {
    const names = help.lacking.map(m => `PC-${m}`);
    parts.push(L(`${names.join("、")} にはない（PC-G850、PC-G850V、PC-G850VS にはある）。`, `Not on the ${names.join(" or ")} (the PC-G850, PC-G850V and PC-G850VS have it).`));
  }
  if (help.only?.length) {
    const names = help.only.map(m => `PC-${m}`);
    parts.push(L(`${names.join("、")} にある（PC-G850、PC-G850V、PC-G850VS にはない）。中間コードは、使う ROM のキーワードの表で作る。`, `On the ${names.join(", ")} only (not on the PC-G850, PC-G850V or PC-G850VS). Its code is taken from the keyword table of the ROM in use.`));
  }
  return parts.join("\n\n");
}
