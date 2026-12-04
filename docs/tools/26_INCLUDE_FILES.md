# 26. INCLUDE ファイル

この章は、VS Code 拡張の `inc` フォルダにある INCLUDE ファイルの使い方です。ROM とポートの名前、仮想画面とキャラクタ、文字、キー、時間待ち、音、乱数のルーチンを、自分のソースに `INCLUDE` して使えます。PC-E200 / E220 と PC-G815 の名前とルーチンもあります（[26.10](#2610-pc-e200--e220-と-pc-g815)）。作りは[設計 10 章](../design/10_EXTENSION_INCLUDE_FILES.md)にあります。

[目次へ戻る](README.md)

## この章で分かること

- 18 のファイルの中身と、置く場所（PC-G850 用の 10、PC-E200 / E220 と PC-G815 用の 8）
- 組み合わせ方（どれがどれを要るか）
- それぞれのルーチンの入りと出、壊すレジスタ
- 拡張の外（`g850asm` だけ）で使う方法
- PC-E200 / E220 と PC-G815 で使うファイルと、INCLUDE から機種（ROM）が決まること

この章の（実験）は、2026-12-02 に Windows 11 で PC-G850V の ROM を使い、拡張のテスト（「include files」）と `Samples/Assembler/ScreenDemo` のテスト（[27 章](27_SAMPLES.md)）で確かめたものです。26.10 の（実験）は、PC-E200、PC-E220、PC-G815 の ROM を使い、拡張のテスト（「e200.inc and g815.inc」）と `Samples/Assembler/E200`、`G815` のテストで確かめたものです。（ソース）は INCLUDE ファイルのソースを読んで確かめたものです。

## 26.1 使い方

| ファイル | 中身 | 置く場所 | 要るもの |
|---|---|---|---|
| `g850.inc` | ROM の呼び出し口（`PUTCHR`、`PRINT` など）とワークエリア（`YLINES` など）の名前 | 先頭 | − |
| `hardware.inc` | I/O ポート、液晶の命令、ビット、画面の大きさの名前 | 先頭 | − |
| `keycode.inc` | キーコード（`GETCHR`、`INKEY` の戻り値）の名前 | 先頭 | − |
| `screen.inc` | 仮想画面（144 × 48 ドット、864 バイト）を消す、絵を写す、点、液晶へ送る | プログラムの後ろ | `g850.inc` |
| `sprite.inc` | `.spr` のキャラクタを仮想画面に描く | 同じ | `screen.inc` |
| `text.inc` | ROM の字で、仮想画面に文字と 5 桁の数を描く | 同じ | `screen.inc`、`g850.inc` |
| `screen_part.inc` | 仮想画面の四角い一部だけを液晶へ送る | 同じ | `screen.inc`、`g850.inc` |
| `pad.inc` | キーを直接読む（矢印、SPACE、RETURN、BREAK。キーコードでどのキーでも） | 同じ | − |
| `game.inc` | 始まりと終わり、時間待ち、音 | 同じ | `g850.inc`、`hardware.inc` |
| `random.inc` | 乱数 | 同じ | − |

名前だけのファイル（`EQU` だけ）は、ソースの先頭に置けます。ルーチンのファイルは、置いた所にそのまま機械語が入るので、プログラムの後ろ（最後の `RET` の後ろ）に置きます。ルーチンのファイルは作業用の場所を自分の中に `DB` で持つので、番地を決め打ちしません。

```asm
        INCLUDE "g850.inc"      ; 名前だけ（先頭）
        INCLUDE "hardware.inc"
        INCLUDE "keycode.inc"
        ORG     0100H
start:  CALL    game_start
        ...
        JP      game_end        ; BASIC に戻る

        INCLUDE "screen.inc"    ; ルーチン（後ろ）
        INCLUDE "sprite.inc"
        INCLUDE "text.inc"
        INCLUDE "screen_part.inc"
        INCLUDE "pad.inc"
        INCLUDE "game.inc"
        INCLUDE "random.inc"
screen: DS      864             ; 仮想画面は自分で取る
```

PC-G850 用の 10 のファイルを全部一緒に `INCLUDE` しても、名前は 1 つもぶつかりません（テスト「every include file assembles」。実験）。PC-E200 / E220 と PC-G815 では、26.10 のファイルに替えます。自分のラベルには、ファイルの名前の前置き（`screen_`、`text_`、`game_`、`KEY_`、`PORT_` など）を使わないでください。

### 探す場所とコピー

拡張は、`INCLUDE` のファイルを、ソースのフォルダ、設定 `pcG850.asm.includeDirectories`、拡張の `inc` の順に探します（[25 章](25_SETTINGS.md)）。コピーしなくても使えます。書き換えて使うときは、エクスプローラーのフォルダの右クリック →「PC-G850」→「INCLUDE ファイルをコピー」で自分のフォルダに写すと、写したほうが先に使われます。

`g850asm` だけでアセンブルするときは、`-I` に配布物の `include` のフォルダを付けます。拡張の `inc` と同じ 18 のファイルが入っています（`g850asm` の入れ方は [5 章](05_INSTALL_WINDOWS.md)、[6 章](06_INSTALL_LINUX.md)、[7 章](07_INSTALL_MACOS.md)）。

```powershell
g850asm game.asm -I C:\PockeCom\pc-g850-tools\include
```

Linux と macOS では `-I ~/pockecom/pc-g850-tools/include` です。

SDCC の sdasz80 の書式で書くときは、`g850.inc`、`hardware.inc`、`keycode.inc` を sdasz80 の書式にした `inc/sdas/g850_sdas.inc`、`hardware_sdas.inc`、`keycode_sdas.inc` を `.include` します。名前と値は同じです。拡張の `scripts/sdas-includes.js` が元のファイルから作ります（[34 章](34_SDAS.md) §34.5）。

コマンド `g850 asm` は、拡張の `inc` を初めから探します（[19 章](19_COMMAND_LINE_G850.md)）。

### 説明を見る

VS Code では、ルーチンの名前（`CALL text_draw` の `text_draw` など）にマウスを乗せると、ファイルの中でその名前のすぐ上に書いた説明（何をするか、入りと出、壊すもの）が出ます。ターミナルでは `g850 help text_draw` で同じものが出ます（ソース）。

## 26.2 hardware.inc

| 種類 | 名前の例 |
|---|---|
| ポート | `PORT_KEY`（10h）、`PORT_KEYROW`（11h）、`PORT_KEYROW2`（12h）、`PORT_SHIFT`（13h）、`PORT_TIMER`（14h）、`PORT_INT`（16h）、`PORT_INTMASK`（17h）、`PORT_OUT`（18h）、`PORT_PAGE0`（19h）、`PORT_BREAK`（1Fh）、`PORT_LCD`（40h）、`PORT_LCDDATA`（41h）、`PORT_11PIN`（60h）、`PORT_PIODIR`（61h）、`PORT_PIO`（62h）、`PORT_PAGE`（69h） |
| 割り込み | `INT_KEY`（01h）、`INT_ON`（02h）、`INT_TIMER`（04h） |
| 入力のビット | `IN_BREAK`（80h）、`IN_SHIFT`（01h）、`IN_TIMER`（01h）、`LCD_BUSY`（80h） |
| 出力のビット | `OUT_BUZZER`（C0h）、`OUT_XOUT`（80h）、`OUT_DOUT`（02h）、`OUT_PINBUSY`（01h） |
| 液晶の命令 | `LCD_COLUMN_LO`（00h + 列の下 4 ビット）、`LCD_COLUMN_HI`（10h + 上 4 ビット）、`LCD_START`（40h + ライン）、`LCD_CONTRAST`（80h + 明るさ）、`LCD_NORMAL`（A6h）、`LCD_REVERSE`（A7h）、`LCD_BLANK`（AEh）、`LCD_UNBLANK`（AFh）、`LCD_PAGE`（B0h + 段）など |
| 大きさ | `LCD_WIDTH`（144）、`LCD_HEIGHT`（48）、`LCD_ROWS`（6）、`LCD_COLUMNS`（24） |

値は[解析 4 章](../analysis/04_IO_PORTS.md)、[5 章](../analysis/05_LCD.md)、[7 章](../analysis/07_SYSTEM.md)の表のとおりです。

```asm
        IN      A,(PORT_BREAK)
        AND     IN_BREAK        ; BREAK を押していれば Z = 0
        LD      A,LCD_REVERSE
        OUT     (PORT_LCD),A    ; 白黒を反転する
```

## 26.3 keycode.inc

ROM の `GETCHR`（BCFDh）、`INKEY`（BE53h）、`KEYSCAN`（BFFAh）が返すキーコードの名前です。キーコードはキーの場所の番号で、文字のコードではありません（`A` のキーは `KEY_A` = 09h、文字の `A` は 41h）。キーコードは 8 × 行 + 列 + 1 です（[解析 6 章](../analysis/06_KEYBOARD.md)）。

| 名前 | 値 | 名前 | 値 |
|---|---|---|---|
| `KEY_A`〜`KEY_Z` | 09h、15h など | `KEY_0`〜`KEY_9` | 24h、2Ch など |
| `KEY_SPACE` | 1Eh | `KEY_RETURN` | 28h |
| `KEY_LEFT`、`KEY_RIGHT` | 21h、22h | `KEY_UP`、`KEY_DOWN` | 20h、1Fh |
| `KEY_BS`、`KEY_INS`、`KEY_CLS` | 3Ah、33h、50h | `KEY_BREAK` | 51h（ON。行列の外） |
| `KEY_NONE` | 00h（押していない） | `KEY_MANY` | 52h（2 つ以上） |
| `KEY_SHIFT` | 80h（SHIFT を押していると足される） | `CHR_RETURN`、`CHR_KEYWORD` | 0Dh、FEh（`KEY2CHR` の戻り値） |

```asm
wait:   CALL    GETCHR          ; キーを待つ
        CP      KEY_RETURN
        RET     Z
```

## 26.4 screen.inc と sprite.inc

仮想画面 `screen`（864 バイト）は、`.lcd` の絵と同じ並び（r 行の x 列が `screen + r × 144 + x`、ビット 0 が上）です。自分で `screen: DS 864` と取ります。

| ルーチン | 入り | すること | 壊すもの |
|---|---|---|---|
| `screen_clear` | − | 仮想画面を 0 に | AF、BC、DE、HL |
| `screen_load` | HL = 864 バイトの絵 | 仮想画面に写す | AF、BC、DE、HL |
| `screen_show` | − | 仮想画面を全部、液晶へ送る（1 回 約 53,000 サイクル、8 MHz で約 6.6 ミリ秒。実験） | AF、BC、DE、HL |
| `screen_pset`、`screen_preset` | B = x、C = y | 点を点ける、消す（外なら何もしない） | AF、HL |
| `screen_point` | B = x、C = y | 点いていれば Z = 0 | AF、HL |
| `sprite_draw` | IX = `.spr`、A = コマ、B = x、C = y | キャラクタを左上 (B, C) に描く（右と下ではみ出た所は描かない） | AF、BC、DE、HL |

`screen_show` は表示開始ライン（`YLINES`）を見るので、ROM の `PRINT` などと同じ所に出ます。`.lcd` と `.spr` は拡張のドットエディタで描けます（[22 章](22_DOT_EDITOR.md)）。

## 26.5 text.inc

| ルーチン | 入り | すること | 壊すもの |
|---|---|---|---|
| `text_draw` | HL = 0 で終わる文字列、`(text_x)`、`(text_row)` | 文字列を描く。HL は 0 の次へ | AF、BC、DE |
| `text_put` | A = 文字 | 1 文字を描き、`(text_x)` を 6 進める | AF、BC、DE |
| `number_draw` | HL = 0〜65535 | 右詰め 5 桁で描く（上の 0 は空白） | AF、BC、DE、HL |

`(text_x)` は点の単位の x（0〜138）、`(text_row)` は行（0〜5）です。1 文字は 6 列（字の 5 列とすき間 1 列）で、字の形は本体の ROM のフォントを、ROM の頁を切り替えて読みます。そのため、ROM の `PRINT` で出した字と 1 ドットも違いません（`ScreenDemo` のテストで、液晶から読み戻して比べた。実験）。右端を越える文字は描きません。

```asm
        XOR     A
        LD      (text_x),A
        LD      (text_row),A
        LD      HL,title
        CALL    text_draw       ; "SCORE"
        LD      HL,(score)
        CALL    number_draw     ; "  120"
        CALL    screen_show
        ...
title:  DB      "SCORE",0
```

頁を切り替える間は割り込みを止め、終わったら元に戻します。RAM（`0100h` など）に置いたプログラムから呼びます。

## 26.6 screen_part.inc

| ルーチン | 入り | すること | 壊すもの |
|---|---|---|---|
| `screen_part` | A = 送る行のビット（ビット 0〜5 が行 0〜5）、`(screen_part_x)` = 左端の x、`(screen_part_w)` = 幅 | その四角だけを液晶へ送る | AF、BC、DE、HL |

変わった所だけを送ると、`screen_show` より速く終わります。`ScreenDemo` は、玉の場（行 1〜5、720 バイト）を毎コマ送り、見出しの数（行 0 の 30 列）は数が変わったときだけ送ります。x + 幅は 144 までにします。

```asm
        LD      A,114
        LD      (screen_part_x),A
        LD      A,30
        LD      (screen_part_w),A
        LD      A,01H           ; 行 0
        CALL    screen_part
```

## 26.7 pad.inc

| 名前 | 中身 |
|---|---|
| `pad_read` | キーを読み、`pad_now`（押しているキー）と `pad_new`（今押されたキー）を決め、A = `pad_now`。壊すもの AF、BC |
| `PAD_LEFT` `PAD_RIGHT` `PAD_UP` `PAD_DOWN` `PAD_SPACE` `PAD_RETURN` `PAD_BREAK` | `pad_now`、`pad_new` のビット（01h、02h、04h、08h、10h、20h、80h） |
| `pad_key` | A = キーコード（`keycode.inc` の `KEY_` の名前）のキーを押していれば Z = 0。壊すもの AF |
| `pad_wait_break` | BREAK が離されるまで待つ。壊すもの AF |

`pad_read` は矢印、SPACE、RETURN、BREAK をまとめて読み、同時押しも分かります。ほかのキーは `pad_key` で 1 つずつ調べます（行 8、9 の `CLS` や `2ndF` も）。キーのポートを直接読むので、割り込みが止まっているとき（BASIC の `CALL` から入ったとき）に使います。

```asm
        LD      A,KEY_Z
        CALL    pad_key
        JR      NZ,fire         ; Z のキーを押している
```

## 26.8 game.inc

| ルーチン | 入り | すること | 壊すもの |
|---|---|---|---|
| `game_start` | − | 割り込みを止め、音を止め、全部のキーが離されるまで待つ | AF、B |
| `game_end` | − | 音を止め、全部のキー（BREAK も）が離されるまで待ち、画面を消す | AF、BC、DE、HL |
| `game_wait` | A = 回数 | A × 約 10 ミリ秒待つ（0 は 256 回） | AF、BC |
| `game_key_any` | − | 何かキーを押していれば Z = 0 | AF、B |
| `game_keys_up` | − | 全部のキーが離されるまで待つ | AF、B |
| `sound_tone` | HL = 半周期の長さ N、DE = 波の数 | 音を出す。8 MHz で 8,000,000 ÷ (52 × N + 110) Hz（N = 348 で約 440 Hz）。BREAK で止まる | AF、BC、DE |
| `sound_off` | − | 音の線を下げる | AF |

`game_start` は、BASIC で `CALL &H100` と打った RETURN が離されるのを待ちます。`game_end` は、押したままのキーが BASIC の入力に入ったり、BREAK でプログラムが止まったりしないように待ってから、ROM の `PUTCHRS` で画面を消します。`game_end` から `RET` で戻るので、`JP game_end` で BASIC へ戻れます。

時間は命令の数を数えて待ちます。待つ回数は `hardware.inc` の `CPU_KHZ`（8000）から決めます。`game_wait` の 10 回は、エミュレータ（8 MHz）で 810,000 サイクル以内に終わり、790,000 サイクル以内には終わりません（テスト。実験）。実機（PC-G850VS）も約 8 MHz です（曲を録音して高さから測った）。音を聞くには、本体にスピーカーを付ける必要があります（[解析 7 章](../analysis/07_SYSTEM.md)）。

## 26.9 random.inc

| ルーチン | 入り | すること | 壊すもの |
|---|---|---|---|
| `random` | − | A = 0〜255 の乱数 | AF、B |
| `random_below` | C = 1〜255 | A = 0〜C−1 の乱数 | AF、B |
| `random_seed` | − | 種（2 バイト、0 にしない） | − |

16 ビットの LFSR（B400h）で、65535 回で一回りします。初めの種は決まっているので、動かすたびに違う並びにするには、`LD A,R` の値やキーを待つ間に数えた値を `random_seed` に混ぜます。

```asm
        LD      A,R
        LD      HL,random_seed
        XOR     (HL)
        OR      01H             ; 0 にしない
        LD      (HL),A
        LD      C,10
        CALL    random_below    ; A = 0〜9
```

`random_below(10)` を 1000 回呼ぶと、0〜9 がどれも出て、10 以上は出ませんでした（テスト。実験）。

## 26.10 PC-E200 / E220 と PC-G815

PC-E200 / E220 と PC-G815 も CPU は Z80 で、ROM の呼び出し口の表（頁 0 の BC00h〜BFFFh）の並びは PC-G850 と同じです。液晶が違い（144 × 32 点、24 桁 × 4 行）、命令のポートも違うので、次のファイルを使います（ソース）。

| PC-G850 | PC-E200 / E220 | PC-G815 | 違い |
|---|---|---|---|
| `g850.inc`、`hardware.inc` | `e200.inc` | `g815.inc` | 1 つのファイルに ROM の呼び出し口、ワークエリア、ポート、液晶の命令、画面の大きさの名前をまとめた（`EQU` だけ。先頭に置く） |
| `screen.inc` | `screen_e200.inc` | `screen_g815.inc` | 仮想画面は 144 × 32 点、576 バイト（`screen: DS 576`）。行は 0〜3 |
| `text.inc` | `text_e200.inc` | `text_g815.inc` | 行は 0〜3。字の形は ROM のフォントを読む |
| `screen_part.inc` | `screen_part_e200.inc` | `screen_part_g815.inc` | 送る行のビットは 0〜3 |
| `keycode.inc`、`sprite.inc`、`pad.inc`、`game.inc`、`random.inc` | 同じ | 同じ | `sprite.inc` は仮想画面の行の数（`screen_rows`）を見る。`game.inc` は `CPU_KHZ`（`e200.inc` と `g815.inc` は 4000）で待つ回数を決める |

```asm
        INCLUDE "e200.inc"      ; 名前だけ（先頭）。g850.inc と hardware.inc の代わり
        INCLUDE "keycode.inc"
        ORG     0100H
        ...
        INCLUDE "screen_e200.inc" ; ルーチン（後ろ）
        INCLUDE "sprite.inc"
        INCLUDE "text_e200.inc"
screen: DS      576
```

`e200.inc` と `g815.inc` に入れたのは、ROM を読み、エミュレータで呼んで確かめた名前だけです。PC-G850 と同じ番地・同じ働きのものは `g850.inc` と同じ名前です（`PUTCHR`、`PUTCHRX`、`PRINT`、`PUTCHRS`、`SCROLL`、`CLSPROMPT`、`WRPSTR`、`LDPSTR`、`LCDINIT`、`LCDSTART`、`INDDRAW`、`GETCHR`、`GETKEY`、`INKEY`、`KEYSCAN`、`KEY2CHR`、`BRKCHK`、`FIXVAR`、`CURPAGE`、`YLINES`、`BASSTART`、`BASEND`）。PC-G815 には、点を読み書きする `LCDRDPT`、`LCDWRPT` と、表示を消す `LCDOFF` もあります。`FARCALL` は PC-E200 / E220 が 9249h、PC-G815 が 9490h です（実験）。

| 機種 | 液晶 | ポート |
|---|---|---|
| PC-E200 / E220 | 字の升（1 字 5 × 7 点）が 24 桁 × 4 行。x を 6 で割った余りが 5 の列と、各行の一番下（y を 8 で割った余りが 7）の点は液晶に無い | 命令 58h、BUSY 59h、データ 5Ah、読み 5Bh |
| PC-G815 | 144 × 32 点。制御部が左右に 2 つ | 両方 50h、左 54h〜57h、右 58h〜5Bh |

どちらも、液晶の段 (YLINES + r) が行 r の左半分を、段 (YLINES + r + 4) が右半分を右の端から左へ受け持ちます。仮想画面のルーチンはこれに合わせて送るので、使う側は PC-G850 と同じように x と y で描けます（ソース）。

| 確かめたこと | 結果 |
|---|---|
| 名前（ROM の呼び出し口、ワークエリア、ポート） | 1 つずつ呼んで、戻り値、画面の字、メモリが合う（PC-E200、PC-E220、PC-G815 の ROM。実験） |
| `screen_show`、`screen_pset`、`screen_preset`、`screen_point`、`sprite_draw` | 3 回スクロールした後でも、描いた絵と液晶が全ドット同じ（PC-E200 では液晶に無い点を除いて比べる。実験） |
| `screen_part` | 左右の半分にまたがる四角（x = 10〜109、行 0 と 2）だけが送られる（実験） |
| `text_draw`、`number_draw` | ROM の `PRINT` で出した字と、液晶から読み戻して同じ（実験） |
| `pad_key`、`pad_read`、`game_start`、`game_end` | A、CLS、UP を押したことが分かり、BREAK で BASIC に戻る（実験） |
| `game_wait`、`sound_tone` | 4 MHz で、`game_wait` の 10 回は 410,000 サイクル以内に終わり 390,000 サイクル以内には終わらない。`sound_tone`（N = 172、220 回）は 2,100,000 サイクル以内に終わり 1,900,000 サイクル以内には終わらない（実験） |

エミュレータの CPU の速さは、PC-E200 / E220 と PC-G815 が 4 MHz です（[設計 8 章](../design/08_DEBUG_SERVER.md)）。実機の速さは確かめていません。`sound_tone` は 4 MHz なら N = 172 で約 440 Hz です（計算）。

`LDPSTR` は、エミュレータでは桁 0 から読むと 0 ばかりになります（エミュレータの空読みの作りによる。実機は確かめていません。実験）。桁 1 と 3 からは正しく読めました（実験）。

ブザーを鳴らす ROM のルーチン（PC-G850 の `BEEP`）は、`e200.inc` と `g815.inc` には入れていません。呼んで確かめられなかったためです。音は `game.inc` の `sound_tone` で出せます。

### 機種は INCLUDE から決まる

ソース（INCLUDE したファイルの中も含む）が `e200.inc` を INCLUDE していれば PC-E200 / E220 の ROM で、`g815.inc` を INCLUDE していれば PC-G815 の ROM で、エミュレータを起動します。`F5`、「エミュレータで実行」、テスト（`*.g850test.json` の `program` がアセンブリのとき）、`g850 run`、`g850 test` のどれでも同じです（ソース。`g850 run`、`g850 test` と拡張のテストで確かめた。実験）。

| 順 | ROM の決め方 |
|---|---|
| 1 | `launch.json` の `"rom"`（コマンドでは `--rom`）。書いてあれば、INCLUDE より先にそれを使う |
| 2 | INCLUDE から決めた機種の ROM。設定 `pcG850.romPath` の ROM と同じフォルダと、エミュレータの `rom` フォルダ（コマンドでは環境変数 `G850_ROM` の ROM と同じフォルダも）から探す |
| 3 | 設定 `pcG850.romPath`（コマンドでは `G850_ROM`、設定） |
| 4 | エミュレータの `rom` フォルダの ROM（PC-G850VS.ROM、PC-G850V.ROM、PC-G850S.ROM、PC-G850.ROM の順に先。ほかは名前の順） |

ROM はファイルの名前ではなく、中身（頁の数と、ROM の中の機種名）で選びます。エミュレータと同じ決め方で、PC-E200 / E220 は 8 頁以下の ROM（PC-E200 でも PC-E220 でもよい）、PC-G815 は `PC-G815` の文字がある ROM です。起動した後、エミュレータの判定（`E200/E220`、`G815`）と合っていることも確かめます（[設計 8 章](../design/08_DEBUG_SERVER.md)）。見つからないときは、置くファイル（`PC-E200.ROM` か `PC-G815.ROM`）と置き場所を書いたエラーになります。`e200.inc` と `g815.inc` の両方を INCLUDE しているときもエラーです（名前がぶつかるので、アセンブルでもエラーになります）。どちらも INCLUDE していないアセンブリと BASIC は、今までどおりです。

決めたときは、デバッグコンソール、テストの出力、コマンドの出力に「`g815.inc を INCLUDE しているので PC-G815 の ROM で動かします: …\PC-G815.ROM`」のような 1 行が出ます（ソース。`g850 run` と `g850 test` で確かめた。実験）。

## まとめ

- 名前だけの `g850.inc`、`hardware.inc`、`keycode.inc` は先頭、ほかはプログラムの後ろに `INCLUDE` する。
- 仮想画面に描いて `screen_show` か `screen_part` で送る。字は `text.inc`、キャラクタは `sprite.inc`。
- キーは `pad.inc`、始まりと終わりと時間と音は `game.inc`、乱数は `random.inc`。
- 使い方の例は `Samples/Assembler/ScreenDemo`（[27 章](27_SAMPLES.md)）とゲームのテンプレート（[28 章](28_GAME.md)）。
- PC-E200 / E220 は `e200.inc` と `*_e200.inc`、PC-G815 は `g815.inc` と `*_g815.inc` を使う。`e200.inc` か `g815.inc` を INCLUDE すると、その機種の ROM で動く。

## 根拠の印

| 印 | 意味 |
|---|---|
| （実験） | この章を書いた PC で、拡張のテストとサンプルのテストを PC-G850V の ROM（26.10 は PC-E200、PC-E220、PC-G815 の ROM）で動かして確かめた |
| （計算） | ソースの命令のステート数から計算した |
| （ソース） | INCLUDE ファイルと拡張のソースを読んで確かめた |
| 解析の章 | ポート、液晶、キー、フォントの値の出所 |

## 次に読むもの

- [サンプル](27_SAMPLES.md): `ScreenDemo` で全部を使う。`E200`、`G815` はそれぞれの機種の例
- [ゲームを作る](28_GAME.md): テンプレートのゲーム
- [設計 10 章](../design/10_EXTENSION_INCLUDE_FILES.md): ルーチンの作りと確かめ方
