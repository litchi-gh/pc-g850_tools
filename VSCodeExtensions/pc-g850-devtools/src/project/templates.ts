// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/project/templates.ts (2026-12-01) and made over for the PC-G850 (Z80).
// What "new program" starts from. The machine code goes at 0100h, the start of the machine-code
// area that the monitor's USER reserves, and BASIC calls it with CALL &H100. The sources are
// assembled and tried in the emulator by the tests (src/test/project.test.ts).
import { L } from "../l10n";
import { ramDiskName } from "../c/builtin";
import { encodeLcd, HEIGHT, WIDTH } from "../lcd/lcdFile";
import { encodeSpr } from "../lcd/sprFile";

export type TemplateId = "minimal" | "text" | "routine" | "screen" | "game" | "basic" | "c" | "cbuiltin";
export interface TemplateFile { readonly name: string; readonly content: string | Uint8Array }
export interface Template { readonly id: TemplateId; readonly icon: string; readonly label: string; readonly detail: string; files(name: string): TemplateFile[] }

// Names Windows keeps for devices.
const RESERVED = /^(?:CON|PRN|AUX|NUL|COM\d|LPT\d)$/i;

/** Whether a name can be used for the files of a new program: up to 8 letters, digits and _, a letter first. */
export function isProgramName(name: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_]{0,7}$/.test(name) && !RESERVED.test(name);
}

const orgLine = (): string => L(
  "        ORG     0100H           ; 置く番地: 機械語エリア（モニタの USER で確保する）の始め",
  "        ORG     0100H           ; Where it goes: the start of the machine-code area (the monitor's USER reserves it)");

const minimal = (name: string): string => `; ${name}
; ${L("BASIC から CALL &H100 で呼ぶ（先にモニタの USER で機械語エリアを確保する）。", "Called from BASIC with CALL &H100 (reserve the machine-code area with the monitor's USER first).")}
        INCLUDE "g850.inc"      ; ${L("ROM の呼び出し口の名前（PRINT、GETCHR など）", "Names of the ROM's entries (PRINT, GETCHR ...)")}
${orgLine()}

START:  RET                     ; ${L("BASIC（CALL &H100）やモニタ（G0100）に戻る", "Back to BASIC (CALL &H100) or the monitor (G0100)")}
        END
`;

const text = (name: string): string => `; ${name}: ${L("文字を表示する", "shows a line of text")}
; ${L("RUN モードで CLS のあと CALL &H100。3 行目に出る（0 行目は CALL の行、1 行目は戻った後の > が使う）。", "In RUN mode, CLS and then CALL &H100. It shows on row 3 (row 0 has the CALL, row 1 the > after it).")}
        INCLUDE "g850.inc"      ; ${L("ROM の呼び出し口の名前", "Names of the ROM's entries")}
${orgLine()}

START:  LD      HL,MSG          ; ${L("文字列の番地", "The text")}
        LD      B,MSGEND-MSG    ; ${L("文字数", "Its length")}
        LD      D,3             ; ${L("行（0〜5）", "Row (0-5)")}
        LD      E,0             ; ${L("桁（0〜23）", "Column (0-23)")}
        CALL    PRINT           ; ${L("ROM: 文字列を表示する（BFF1h）", "ROM: show a string (BFF1h)")}
        RET                     ; ${L("BASIC に戻る", "Back to BASIC")}

MSG:    DB      "HELLO, G850!"
MSGEND:
        END
`;

const routine = (name: string): string => `; ${name}: ${L("BASIC から呼ぶルーチン", "a routine for BASIC")}
; ${L("2 つの数（0〜65535）を掛けて、32 ビットの積を返す。", "Multiplies two numbers (0-65535) and gives the product in 32 bits.")}
; ${L(`値は決まった番地で受け渡す。${name}.bas が POKE で置き、CALL &H100 で呼び、PEEK で読む。`, `The values are passed at fixed addresses: ${name}.bas POKEs them, calls CALL &H100 and PEEKs the result.`)}
${orgLine()}

        JR      START           ; ${L("受け渡しの場所を飛び越す", "Jump over the values")}
NUMA:   DW      0               ; ${L("0102h: 1 つ目の数（下位が先）", "0102h: the first number (low byte first)")}
NUMB:   DW      0               ; ${L("0104h: 2 つ目の数", "0104h: the second number")}
RESULT: DW      0,0             ; ${L("0106h: 積（4 バイト、下位が先）", "0106h: the product (4 bytes, low byte first)")}

START:  LD      BC,(NUMA)
        LD      DE,(NUMB)
        CALL    MUL16           ; DE:HL = BC × DE
        LD      (RESULT),HL
        LD      (RESULT+2),DE
        RET                     ; ${L("BASIC に戻る", "Back to BASIC")}

; ${L("DE:HL = BC × DE（符号なし）。DE を上のビットから 1 つずつ押し出し、1 なら BC を足す。", "DE:HL = BC x DE (unsigned). The bits of DE are pushed out from the top; for each 1, BC is added.")}
; ${L("壊すもの: AF", "Changes: AF")}
MUL16:  LD      HL,0
        LD      A,16
MUL16A: ADD     HL,HL           ; ${L("DE:HL を 1 ビット左へ", "DE:HL one bit left")}
        RL      E
        RL      D
        JR      NC,MUL16B
        ADD     HL,BC
        JR      NC,MUL16B
        INC     DE              ; ${L("繰り上がり", "The carry")}
MUL16B: DEC     A
        JR      NZ,MUL16A
        RET
        END
`;

const routineBasic = (name: string): string => `10 REM ${name.toUpperCase()}: CALLS THE MACHINE CODE OF ${name.toUpperCase()}.ASM AT &H100
20 IF PEEK &H7FFE+256*PEEK &H7FFF<&H200 THEN PRINT "USER?":END
30 INPUT "A=";A
40 INPUT "B=";B
50 POKE &H102,A-256*INT (A/256),INT (A/256)
60 POKE &H104,B-256*INT (B/256),INT (B/256)
70 CALL &H100
80 PRINT PEEK &H106+256*PEEK &H107+65536*PEEK &H108+16777216*PEEK &H109
90 END
`;

const screen = (name: string): string => `; ${name}: ${L("絵を表示する", "shows a picture")}
; ${L(`${name}.lcd（144×48 ドット、864 バイト）を画面に出し、キーを押すと BASIC に戻る。`, `Shows ${name}.lcd (144 x 48 dots, 864 bytes) and goes back to BASIC when a key is pressed.`)}
; ${L(".lcd は 6 行 × 144 バイトで、1 バイトが縦 8 ドット（ビット 0 が上）。WRPSTR がそのまま書ける。", "A .lcd has 6 rows of 144 bytes, a byte 8 dots down (bit 0 at the top): WRPSTR writes it as it is.")}
        INCLUDE "g850.inc"      ; ${L("ROM の呼び出し口の名前", "Names of the ROM's entries")}
${orgLine()}

START:  LD      HL,PICTURE
        LD      D,0             ; ${L("行 0 から", "From row 0")}
DRAW:   LD      B,144           ; ${L("1 行は 144 バイト", "A row has 144 bytes")}
        LD      E,0             ; ${L("左端から", "From the left")}
        PUSH    DE
        CALL    WRPSTR          ; ${L("ROM: HL からの B バイトを D 行 E 桁から液晶へ（BFD0h）", "ROM: B bytes from HL to the LCD at row D, column E (BFD0h)")}
        POP     DE
        INC     HL              ; ${L("HL は行の最後のバイトを指している", "HL is at the last byte of the row")}
        INC     D
        LD      A,D
        CP      6
        JR      NZ,DRAW
UP1:    CALL    INKEY           ; ${L("ROM: 押されているキー（BE53h）。ENTER が離されるまで待つ", "ROM: the key held (BE53h). Wait for ENTER to be let go")}
        JR      C,UP1
KEY:    CALL    INKEY           ; ${L("キーを待つ", "Wait for a key")}
        JR      NC,KEY
UP2:    CALL    INKEY           ; ${L("離されるまで待ってから戻る（BREAK が BASIC に残らないように）", "Wait for it to be let go (so that a BREAK does not reach BASIC)")}
        JR      C,UP2
        RET

PICTURE: INCBIN "${name}.lcd"
        END
`;

const game = (name: string): string => `; ${name}: ${L("キャラクタを動かすゲーム", "a game with sprites")}
; ${L("矢印キーで顔を動かして星を取る。右上が点数。BREAK（ON）で BASIC に戻る。", "Move the face with the arrow keys and take the stars. The score is at the top right. BREAK (ON) goes back to BASIC.")}
; ${L(`背景は ${name}.lcd、顔は ${name}p.spr、星は ${name}s.spr（拡張機能のドット絵エディタで描ける）。`, `The background is ${name}.lcd, the face ${name}p.spr, the star ${name}s.spr (the dot editor of the extension draws them).`)}
; ${L("仮想画面（screen.inc）に背景、星、顔の順に描いて、1 コマごとに液晶へ送る。", "Each frame draws the background, the star and the face on the virtual screen (screen.inc) and sends it to the LCD.")}
; ${L("機械語エリアは 0BD0h くらいまで使う（モニタで USER0BFF など）。", "It uses the machine-code area up to about 0BD0h (USER0BFF in the monitor, for one).")}
        INCLUDE "g850.inc"      ; ${L("ROM の呼び出し口の名前（PRINT、YLINES など）", "Names of the ROM's entries (PRINT, YLINES ...)")}
        INCLUDE "hardware.inc"  ; ${L("ポートの名前（game.inc が使う）", "Names of the ports (game.inc uses them)")}
${orgLine()}

MAXX    EQU     WIDTH-8         ; ${L("顔と星の左上の x の最大（144 - 8）", "The largest x of the face and the star (144 - 8)")}
MAXY    EQU     40              ; ${L("y の最大（48 - 8）", "The largest y (48 - 8)")}
WIDTH   EQU     144
STEP    EQU     2               ; ${L("1 コマに動くドット数", "Dots a frame")}

START:  CALL    game_start      ; ${L("割り込みを止め、CALL を打った RETURN が離されるまで待つ", "Interrupts off; waits until the RETURN of the CALL is let go")}
        LD      A,68            ; ${L("顔を真ん中に", "The face in the middle")}
        LD      (FACEX),A
        LD      A,20
        LD      (FACEY),A
        XOR     A
        LD      (SCORE),A
        CALL    NEWSTAR
LOOP:   CALL    pad_read        ; ${L("A = 押されているキー", "A = the keys held")}
        AND     PAD_BREAK
        JR      NZ,QUIT
        CALL    MOVE
        CALL    CATCH
        CALL    DRAW
        CALL    TICK
        JR      LOOP
QUIT:   JP      game_end        ; ${L("音を止め、キーが全部離されてから、画面を消して BASIC に戻る", "Sound off; when every key is let go, clears the screen and goes back to BASIC")}

; ${L("押されている矢印キーの向きに顔を動かす。画面の端で止まる。", "Moves the face the way of the arrow keys held, up to the edges.")}
MOVE:   LD      HL,FACEX
        LD      A,(pad_now)
        LD      C,A
        BIT     0,C             ; PAD_LEFT
        JR      Z,MOVE1
        LD      A,(HL)
        SUB     STEP
        JR      C,MOVE1
        LD      (HL),A
MOVE1:  BIT     1,C             ; PAD_RIGHT
        JR      Z,MOVE2
        LD      A,(HL)
        ADD     A,STEP
        CP      MAXX+1
        JR      NC,MOVE2
        LD      (HL),A
MOVE2:  LD      HL,FACEY
        BIT     2,C             ; PAD_UP
        JR      Z,MOVE3
        LD      A,(HL)
        SUB     STEP
        JR      C,MOVE3
        LD      (HL),A
MOVE3:  BIT     3,C             ; PAD_DOWN
        RET     Z
        LD      A,(HL)
        ADD     A,STEP
        CP      MAXY+1
        RET     NC
        LD      (HL),A
        RET

; ${L("顔が星に重なったら、点数を 1 増やして星を別の所へ。", "When the face is over the star: one more point, and the star goes elsewhere.")}
CATCH:  LD      A,(FACEX)
        LD      HL,STARX
        SUB     (HL)
        JR      NC,CATCH1
        NEG
CATCH1: CP      6               ; ${L("横の差が 6 未満", "Less than 6 apart across")}
        RET     NC
        LD      A,(FACEY)
        LD      HL,STARY
        SUB     (HL)
        JR      NC,CATCH2
        NEG
CATCH2: CP      6               ; ${L("縦の差が 6 未満", "and down")}
        RET     NC
        LD      HL,SCORE
        INC     (HL)
        CALL    SOUND
; ${L("星を乱数の場所に置く。", "Puts the star at a random place.")}
NEWSTAR: LD     C,MAXX+1
        CALL    random_below    ; ${L("A = 0〜MAXX（random.inc）", "A = 0-MAXX (random.inc)")}
        LD      (STARX),A
        LD      C,MAXY+1
        CALL    random_below
        LD      (STARY),A
        RET

; ${L("背景、星、顔を描いて液晶へ送り、点数を出す。", "Draws the background, the star and the face, sends them to the LCD, and shows the score.")}
DRAW:   LD      HL,FIELD
        CALL    screen_load
        LD      IX,STARSPR
        XOR     A               ; ${L("コマ 0", "Frame 0")}
        LD      HL,(STARX)      ; ${L("L = x、H = y", "L = x, H = y")}
        LD      B,L
        LD      C,H
        CALL    sprite_draw
        LD      IX,FACESPR
        LD      A,(COUNT)       ; ${L("8 コマごとに顔の絵を変える", "The face changes every 8 frames")}
        RRCA
        RRCA
        RRCA
        AND     01H
        LD      HL,(FACEX)
        LD      B,L
        LD      C,H
        CALL    sprite_draw
        CALL    screen_show
        LD      A,(SCORE)       ; ${L("点数を 3 桁で 0 行 21 桁に", "The score in 3 digits at row 0, column 21")}
        LD      HL,DIGITS
        LD      B,100
        CALL    DIGIT
        LD      B,10
        CALL    DIGIT
        ADD     A,'0'
        LD      (HL),A
        LD      HL,DIGITS
        LD      B,3
        LD      D,0
        LD      E,21
        JP      PRINT           ; ${L("ROM: 文字列を表示する（YLINES を見るので仮想画面と同じ所に出る）", "ROM: show a string (it minds YLINES, as screen_show does)")}

; ${L("A の B の位の数字を (HL) に置き、HL を進める。A は残り。", "Puts the digit of A for B at (HL) and moves HL on. A keeps the rest.")}
DIGIT:  LD      C,'0'
DIGIT1: CP      B
        JR      C,DIGIT2
        SUB     B
        INC     C
        JR      DIGIT1
DIGIT2: LD      (HL),C
        INC     HL
        RET

; ${L("1 コマの残りを待つ（約 30 ミリ秒）。COUNT を進める。", "Waits for the rest of the frame (about 30 ms). Counts the frames.")}
TICK:   LD      HL,COUNT
        INC     (HL)
        LD      A,3
        JP      game_wait       ; ${L("game.inc: 3 × 約 10 ミリ秒", "game.inc: 3 x about 10 ms")}

; ${L("短い音（game.inc の sound_tone）。壊すもの: AF、BC、DE", "A short sound (sound_tone of game.inc). Changes: AF, BC, DE")}
SOUND:  LD      HL,20           ; ${L("半周期の長さ", "Half a wave")}
        LD      DE,60           ; ${L("波の数", "Waves")}
        JP      sound_tone

FACEX:  DB      0               ; ${L("顔の x、y（この順に並べる）", "The face's x and y (in this order)")}
FACEY:  DB      0
STARX:  DB      0               ; ${L("星の x、y", "The star's x and y")}
STARY:  DB      0
SCORE:  DB      0
COUNT:  DB      0
DIGITS: DB      "000"

        INCLUDE "screen.inc"    ; ${L("仮想画面（拡張機能の inc フォルダにある）", "The virtual screen (in the extension's inc folder)")}
        INCLUDE "sprite.inc"    ; ${L(".spr を描く", "Draws .spr")}
        INCLUDE "pad.inc"       ; ${L("キー", "The keys")}
        INCLUDE "game.inc"      ; ${L("始まりと終わり、時間待ち、音", "Start and end, waiting, sound")}
        INCLUDE "random.inc"    ; ${L("乱数", "Random numbers")}

FIELD:  INCBIN  "${name}.lcd"
FACESPR: INCBIN "${name}p.spr"
STARSPR: INCBIN "${name}s.spr"
screen: DS      864             ; ${L("仮想画面", "The virtual screen")}
        END
`;

// C, built with z88dk's zcc (not in the extension): code from 0200h, the stack below it (pcG850.c.options).
const cProgram = (name: string): string => `/* ${name}: ${L("C で書くプログラム（z88dk の zcc +g800 でビルドする）", "a program in C (built with z88dk's zcc +g800)")}
   ${L("F5 でビルドしてエミュレータで動かし、C の行で止めて変数を見られる。", "F5 builds it, runs it in the emulator, and can stop on its lines and show its variables.")}
   ${L("機械語は 0200h から、スタックはその下の 0100h〜01FFh（設定 pcG850.c.options）。", "The code goes from 0200h, the stack below it at 0100h-01FFh (setting pcG850.c.options).")}
   ${L("実機では、モニタの USER で機械語エリアを確保してから、BASIC の CALL &H200 で呼ぶ。", "On the machine, reserve the machine-code area with the monitor's USER, then call it with BASIC's CALL &H200.")} */
#include <stdio.h>

int total;              /* ${L("大域変数: 変数のビューの「グローバル」に出る", "A global: shown under Globals in the Variables view")} */

/* ${L("1 から n までを足す", "Adds 1 to n")} */
int sum(int n)
{
    int i, s = 0;
    for (i = 1; i <= n; i++) {
        s += i;
    }
    return s;
}

int main(void)
{
    total = sum(10);
    printf("SUM=%d\\n", total);
    return 0;           /* ${L("BASIC（CALL &H200）に戻る", "Back to BASIC (CALL &H200)")} */
}
`;

const basic = (name: string): string => `10 REM *** ${name.toUpperCase()}: GUESS THE NUMBER ***
20 RANDOMIZE
30 N=RND 99:T=0
40 CLS:PRINT "GUESS 1-99"
50 INPUT "NUMBER?";G
60 T=T+1
70 IF G<N THEN PRINT "TOO SMALL":GOTO 50
80 IF G>N THEN PRINT "TOO BIG":GOTO 50
90 PRINT "RIGHT! TRIES";T
100 BEEP 2
110 END
`;

function drawn(...frames: string[][]): Uint8Array {
  const width = frames[0][0].length, height = frames[0].length;
  return encodeSpr({ width, height, mask: true, frames: frames.map(f => Uint8Array.from(f.join(""), c => (c === "#" ? 1 : c === "o" ? 2 : 0))) });
}
const FACE = (): Uint8Array => drawn(
  ["..####..", ".#oooo#.", "#o#oo#o#", "#oooooo#", "#o#oo#o#", "#oo##oo#", ".#oooo#.", "..####.."],
  ["..####..", ".#oooo#.", "#o#oo#o#", "#oooooo#", "#o####o#", "#o####o#", ".#o##o#.", "..####.."]);
const STAR = (): Uint8Array => drawn(
  ["...#....", "...#....", ".#.#.#..", "..###...", "#######.", "..###...", ".#.#.#..", "...#...."]);

/** A field: dots of grass at the bottom and a few stars in the sky, for the sprites to go over. */
export function fieldPicture(): Uint8Array {
  const dots = new Uint8Array(WIDTH * HEIGHT);
  for (let x = 0; x < WIDTH; x++) {
    dots[(HEIGHT - 1) * WIDTH + x] = 1;
    if (x % 6 === 2 || x % 11 === 5) dots[(HEIGHT - 2) * WIDTH + x] = 1;
    if (x % 11 === 5) dots[(HEIGHT - 3) * WIDTH + x] = 1;
  }
  for (let i = 0; i < 30; i++) dots[(10 + (i * 7) % 30) * WIDTH + (i * 53) % 120] = 1;
  return encodeLcd(dots);
}

// Big letters for the picture of the screen template: 5 x 7 dots each.
const LETTERS: Readonly<Record<string, readonly string[]>> = {
  G: [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".###."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "0": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."]
};

/** A frame round the screen with G850 in big letters. */
export function framePicture(): Uint8Array {
  const dots = new Uint8Array(WIDTH * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) if (x === 0 || y === 0 || x === WIDTH - 1 || y === HEIGHT - 1) dots[y * WIDTH + x] = 1;
  const scale = 3, left = 37;
  [..."G850"].forEach((c, n) => LETTERS[c].forEach((line, v) => [...line].forEach((d, u) => {
    if (d !== "#") return;
    for (let i = 0; i < scale * scale; i++) dots[(14 + v * scale + Math.floor(i / scale)) * WIDTH + left + n * 6 * scale + u * scale + (i % scale)] = 1;
  })));
  return encodeLcd(dots);
}

// A program of the built-in C (the machine's own compiler): the file goes into TEXT, the one it #includes onto the
// RAM disk under the same name (src/emu/builtinC.ts). No line numbers: they are put on as SIO puts them. Comments go
// into the machine too, so they are in ASCII (the machine has no kanji or hiragana).
// The name of the file is not written in it: it may have characters the machine lacks.
const cBuiltin = (header: string): string => `/* A program for the built-in C (the C menu's G runs it).
   Run in the emulator, this file goes into TEXT and ${header} onto the RAM disk.
   IntelliSense of VS Code: the PC-G850 command pcG850.setupCIntelliSense. */
#include "${header}"

main()
{
    int i;
    clrscr();
    printf("${L("ﾆｼﾞｮｳ ﾉ ﾋｮｳ", "SQUARES")}\\n");
    for (i = 1; i <= 4; i++)
        printf("%d*%d=%d\\n", i, i, square(i));
    printf("PRESS A KEY");
    getch();
}
`;

const cBuiltinHeader = (header: string): string => `/* ${header}: on the RAM disk under this name */
int square(int n)
{
    return n * n;
}
`;

/** The header's name: the program's, as a file name of the machine can be (8 characters of its own). */
function builtinHeaderName(name: string): string {
  return `${[...name].filter(c => ramDiskName(c) !== undefined).slice(0, 8).join("") || "lib"}.h`;
}

export function templates(): Template[] {
  return [
    { id: "basic", icon: "list-selection", label: L("BASIC のプログラム", "BASIC program"), detail: L("数当て。INPUT、RND、IF、GOTO", "Guess the number: INPUT, RND, IF, GOTO"), files: n => [{ name: `${n}.bas`, content: basic(n) }] },
    { id: "c", icon: "symbol-method", label: L("C のプログラム", "C program"), detail: L("z88dk の zcc でビルドする C。関数、大域変数、printf（z88dk は別に入れる）", "C built with z88dk's zcc: a function, a global, printf (z88dk is installed apart)"), files: n => [{ name: `${n}.c`, content: cProgram(n) }] },
    { id: "cbuiltin", icon: "symbol-method", label: L("本体の C のプログラム", "Built-in C program"), detail: L("本体内蔵の C で動かす C。#include \"…\" のファイルは RAM ディスクに置く（z88dk は要らない）", "C for the machine's own compiler; the file it #includes goes on the RAM disk (no z88dk needed)"), files: n => [{ name: `${n}.c`, content: cBuiltin(builtinHeaderName(n)) }, { name: builtinHeaderName(n), content: cBuiltinHeader(builtinHeaderName(n)) }] },
    { id: "game", icon: "game", label: L("キャラクタを動かすゲーム", "Game with sprites"), detail: L("背景（.lcd）、キャラクタ（.spr）、キー、当たり判定、点数、音。screen.inc、sprite.inc、pad.inc、game.inc、random.inc を使う", "A background (.lcd), sprites (.spr), keys, collisions, a score, sound, with screen.inc, sprite.inc, pad.inc, game.inc and random.inc"), files: n => [{ name: `${n}.asm`, content: game(n) }, { name: `${n}.lcd`, content: fieldPicture() }, { name: `${n}p.spr`, content: FACE() }, { name: `${n}s.spr`, content: STAR() }] },
    { id: "screen", icon: "device-mobile", label: L("絵を表示する", "Picture"), detail: L("絵（.lcd）を ROM の WRPSTR で画面に出し、キーを待つ", "Shows a picture (.lcd) with the ROM's WRPSTR and waits for a key"), files: n => [{ name: `${n}.asm`, content: screen(n) }, { name: `${n}.lcd`, content: framePicture() }] },
    { id: "routine", icon: "beaker", label: L("BASIC から呼ぶルーチン", "Routine for BASIC"), detail: L("POKE / PEEK で値を受け渡す機械語と、それを CALL &H100 で呼ぶ BASIC", "Machine code that takes values by POKE and PEEK, and BASIC that calls it with CALL &H100"), files: n => [{ name: `${n}.asm`, content: routine(n) }, { name: `${n}.bas`, content: routineBasic(n) }] },
    { id: "text", icon: "symbol-string", label: L("文字を表示", "Text"), detail: L("ROM の PRINT で 1 行表示する", "Shows a line with the ROM's PRINT"), files: n => [{ name: `${n}.asm`, content: text(n) }] },
    { id: "minimal", icon: "file-code", label: L("最小", "Minimal"), detail: L("BASIC へ戻るだけの機械語", "Machine code that only returns to BASIC"), files: n => [{ name: `${n}.asm`, content: minimal(n) }] }
  ];
}
