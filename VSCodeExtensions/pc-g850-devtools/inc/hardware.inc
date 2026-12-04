; hardware.inc: PC-G850 シリーズの I/O ポート、液晶の命令、ビットに名前を付けたものです（EQU だけ）
;
; PC-E200 / E220 と PC-G815 では使えません（液晶が違う）。e200.inc か g815.inc を使います。
;
; 名前は値を置き換えるだけで、プログラムの大きさは変わりません。ソースの先頭に置けます。
; g850.inc（ROM の番地とワークエリアの名前）と一緒に INCLUDE しても、名前はぶつかりません。
;
;           INCLUDE "hardware.inc"
;           ORG   0100H
;           LD    A,LCD_REVERSE     ; 白黒を反転する
;           OUT   (PORT_LCD),A
;           IN    A,(PORT_BREAK)
;           AND   IN_BREAK          ; BREAK（ON）を押していれば Z = 0
;
; 根拠は docs/analysis の 4 章（I/O ポート）、5 章（液晶）、6 章（キーボード）、
; 7 章（割り込み、タイマ、音）にあります。

; システムのポート
PORT_KEY        EQU   10H       ; 読む: キーの行列の列。押されたキーの列のビットが 1
PORT_KEYROW     EQU   11H       ; 書く: キーの行列の行 0〜7（ビット 0〜7）。読んだら 0 に戻す
PORT_KEYROW2    EQU   12H       ; 書く: 行 8、9（ビット 0、1）。ROM はふだん C0h（ビット 6、7 を 1）
PORT_SHIFT      EQU   13H       ; 読む: ビット 0 が SHIFT（PORT_KEYROW のビット 3 を 1 にしているとき）
PORT_TIMER      EQU   14H       ; 読む: ビット 0 がタイマの合図（約 0.39 秒ごと）。書く: 合図を 0 に戻す
PORT_INT        EQU   16H       ; 読む: 割り込みの要因。書く: 1 にしたビットの要因を消す
PORT_INTMASK    EQU   17H       ; 割り込みのマスク。1 のビットの要因だけ割り込む（ROM はふだん 07h）
PORT_OUT        EQU   18H       ; 11 ピンの出力とブザー
PORT_PAGE0      EQU   19H       ; ビット 0〜3 で ROM の頁 0〜15（頁 16 から上は PORT_PAGE）
PORT_BREAK      EQU   1FH       ; 読む: ビット 7 が BREAK（ON）。ビット 0〜2 は 11 ピンの入力
PORT_LCD        EQU   40H       ; 書く: 液晶の命令。読む: ビット 7 が BUSY
PORT_LCDDATA    EQU   41H       ; 液晶の表示 RAM のデータ。書くと列が 1 つ進む
PORT_11PIN      EQU   60H       ; 下 2 ビットで 11 ピンの道（0 = 直接、1 = PIO、2 = UART）
PORT_PIODIR     EQU   61H       ; PIO の向き（1 のビットが入力）
PORT_PIO        EQU   62H       ; PIO のデータ
PORT_PAGE       EQU   69H       ; ROM の頁（C000h〜FFFFh に見せる頁）。書いたら CURPAGE（7900h）もそろえる

; PORT_INT、PORT_INTMASK のビット
INT_KEY         EQU   01H       ; キー
INT_ON          EQU   02H       ; ON（BREAK）キー
INT_TIMER       EQU   04H       ; タイマ

; 入力のビット
IN_BREAK        EQU   80H       ; PORT_BREAK: BREAK（ON）を押している
IN_SHIFT        EQU   01H       ; PORT_SHIFT: SHIFT を押している
IN_TIMER        EQU   01H       ; PORT_TIMER: 合図が来ている
LCD_BUSY        EQU   80H       ; PORT_LCD を読んだ値: 液晶が前の仕事をしている

; PORT_OUT のビット
OUT_BUZZER      EQU   0C0H      ; ブザー（ビット 7 と 6）。上げ下げをくり返すと音になる
OUT_XOUT        EQU   80H       ; 11 ピンの XOUT（ピン 7）
OUT_DOUT        EQU   02H       ; 11 ピンの DOUT（ピン 5）
OUT_PINBUSY     EQU   01H       ; 11 ピンの BUSY（ピン 4）

; 液晶の命令（PORT_LCD に書く）
LCD_COLUMN_LO   EQU   00H       ; + 列の下 4 ビット
LCD_COLUMN_HI   EQU   10H       ; + 列の上 4 ビット（列は 0〜143）
LCD_START       EQU   40H       ; + 表示開始ライン（0〜63）。ROM は YLINES（790Dh）× 8 にしている
LCD_CONTRAST    EQU   80H       ; + 明るさ（0〜31。小さいほど薄い）
LCD_NOMIRROR    EQU   0A0H      ; 左右の鏡写しをやめる
LCD_MIRROR      EQU   0A1H      ; 左右を鏡写しにする
LCD_ALLDOTS_OFF EQU   0A4H      ; 全部の点を点けるのをやめる
LCD_ALLDOTS_ON  EQU   0A5H      ; 全部の点を点ける
LCD_NORMAL      EQU   0A6H      ; 白黒の反転をやめる
LCD_REVERSE     EQU   0A7H      ; 白黒を反転する
LCD_BLANK       EQU   0AEH      ; 全部の点を消す（表示 RAM は残る）
LCD_UNBLANK     EQU   0AFH      ; 元に戻す
LCD_PAGE        EQU   0B0H      ; + 段（0〜7）。画面の行 r は (YLINES + r) AND 7 の段

; 画面の大きさ
LCD_WIDTH       EQU   144       ; 横の点の数
LCD_HEIGHT      EQU   48        ; 縦の点の数
LCD_ROWS        EQU   6         ; 文字の行の数（1 行 = 縦 8 点）
LCD_COLUMNS     EQU   24        ; 文字の桁の数（1 桁 = 横 6 点）
CPU_KHZ         EQU   8000      ; CPU の速さ（kHz。実機の PC-G850VS で測った約 8 MHz。エミュレータも同じ）。game.inc の時間待ちが使う
