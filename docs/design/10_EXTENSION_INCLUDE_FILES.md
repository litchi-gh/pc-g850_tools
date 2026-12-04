# 10. INCLUDE ファイル（拡張）

この章は、VS Code 拡張に入っている INCLUDE ファイル（`VSCodeExtensions/pc-g850-devtools/inc/`）の作りです。`g850.inc` は ROM の番地の名前で、作り方は [4 章](04_INCLUDE_FILES.md)にあります。ここでは、ほかの 9 つ、名前だけの `hardware.inc`（ポート）と `keycode.inc`（キーコード）、ルーチンの `screen.inc`（仮想画面）、`sprite.inc`（キャラクタ）、`pad.inc`（キー）、`text.inc`（文字）、`screen_part.inc`（一部だけ送る）、`game.inc`（始まりと終わり、時間、音）、`random.inc`（乱数）を説明します。使い方は[ツール 26 章](../tools/26_INCLUDE_FILES.md)にあります。PC-E200 / E220 と PC-G815 のためのファイル（`e200.inc`、`g815.inc` と、`screen`・`text`・`screen_part` の機種版）は [10.12](#1012-pc-e200--e220-と-pc-g815) にあります。

[目次へ戻る](README.md)

## この章で分かること

- 10 のファイルの役目と、置く場所の決まり
- 仮想画面の並びと、液晶へ送る手順（全部と一部）
- `.spr` のキャラクタと、ROM のフォントの文字を描く手順
- キーの行列を直接読むしくみ
- 時間の待ち方、音、乱数
- どうやって確かめているか、足す手順
- PC-E200 / E220 と PC-G815 のファイルの作りと、確かめ方

特に断りのないことは、INCLUDE ファイルのソースとコメントを読んで確かめました。2026-12-02 に足した 6 つ（`hardware.inc`、`keycode.inc`、`text.inc`、`screen_part.inc`、`game.inc`、`random.inc`）と `pad.inc` の `pad_key` は、pc-e500_tools の同じ名前のファイルを手本に、Z80 と PC-G850 に合わせて書き直したものです。

## 10.1 方針

| ファイル | 行数 | 中身 | 置く場所 |
|---|---|---|---|
| `g850.inc` | 973 | ROM の呼び出し口、内部のルーチン、ワークエリアの名前（`EQU` だけ） | 名前だけなので、ソースの先頭に置ける |
| `hardware.inc` | 73 | I/O ポート、液晶の命令、ビット、画面の大きさの名前（`EQU` だけ） | 同じ |
| `keycode.inc` | 110 | キーコード（`GETCHR` などの戻り値）と、`KEY2CHR` の文字でない値の名前（`EQU` だけ） | 同じ |
| `screen.inc` | 165 | 仮想画面（864 バイト）を消す、絵を写す、点を打つ、液晶へ送る | ルーチンなので、プログラムの後ろ（最後の `RET` の後） |
| `sprite.inc` | 165 | `.spr` のコマを仮想画面に描く。`screen.inc` が要る | 同じ |
| `pad.inc` | 140 | キーの行列を直接読む。押している間と、今押されたキー。キーコードでどのキーでも | 同じ |
| `text.inc` | 134 | ROM のフォントで、仮想画面に文字と 5 桁の数を描く。`screen.inc`、`g850.inc` が要る | 同じ |
| `screen_part.inc` | 66 | 仮想画面の四角い一部だけを液晶に送る。`screen.inc`、`g850.inc` が要る | 同じ |
| `game.inc` | 116 | 始まり（キーが離されるまで待つ）、終わり（画面を消す）、時間待ち、音。`g850.inc`、`hardware.inc` が要る | 同じ |
| `random.inc` | 54 | 16 ビットの LFSR の乱数と、0〜C−1 の乱数 | 同じ |

| 決まり | 理由 |
|---|---|
| 1 行目は `; ファイル名: 説明` | テスト「every include file assembles, and says what it is on its first line」が確かめる。`g850 help` などの説明にもなる |
| ルーチンの前に「壊すもの」を書く | 呼ぶ側が、どのレジスタを守ればよいか分かるように |
| 名前は `screen_`、`sprite_`、`pad_`、`text_`、`number_`、`screen_part_`、`game_`、`sound_`、`random` で始める（定数は `PAD_`、`PORT_`、`INT_`、`IN_`、`OUT_`、`LCD_`、`KEY_`、`CHR_`） | 利用者のラベルとぶつからないように。`g850.inc` とも 1 つもぶつからない（テストで全部を一緒に `INCLUDE` している） |
| 名前の前の行に、何をするか、入りと出、壊すものを書く | 拡張の説明（マウスを乗せる）と候補が、この行を出す（`src/asm/definition.ts` の `definitions` が、ラベルのすぐ上のコメントの行を `comment` にする）。`g850 help 名前` も同じ行を出す |
| 作業用の場所はファイルの中に `DB`、`DW` で持つ | 番地を決め打ちしない。どこに置いても動く |
| 仮想画面 `screen` は利用者が取る（`screen: DS 864`） | 置き場所を利用者が決められるように |

`g850.inc` は `Assembler/include/g850.inc` の写しです。2 つの中身が同じであることをテストが確かめます（「g850.inc is the one of Assembler/include」）。直すときは `Assembler/include` のほうを直して写します。

INCLUDE ファイルは、拡張の `inc/` を INCLUDE の最後の検索先にしているので、コピーしなくても `INCLUDE "screen.inc"` と書けます（[7.2](07_VSCODE_EXTENSION.md#72-診断)）。「INCLUDE ファイルをコピー」で自分のフォルダに写すと、写したほうが先に使われます。

## 10.2 仮想画面（screen.inc）

仮想画面 `screen` は 144 × 48 ドット、864 バイトです。r 行（縦 8 ドット、0〜5）の x 列（0〜143）のバイトは `screen + r × 144 + x` で、ビット 0 が上です。`.lcd` の絵と同じ並びなので（[7.4](07_VSCODE_EXTENSION.md#74-ドットエディタ)）、`INCBIN "title.lcd"` の 864 バイトをそのまま写せます。

| ルーチン | 入り | 出 | 壊すもの |
|---|---|---|---|
| `screen_clear` | − | 仮想画面を 0 にする | AF、BC、DE、HL |
| `screen_load` | HL = 864 バイトの絵 | 仮想画面に写す（`LDIR`） | AF、BC、DE、HL |
| `screen_show` | − | 仮想画面を液晶に送る | AF、BC、DE、HL |
| `screen_cmd` | A = 液晶の命令 | BUSY を待ってからポート 40h へ | なし |
| `screen_addr` | A = 行、C = 列 | HL = 仮想画面の番地 | AF |
| `screen_dot` | B = x、C = y | HL = 番地、A = ビット。外ならキャリー = 1 | AF |
| `screen_pset`、`screen_preset` | B = x、C = y | 点を点ける、消す。外なら何もしない | AF、HL |
| `screen_point` | B = x、C = y | 点いていれば Z = 0。外なら Z = 1 | AF、HL |

`screen_addr` は、行 × 144 を、行 × 16 と行 × 128 の和で求めます（`ADD HL,HL` を 4 回と 3 回）。

### 液晶へ送る

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  A["D = (YLINES)<br>画面の 0 行目の段"] --> B["6 行くり返す"]
  B --> C["Bn: 段 = D AND 7<br>00h、10h: 列 0"]
  C --> D["144 回: BUSY を待ち<br>1 バイトをポート 41h へ"]
  D --> E["D を 1 増やす"]
  E --> B
```

液晶の表示 RAM の段と、画面の行は、表示開始ライン（`790Dh`、`YLINES`）だけずれています。ROM の `PRINT` で画面が上に流れると、このずれが変わります。`screen_show` は `YLINES` を見て段を決めるので、ROM の `PRINT` などと同じ所に絵が出ます。液晶の命令とデータは、ポート 40h（命令。読むとビット 7 が BUSY）と 41h（データ）です（[解析 5 章](../analysis/05_LCD.md)）。列は 1 バイト書くごとに右へ 1 つ進みます。

1 回の `screen_show` は約 52,800 サイクル、8 MHz で約 6.6 ミリ秒です（2026-12-04 に PC-G850V の ROM で `screen_show` だけを `call` で呼び、`run` が返したサイクル数。実験）。1 バイトあたり、BUSY を待つ `IN`、`RLCA`、`JR` と、`LD`、`OUT`、`INC`、`DJNZ` で約 59 ステートです。

## 10.3 キャラクタ（sprite.inc）

`sprite_draw` は、IX の `.spr` の A 番目のコマを、左上が (B, C) になるように仮想画面に描きます。壊すものは AF、BC、DE、HL です。`.spr` の形は [7.4](07_VSCODE_EXTENSION.md#spr) にあります。

1. y の 8 で割った余り（`sprite_shift`）と、上の端がある画面の行（`sprite_row`）を求める。
2. 1 コマのバイト数（幅 × 段 × 1 列のバイト数）を足し算で求め、コマ A の先頭を探す。
3. 段ごと、列ごとに、マスクと絵のバイト（マスクなしなら絵のバイトをマスクにも使う）を `sprite_column` に渡す。
4. `sprite_column` は、8 ドットを `sprite_shift` だけ下へずらして、行 `sprite_row` と次の行にまたがって書く。マスクの 1 の所を絵で置き換える。

右や下にはみ出した所は描きません。左や上にはみ出す位置（負の座標）には置けません。キャラクタは仮想画面に描くので、液晶に出すには `screen_show` を呼びます。

作業用の場所（`sprite_x`、`sprite_y`、`sprite_w`、`sprite_rows`、`sprite_step`、`sprite_row`、`sprite_shift`、`sprite_m`、`sprite_d`、`sprite_mm`、`sprite_dd`）は、ファイルの中の `DB`、`DW` です。作業用の場所は 1 組しかないので、割り込みの中から `sprite_draw` を呼ぶと、途中の値を壊します。

## 10.4 キー（pad.inc）

| 名前 | 値 | キー |
|---|---|---|
| `PAD_LEFT` | 01h | ← |
| `PAD_RIGHT` | 02h | → |
| `PAD_UP` | 04h | ↑ |
| `PAD_DOWN` | 08h | ↓ |
| `PAD_SPACE` | 10h | SPACE |
| `PAD_RETURN` | 20h | RETURN |
| `PAD_BREAK` | 80h | BREAK（ON） |

`pad_read` はキーを読んで、`pad_now`（押されているキー）と `pad_new`（前に読んだときは押されていなかったキー = `NOT 前の pad_now AND 今`）を決め、A = `pad_now` で返します。壊すものは AF、BC です。

| 読む所 | 方法 |
|---|---|
| ↓ ↑ SPACE | ポート 11h に 08h を書いて行 3 を選び、ポート 10h を読む（↓ 40h、↑ 80h、SPACE 20h） |
| ← → RETURN | 行 4（10h）。← 01h、→ 02h、RETURN 80h |
| BREAK | ポート 1Fh のビット 7 |

行を選んでから読むまで、`DJNZ` で 146 回待ちます。読んだあとはポート 11h を 0 に戻します（`pad_row`）。キーの行列は[解析 6 章](../analysis/06_KEYBOARD.md)にあります。

キーのポートを直接読むので、割り込みが止まっているとき（BASIC の `CALL` から入ったとき）に使います（`pad.inc` の説明）。スキルにも「BASIC の `CALL` から入ったとき、割り込みは止まっています。キーのポートを読むプログラムは `EI` しません」とあります。

`pad_wait_break` は BREAK が離されるまで待ちます。BREAK を押したまま `RET` で BASIC に戻ると、BASIC のプログラムが止まるからです（スキルの説明）。

## 10.5 名前だけのファイル（hardware.inc、keycode.inc）

`hardware.inc` は、I/O ポート（`PORT_KEY` 10h、`PORT_KEYROW` 11h、`PORT_TIMER` 14h、`PORT_INT` 16h、`PORT_OUT` 18h、`PORT_BREAK` 1Fh、`PORT_LCD` 40h、`PORT_LCDDATA` 41h、`PORT_PAGE` 69h など）、割り込みと入力のビット、液晶の命令（`LCD_PAGE` B0h、`LCD_START` 40h、`LCD_REVERSE` A7h など）、画面の大きさの名前です。値は[解析 4 章](../analysis/04_IO_PORTS.md)、[5 章](../analysis/05_LCD.md)、[6 章](../analysis/06_KEYBOARD.md)、[7 章](../analysis/07_SYSTEM.md)の表から写しました。ワークエリアの名前（`YLINES`、`CURPAGE` など）は `g850.inc` にあるので、ここには入れていません。

`keycode.inc` は、ROM のキーコード（8 × 行 + 列 + 1。[解析 6.6](../analysis/06_KEYBOARD.md#66-rom-のキーコード)）に `KEY_A` 09h、`KEY_SPACE` 1Eh、`KEY_RETURN` 28h、`KEY_BREAK` 51h のような名前を付けたものです。行列の 80 個と、`KEY_NONE`、`KEY_BREAK`、`KEY_MANY`（52h）、`KEY_SHIFT`（80h を足す）があります。`KEY2CHR` が返す文字でない値は、[解析 9.5.2](../analysis/09_ROM_ENTRIES.md#952-キーコードを文字に直す) で確かめたものだけを `CHR_` で入れました（`CHR_RETURN` 0Dh、`CHR_KEYWORD` FEh など）。

## 10.6 キーをキーコードで読む（pad.inc の pad_key）

`pad_key` は、A のキーコードのキーを押していれば Z = 0（A ≠ 0）で返します。壊すものは AF です。

1. `KEY_BREAK`（51h）なら、ポート 1Fh のビット 7 を返す。
2. ほかは、キーコード − 1 の下 3 ビットを列、上を行にする。列のビットを `pad_bit` で作る。
3. 行 0〜7 は `pad_row`（ポート 11h）で、行 8、9 はポート 12h に C1h、C2h を書いて読む（ビット 6、7 は ROM と同じく 1 のまま）。読んだあと 12h を C0h に戻す。
4. 読んだ列と列のビットの AND を返す。

## 10.7 文字（text.inc）と一部だけ送る（screen_part.inc）

`text_put` は、A の文字を仮想画面の `(text_row)` 行、`(text_x)` 列から 6 列に描き、`(text_x)` を 6 進めます。字の形は ROM の頁 4 のフォント（1 文字 5 バイト、先頭の番地は頁 4 の FFD4h。[解析 21 章](../analysis/21_FONT.md)）から写します。

| 手順 | 中身 |
|---|---|
| 1 | x が 139 以上なら何もしない（右端を越える）。10h〜F8h でない文字は空白（6 バイトの 0） |
| 2 | `LD A,I` で割り込みが許されていたかを控え、`DI` |
| 3 | ポート 69h に 4 を書いて頁 4 を C000h〜FFFFh に見せ、FFD4h の先頭 + (文字 − 10h) × 5 から 5 バイトを `LDIR` |
| 4 | ポート 69h に `CURPAGE`（7900h）を書いて頁を戻し、控えたとおりなら `EI` |
| 5 | 6 列目に 0（すき間） |

頁を切り替えるので、ルーチンは RAM に置きます。ROM のフォントの中身はファイルに入れていません。`number_draw` は HL を引き算のくり返しで 5 桁の文字にし、上の 0 を空白にしてから `text_put` で描きます。

`screen_part` は、A のビット 0〜5 の行について、段（`YLINES` + 行）と列 `(screen_part_x)` を液晶の命令で決め、仮想画面の `(screen_part_w)` バイトを、1 バイトごとに BUSY を待ってポート 41h へ送ります。行 1〜5 の全部（720 バイト）を送っても、`screen_show`（864 バイト）より短くなります。

## 10.8 始まりと終わり、時間、音（game.inc）

| ルーチン | 中身 | 壊すもの |
|---|---|---|
| `game_start` | `DI`、音を止める、`game_keys_up` | AF、B |
| `game_end` | 音を止める、`game_keys_up`、ROM の `PUTCHRS` で空白を 144 個（画面と ROM の覚えている文字を消す） | AF、BC、DE、HL |
| `game_key_any` | ポート 11h に FFh、12h に C3h を書いて全部の行を選び、10h と 1Fh のビット 7 を読む。何か押していれば Z = 0 | AF、B |
| `game_keys_up` | `game_key_any` が Z = 1 になるまで待つ | AF、B |
| `game_wait` | A × 約 10 ミリ秒（`DJNZ` 256 回 × 24 で 80,000 ステートほど。24 は `(CPU_KHZ + 167) / 334`） | AF、BC |
| `sound_tone` | ポート 18h のビット 7、6 を上げ下げして、HL（半周期の長さ）の音を DE 回。1 周期は 52 × HL + 110 ステート。BREAK で止まる | AF、BC、DE |
| `sound_off` | ポート 18h のビット 7、6 を 0 に（ほかのビットは残す） | AF |

`game_start` がキーを待つのは、BASIC で `CALL &H100` と打った RETURN が、機械語が動き始めたときにはまだ押されているからです。`game_end` が待つのは、押したままのキーが BASIC の入力に入ったり、BREAK でプログラムが止まったりしないためです（[講座 7 回](../course/07_ROM_CALLS.md)、[9 回](../course/09_KEYBOARD.md)）。

時間はタイマ（ポート 14h、約 0.39 秒ごと）では粗すぎるので、ステートを数えて待ちます。エミュレータは 8 MHz で、実機（PC-G850VS で曲を録音して測ると約 8.03 MHz）とほぼ同じなので、待つ時間もほぼ同じです（[解析 7 章](../analysis/07_SYSTEM.md)）。`game_wait` の 10 回は、2026-12-04 にエミュレータで 803,263 サイクル（約 0.1 秒）でした（実験）。

## 10.9 乱数（random.inc）

`random` は、16 ビットの `random_seed` を右へ 1 ビットずらし、出たビットが 1 なら上のバイトと B4h の XOR をとる、を 8 回して、下のバイトを A に返します（B400h の LFSR。0 以外の 65535 個を一回りする）。講座 12 回のゲームの `RND8` と同じ計算です。`random_below` は `random` × C の上の 8 ビットを返すので、割った余りより偏りが少なくなります。

## 10.10 確かめ方

| テスト | 確かめること |
|---|---|
| 「every include file assembles, and says what it is on its first line」 | PC-G850 の 10 のファイルを全部 `INCLUDE` したソース（名前だけの 3 つは先頭、ほかは `RET` の後ろ）が、内蔵アセンブラでエラーなくアセンブルできる（名前が 1 つもぶつからない）。PC-E200 / E220 と PC-G815 の組み合わせも同じ（10.12）。1 行目の形。CR がない |
| 「screen.inc, sprite.inc and pad.inc draw and read the keys, in the emulator」 | エミュレータのコマンドライン `pokecom-g850` で、背景の `.lcd` と 2 つの `.spr`（マスクあり・なし、画面の端にはみ出すもの）を描き、液晶の PNG と期待した絵を 1 ドットずつ比べる。先に BASIC で `PRINT` を 9 回して `YLINES` を 0 以外にしておく。キーを押して `pad_now` と `pad_new` を読む |
| 「text.inc, screen_part.inc, random.inc, game.inc and pad_key work as they say, in the emulator」 | `g850dbg` とテストのファイルの仕組み（[11 章](11_EXTENSION_TESTS.md)）で、`text_draw` と `number_draw` の字が ROM の `PRINT` の字と同じか（液晶から `LDPSTR` で読み戻して比べる）、`screen_part` が選んだ四角だけを送るか（絵）、`random_below` の範囲、`pad_key` で行 1・3・9 のキーと BREAK、`game_start` と `game_end`、`game_wait` と `sound_tone` の長さ（決めたサイクル数の中で戻り、少し短い数では戻らない） |
| 「new programs in the emulator」の game | テンプレートのゲーム（`game.inc` と `random.inc` も使う）が、キーで動き、星を取り、BASIC に戻る |
| 「examples and samples」 | `Samples/Assembler/ScreenDemo` のテスト 14 件が、全部のルーチンのファイルを使ったプログラムで、絵と動きを確かめる（[ツール 27 章](../tools/27_SAMPLES.md)） |
| 「assembly definitions」の「knows the names of every include file of inc/, and what they are」 | 全部のファイルの名前が定義へ移動で見つかり、ルーチンの説明がすぐ上のコメントの行から取れる |

エミュレータを使うテストは、エミュレータのコマンドライン `pokecom-g850`、または `g850dbg` とコアと ROM がないと飛ばします。

| 「e200.inc and g815.inc」 | [10.12](#1012-pc-e200--e220-と-pc-g815) の確かめ方 |

## 10.11 変更の手順

### INCLUDE ファイルを足す

1. `inc/` に置く。1 行目を `; 名前.inc: 説明` にし、改行は LF にする。
2. 名前に、ファイルに固有の前置きを付ける。
3. `src/test/include.test.ts` の「every include file assembles」のソースに `INCLUDE` を足す。エミュレータで動きを確かめるテストも足す。
4. 「INCLUDE ファイルをコピー」の一覧は `inc/` のファイルから作るので、足すだけで出ます。
5. スキルの `references/game.md` と、[ツール 26 章](../tools/26_INCLUDE_FILES.md)に足す。

### 処理を速くする

液晶へ送る量を減らすのがいちばん効きます。速さの考え方は[解析 27 章](../analysis/27_SPEED.md)と[講座 14 回](../course/14_SPEED.md)にあります。直したら、テストで絵が 1 ドットも変わらないことを確かめます。

## 10.12 PC-E200 / E220 と PC-G815

2026-12-02 に足しました。PC-E200 / E220 と PC-G815 も Z80 で、ROM の呼び出し口の表（頁 0 の BC00h〜BFFFh）の並びは PC-G850 と同じです。液晶と、その命令のポートが違います。

| ファイル | 中身 |
|---|---|
| `e200.inc`、`g815.inc` | `g850.inc` と `hardware.inc` に当たる名前（ROM の呼び出し口、`FARCALL`、ワークエリア、ポート、液晶の命令、画面の大きさ、`CPU_KHZ`）。`Assembler/include` にも同じものを置く |
| `screen_e200.inc`、`screen_g815.inc` | `screen.inc` の機種版。仮想画面は 144 × 32 点（576 バイト）、`screen_rows` は 4 |
| `text_e200.inc`、`text_g815.inc` | `text.inc` の機種版。行は 0〜3 |
| `screen_part_e200.inc`、`screen_part_g815.inc` | `screen_part.inc` の機種版。仕事は `screen_send`（`screen_show` も使う）がする |

`keycode.inc`、`sprite.inc`、`pad.inc`、`game.inc`、`random.inc` は 3 つの機種で同じファイルです。キーコードはキーの場所の番号なので同じで、`pad.inc` はポート 10h〜12h を読みます（ROM の動きと、テストの `pad_key`・`pad_read` で確かめた。実験）。`sprite.inc` は `screen_rows` で下の端を決め、`game.inc` は `CPU_KHZ` で待つ回数（`(CPU_KHZ + 167) / 334`）を、`LCD_ROWS × LCD_COLUMNS` で `game_end` が消す文字の数を決めます。`hardware.inc` と `screen.inc` は `CPU_KHZ`（今は 8000。2026-12-03 に 9000 から変えた）と `screen_rows`（6）を足しただけで、PC-G850 の動きは変わりません（「include files」のテストと `ScreenDemo` のテスト。実験）。

### 名前の選び方

`e200.inc`、`g815.inc` には、ROM を読んだうえで、エミュレータで呼んで確かめた名前だけを入れました。逆アセンブルの結果はリポジトリの外に置き、ファイルにもテストにも写していません。

| 決まり | 内容 |
|---|---|
| 同じ番地・同じ働きなら `g850.inc` と同じ名前 | テスト「name the ROM's entries as g850.inc does where the address is the same」が、BC00h 以降の名前と番地を `g850.inc` と突き合わせる |
| 確かめられなかったものは入れない | PC-G850 の `INSLN`（E を桁でなく使い、0 では画面を消した）と `BEEP`（PC-E200 で見つからず、E220・G815 では呼んで確かめていない）、ワークエリアの `CURX`・`CURY` は入れていない |
| エミュレータの速さを `CPU_KHZ` に | PC-E200 / E220 と PC-G815 は 4000（[8 章](08_DEBUG_SERVER.md)の `cpuHz`）。実機の速さは確かめていない |

### 液晶へ送る

どちらの機種も、液晶の段 (YLINES + r) AND 7 が行 r の左半分を、段 (YLINES + r + 4) AND 7 が右半分を右の端から左へ受け持ちます。`screen_send` は行ごとに左半分（`screen_left`）と右半分（`screen_right`）を送ります。

| 機種 | 左半分（x 0〜71） | 右半分（x 72〜143） |
|---|---|---|
| PC-E200 / E220 | 液晶の列 = 桁 × 5 + 桁の中の列。x を 6 で割った余りが 5 の列は送らない | 液晶の列 = (23 − 桁) × 5 + 4 − 桁の中の列。すき間の列から始まるときは同じ桁の列 4 から |
| PC-G815 | x 0〜59 は左の制御部の列 x、60〜71 は右の制御部の列 x − 60 | x 84〜143 は左の制御部の列 143 − x、72〜83 は右の制御部の列 83 − x |

PC-G815 の `screen_put` は、制御部が替わるか列が続かないときだけ、段と列の命令を出し直します。PC-E200 で、右半分をすき間の列（x = 143 など）から送り始めると、液晶の列が −1 になって表示開始の命令（FFh）を送ってしまい、画面が回っていました。今は同じ桁の列 4 から始めます（テストで見つけて直した。実験）。

### 確かめ方

| テスト | 確かめること |
|---|---|
| 「include files」の「every include file assembles」 | PC-G850、PC-E200 / E220、PC-G815 のそれぞれの組み合わせ（名前だけのファイルを先頭、ルーチンを後ろ）が、エラーなくアセンブルできる。`inc/` のファイルがどれかの組み合わせに入っている |
| 「e200.inc and g815.inc」の「the names work as they say on the … ROM」 | PC-E200、PC-E220、PC-G815 の ROM で、名前を 1 つずつ呼ぶ（17〜19 件）。`PUTCHR`・`PUTCHRX`・`PRINT`（戻り値とスクロール）・`PUTCHRS`・`SCROLL`・`WRPSTR` と `LDPSTR`・`LCDINIT`・`LCDSTART`・`INDDRAW`・`CLSPROMPT`・`GETCHR`・`GETKEY`・`INKEY`・`KEYSCAN`・`KEY2CHR`・`BRKCHK`・`FARCALL` と `CURPAGE` と `PORT_PAGE`・`BASSTART` と `BASEND`・`FIXVAR`、PC-G815 では `LCDRDPT`・`LCDWRPT`・`LCDOFF` |
| 同じく「the routines draw, write and read the keys on the … ROM」 | 3 回スクロールした後の `screen_show`・`screen_pset`・`screen_preset`・`screen_point`・`sprite_draw` の絵、`screen_part`（左右にまたがる四角）の絵、`text_draw`・`number_draw` と `PRINT` の字（`LDPSTR` で読み戻す）、`pad_key`・`pad_read`・`game_start`・`game_end`、`game_wait`・`sound_tone` の長さ、`random_below` |
| 同じく「name the ROM's entries as g850.inc does …」「are the ones of Assembler/include」 | 名前と番地が `g850.inc` と食い違わない。`inc/` と `Assembler/include` の中身が同じ |
| 「the machine told by the INCLUDE」 | INCLUDE から機種を決める仕組み（[7.6](07_VSCODE_EXTENSION.md#76-設定と探す順番)、[ツール 19.3](../tools/19_COMMAND_LINE_G850.md#193-エミュレータと-rom-の探し方)） |
| 「examples and samples」 | `Samples/Assembler/E200`、`G815` のテスト（その機種の ROM がないときは数えない） |

絵の期待値は、テストのソースの中で計算します（PC-E200 では液晶に無い点を消して比べる）。ROM のフォントの形は期待値に入れず、ROM の `PRINT` で出した字を液晶から読み戻して比べます。ROM がないテストは飛ばします。PC-E220 の ROM は、環境変数 `G850_E220_ROM` か、ROM のフォルダの `PC-E220.ROM` で渡します。

エミュレータの液晶の読み（ポート 5Bh、57h）は、列 0 から読むと 0 を返して列が進みません（`inport_e200` の作り）。そのため `LDPSTR` を桁 0 から呼ぶと 0 ばかりになるので、テストは桁 1 から読みます。実機は確かめていません。

## まとめ

| 覚えること | 内容 |
|---|---|
| 置き場所 | `g850.inc`、`hardware.inc`、`keycode.inc` は先頭、ほかはプログラムの後ろ |
| 仮想画面 | `.lcd` と同じ 864 バイト。`screen_show` が `YLINES` を見て送る |
| キャラクタ | `.spr` のコマを、マスクで重ねて描く |
| キー | ポート 11h で行を選び 10h を読む。割り込みを止めて使う。`pad_key` はキーコードでどのキーでも |
| 文字 | ROM の頁 4 のフォントを、頁を切り替えて写す |
| 時間 | ステートを数えて待つ（8 MHz で約 10 ミリ秒 × A。`CPU_KHZ` で 4 MHz の機種にも合わせる） |
| PC-E200 / E220、PC-G815 | `e200.inc`・`g815.inc` と `screen`・`text`・`screen_part` の機種版。ほかは同じファイル |

## 次に読むもの

- [テストの実行](11_EXTENSION_TESTS.md)
- [ツール 17 章](../tools/17_VSCODE_EXTENSION.md): テンプレートとドットエディタの使い方
- [ツール 26 章](../tools/26_INCLUDE_FILES.md): INCLUDE ファイルの使い方
- [ツール 28 章](../tools/28_GAME.md): ゲームを作る
