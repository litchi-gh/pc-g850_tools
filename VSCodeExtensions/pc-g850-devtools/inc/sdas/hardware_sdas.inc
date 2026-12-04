; hardware_sdas.inc: I/O ポート、液晶の命令、ビットに名前を付けたものです（SDCC の sdasz80 の書式。名前 = 値 だけ）
; syntax: sdas
;
; 拡張の inc/hardware.inc（g850asm の書式）から scripts/sdas-includes.js で作ったものです。直すときは
; hardware.inc を直して、node scripts/sdas-includes.js で作り直します。名前と値と説明は hardware.inc と同じです。
;
;           .include "hardware_sdas.inc"
;
; sdasz80 は名前の大文字と小文字を区別します。名前は大文字で書きます。docs/tools/34_SDAS.md も見てください。

; システムのポート
PORT_KEY        =     0x10      ; 読む: キーの行列の列。押されたキーの列のビットが 1
PORT_KEYROW     =     0x11      ; 書く: キーの行列の行 0〜7（ビット 0〜7）。読んだら 0 に戻す
PORT_KEYROW2    =     0x12      ; 書く: 行 8、9（ビット 0、1）。ROM はふだん C0h（ビット 6、7 を 1）
PORT_SHIFT      =     0x13      ; 読む: ビット 0 が SHIFT（PORT_KEYROW のビット 3 を 1 にしているとき）
PORT_TIMER      =     0x14      ; 読む: ビット 0 がタイマの合図（約 0.39 秒ごと）。書く: 合図を 0 に戻す
PORT_INT        =     0x16      ; 読む: 割り込みの要因。書く: 1 にしたビットの要因を消す
PORT_INTMASK    =     0x17      ; 割り込みのマスク。1 のビットの要因だけ割り込む（ROM はふだん 07h）
PORT_OUT        =     0x18      ; 11 ピンの出力とブザー
PORT_PAGE0      =     0x19      ; ビット 0〜3 で ROM の頁 0〜15（頁 16 から上は PORT_PAGE）
PORT_BREAK      =     0x1F      ; 読む: ビット 7 が BREAK（ON）。ビット 0〜2 は 11 ピンの入力
PORT_LCD        =     0x40      ; 書く: 液晶の命令。読む: ビット 7 が BUSY
PORT_LCDDATA    =     0x41      ; 液晶の表示 RAM のデータ。書くと列が 1 つ進む
PORT_11PIN      =     0x60      ; 下 2 ビットで 11 ピンの道（0 = 直接、1 = PIO、2 = UART）
PORT_PIODIR     =     0x61      ; PIO の向き（1 のビットが入力）
PORT_PIO        =     0x62      ; PIO のデータ
PORT_PAGE       =     0x69      ; ROM の頁（C000h〜FFFFh に見せる頁）。書いたら CURPAGE（7900h）もそろえる

; PORT_INT、PORT_INTMASK のビット
INT_KEY         =     0x01      ; キー
INT_ON          =     0x02      ; ON（BREAK）キー
INT_TIMER       =     0x04      ; タイマ

; 入力のビット
IN_BREAK        =     0x80      ; PORT_BREAK: BREAK（ON）を押している
IN_SHIFT        =     0x01      ; PORT_SHIFT: SHIFT を押している
IN_TIMER        =     0x01      ; PORT_TIMER: 合図が来ている
LCD_BUSY        =     0x80      ; PORT_LCD を読んだ値: 液晶が前の仕事をしている

; PORT_OUT のビット
OUT_BUZZER      =     0xC0      ; ブザー（ビット 7 と 6）。上げ下げをくり返すと音になる
OUT_XOUT        =     0x80      ; 11 ピンの XOUT（ピン 7）
OUT_DOUT        =     0x02      ; 11 ピンの DOUT（ピン 5）
OUT_PINBUSY     =     0x01      ; 11 ピンの BUSY（ピン 4）

; 液晶の命令（PORT_LCD に書く）
LCD_COLUMN_LO   =     0x00      ; + 列の下 4 ビット
LCD_COLUMN_HI   =     0x10      ; + 列の上 4 ビット（列は 0〜143）
LCD_START       =     0x40      ; + 表示開始ライン（0〜63）。ROM は YLINES（790Dh）× 8 にしている
LCD_CONTRAST    =     0x80      ; + 明るさ（0〜31。小さいほど薄い）
LCD_NOMIRROR    =     0xA0      ; 左右の鏡写しをやめる
LCD_MIRROR      =     0xA1      ; 左右を鏡写しにする
LCD_ALLDOTS_OFF =     0xA4      ; 全部の点を点けるのをやめる
LCD_ALLDOTS_ON  =     0xA5      ; 全部の点を点ける
LCD_NORMAL      =     0xA6      ; 白黒の反転をやめる
LCD_REVERSE     =     0xA7      ; 白黒を反転する
LCD_BLANK       =     0xAE      ; 全部の点を消す（表示 RAM は残る）
LCD_UNBLANK     =     0xAF      ; 元に戻す
LCD_PAGE        =     0xB0      ; + 段（0〜7）。画面の行 r は (YLINES + r) AND 7 の段

; 画面の大きさ
LCD_WIDTH       =     144       ; 横の点の数
LCD_HEIGHT      =     48        ; 縦の点の数
LCD_ROWS        =     6         ; 文字の行の数（1 行 = 縦 8 点）
LCD_COLUMNS     =     24        ; 文字の桁の数（1 桁 = 横 6 点）
CPU_KHZ         =     8000      ; CPU の速さ（kHz。実機の PC-G850VS で測った約 8 MHz。エミュレータも同じ）。game.inc の時間待ちが使う
