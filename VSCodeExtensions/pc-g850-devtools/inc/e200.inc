; e200.inc: PC-E200 / E220 の ROM の呼び出し口、ワークエリア、I/O ポート、液晶の命令の名前です（EQU だけ）
;
; 使い方:  INCLUDE "e200.inc"   （g850.inc と hardware.inc の代わりに使う。一緒には INCLUDE しない）
;
;           INCLUDE "e200.inc"
;           ORG   0100H
;           LD    HL,msg
;           LD    B,5
;           LD    DE,0000H          ; D = 行（0〜3）、E = 桁（0〜23）
;           CALL  PRINT
;           RET
;   msg:    DB    "HELLO"
;
; - PC-E200 の ROM（5 頁）と PC-E220 の ROM（8 頁）を読み、エミュレータ（pokecom-g850 と g850dbg）で
;   呼んで確かめた名前だけを入れました。確かめ方は docs/design/10_EXTENSION_INCLUDE_FILES.md §10.12 と、
;   拡張のテスト「include files」の「e200.inc and g815.inc」にあります。
; - 呼び出し口の表（頁 0 の BC00h〜BFFFh）は PC-G850 と同じ並びで、同じ番地・同じ働きのものは
;   g850.inc と同じ名前です。行き先の番地は G850 と違います（表を通して呼べば気にしなくてよい）。
; - 液晶は 24 桁 × 4 行の字の升（1 字 5 × 7 点）で、PC-G850 の 144 × 48 点の液晶とは命令も並びも違います。
;   液晶の命令（ポート 58h）は PC-G850 のもの（ポート 40h）と違うので、hardware.inc は使えません。
; - 「入」は呼ぶときに入れておくもの、「出」は戻ったときの値です。

;=====================================================================
; 1. ROM の呼び出し口（頁 0 の BC00h〜BFFFh）
;=====================================================================

; 文字と画面
PUTCHRX      EQU $BE5F  ; 1 文字表示（文字コード 10h からをフォントで出す）
                        ;   入 A = 文字、D = 行（0〜3）、E = 桁（0〜23）
PUTCHR       EQU $BE62  ; 1 文字表示（20h 未満と F8h 以上は空白）。カーソルは動かない
                        ;   入 A = 文字、D = 行（0〜3）、E = 桁（0〜23）
                        ;   出 無し。DE は残る
PRINT        EQU $BFF1  ; 文字列を表示。右端で次の行へ、右下を越えると 1 行スクロール
                        ;   入 HL = 文字列、B = 文字数（0 で 256）、D = 行、E = 桁
                        ;   出 HL = 最後の文字の番地、DE = 最後の文字の位置
PUTCHRS      EQU $BFEE  ; 同じ文字を B 個表示（下の端で止まる）。A = 20h、B = 96、DE = 0 で画面を消す
                        ;   入 A = 文字、B = 個数、D = 行、E = 桁
SCROLL       EQU $BFEB  ; 画面を 1 行上へスクロール（YLINES を 1 増やし、下の行を消す）
CLSPROMPT    EQU $BFE2  ; 画面を消し、左上に > を出す（BASIC の画面に戻るとき）
WRPSTR       EQU $BFD0  ; 点の並び（1 バイトが縦 8 点の 1 列。1 字 5 列）を液晶へ書く
                        ;   入 HL = 並び、B = バイト数、D = 行（0〜3）、E = 桁（確かめたのは左の桁 3）
LDPSTR       EQU $BD00  ; 液晶から点の並びを読む（WRPSTR の逆）
                        ;   入 HL = 置く場所、B = バイト数、D = 行（0〜3）、E = 桁（確かめたのは桁 1 と 3）
                        ;   エミュレータでは桁 0 から読むと 0 ばかりになる（エミュレータの空読みの作りによる。実機は未確認）
LCDINIT      EQU $BFD6  ; 液晶を初期化する（画面を消し、表示開始ラインを 0 にして表示を点ける）
LCDSTART     EQU $BFD3  ; YLINES から表示開始ラインを出し、表示を点ける
INDDRAW      EQU $BFE8  ; インジケータ（RUN、CAPS など）を 7901h からのビットで描き直す

; キー
GETCHR       EQU $BCFD  ; キーを待って読む（キーコード。keycode.inc の KEY_ の名前）
                        ;   出 A = キーコード
GETKEY       EQU $BFCD  ; キーを待って読む（キーコード）。自動電源オフも扱う
                        ;   出 A = キーコード
INKEY        EQU $BE53  ; キーを 1 回調べる（待たない）
                        ;   出 キーがあれば キャリー = 1、A = キーコード。無ければ キャリー = 0、A = 0
KEYSCAN      EQU $BFFA  ; キーを 1 回走査する（INKEY の下の処理）
                        ;   出 A = キーコード（無ければ 0）
KEY2CHR      EQU $BE56  ; キーコードを文字のコードに直す
                        ;   入 A = キーコード
                        ;   出 A = 文字（KEY_A は 41h など）
BRKCHK       EQU $BFB5  ; ON（BREAK）キーを調べる
                        ;   出 押されていれば Z = 0

;=====================================================================
; 2. 頁 0 の内部のルーチン
;=====================================================================

FARCALL      EQU $9249  ; 頁をまたぐ呼び出し。CALL の直後に頁（1 バイト）と番地（2 バイト）を置く。
                        ;   その 6 バイトを含むルーチンを CALL して使う（g850.inc の 4 の部の見出しと同じ）

;=====================================================================
; 3. ワークエリア（RAM）
;=====================================================================

FIXVAR       EQU $7800  ; 変数 A〜Z。1 個 8 バイトで、7800h が Z、78C8h が A
CURPAGE      EQU $7900  ; 今 C000h に見えている頁の番号（FARCALL が書く）
YLINES       EQU $790D  ; 表示開始の段（0〜7）。画面の行 r は液晶の段 (YLINES + r) AND 7 と (YLINES + r + 4) AND 7
BASSTART     EQU $79E1  ; BASIC のプログラムの始まり（FFh の印の場所）
BASEND       EQU $79E3  ; BASIC のプログラムの終わり（FFh の印の場所）

;=====================================================================
; 4. I/O ポートと液晶の命令
;=====================================================================

PORT_KEY        EQU   10H       ; 読む: キーの行列の列。押されたキーの列のビットが 1
PORT_KEYROW     EQU   11H       ; 書く: キーの行列の行 0〜7（ビット 0〜7）
PORT_KEYROW2    EQU   12H       ; 書く: 行 8、9（ビット 0、1）
PORT_SHIFT      EQU   13H       ; 読む: ビット 0 が SHIFT
PORT_TIMER      EQU   14H       ; 読む: ビット 0 がタイマの合図。書く: 合図を 0 に戻す
PORT_INT        EQU   16H       ; 割り込みの要因
PORT_INTMASK    EQU   17H       ; 割り込みのマスク（ROM は 07h を書く）
PORT_OUT        EQU   18H       ; 11 ピンの出力（ビット 7、6 を上げ下げすると音）
PORT_PAGE       EQU   19H       ; ROM の頁（C000h〜FFFFh に見せる頁）。書いたら CURPAGE もそろえる
PORT_BREAK      EQU   1FH       ; 読む: ビット 7 が BREAK（ON）

PORT_LCD        EQU   58H       ; 書く: 液晶の命令
PORT_LCDSTAT    EQU   59H       ; 読む: ビット 7 が BUSY
PORT_LCDDATA    EQU   5AH       ; 書く: 表示 RAM のデータ。列が 1 つ進む
PORT_LCDREAD    EQU   5BH       ; 読む: 表示 RAM のデータ。列を決めた後の 1 回目は空読み

IN_BREAK        EQU   80H       ; PORT_BREAK: BREAK（ON）を押している
IN_SHIFT        EQU   01H       ; PORT_SHIFT: SHIFT を押している
IN_TIMER        EQU   01H       ; PORT_TIMER: 合図が来ている
LCD_BUSY        EQU   80H       ; PORT_LCDSTAT を読んだ値: 液晶が前の仕事をしている
OUT_BUZZER      EQU   0C0H      ; PORT_OUT のビット 7 と 6。上げ下げをくり返すと音になる

; 液晶の命令（PORT_LCD に書く）。液晶の段 0〜3 が行 0〜3 の左半分（桁 0〜11）、段 4〜7 が右半分
; （桁 12〜23）を右の端から左へ受け持つ。1 字は 5 列で、字の間のすき間は液晶に無い
LCD_OFF         EQU   3EH       ; 表示を消す（表示 RAM は残る）
LCD_ON          EQU   3FH       ; 表示を点ける
LCD_COLUMN      EQU   40H       ; + 列（0〜59。60 は表示シンボルの列）
LCD_PAGE        EQU   0B8H      ; + 段（0〜7）
LCD_START       EQU   0C0H      ; + 表示開始の段 × 8。ROM は YLINES × 8 にしている

; 画面の大きさ（点は字の間のすき間も数えた位置。すき間の点は液晶に無い）
LCD_WIDTH       EQU   144       ; 横の点の数（24 桁 × 6）
LCD_HEIGHT      EQU   32        ; 縦の点の数（4 行 × 8）
LCD_ROWS        EQU   4         ; 文字の行の数
LCD_COLUMNS     EQU   24        ; 文字の桁の数
CPU_KHZ         EQU   4000      ; エミュレータの CPU の速さ（kHz）。game.inc の時間待ちが使う
