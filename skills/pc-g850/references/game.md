# ゲームを作る

<!-- Copied from pc-e500_tools/skills/pc-e500/references/game.md (2026-12-01, updated 2026-12-02) and made over for the PC-G850 (Z80). -->

テンプレートの `game` から始めます（背景 `.lcd`、キャラクタ `.spr` 2 つ、キー、当たり判定、点数、音が入っています）。**市販のゲームの名前、キャラクタ、面をまねません。**

## 流れ

仮想画面（RAM の 864 バイト）に毎コマ描いて、まとめて液晶に送ります。拡張機能の INCLUDE ファイルだけで作った骨組みです（エミュレータで、→ で動き、BREAK で BASIC に戻ることを確かめた）。

```asm
; INCLUDE ファイルだけで作る小さなゲームの骨組み
        INCLUDE "g850.inc"      ; 名前だけなので先頭に置ける
        INCLUDE "hardware.inc"
        INCLUDE "keycode.inc"
        ORG     0100H
START:  CALL    game_start      ; 割り込みを止め、CALL の ENTER が離されるまで待つ
        LD      A,60
        LD      (PX),A
LOOP:   CALL    pad_read        ; A = 押されているキー
        BIT     7,A             ; PAD_BREAK
        JR      NZ,QUIT
        AND     PAD_RIGHT
        JR      Z,DRAW
        LD      HL,PX
        INC     (HL)
DRAW:   CALL    screen_clear    ; 背景の絵なら LD HL,絵 / CALL screen_load
        XOR     A
        LD      (text_x),A      ; 点の x
        LD      (text_row),A    ; 行
        LD      HL,TITLE
        CALL    text_draw
        LD      HL,(SCORE)
        CALL    number_draw     ; 右詰め 5 桁
        LD      A,(PX)
        LD      B,A             ; x
        LD      C,24            ; y（左上）
        XOR     A               ; コマ 0
        LD      IX,WALK
        CALL    sprite_draw
        CALL    screen_show     ; 液晶へ
        LD      C,10
        CALL    random_below    ; A = 0〜9
        LD      E,A
        LD      D,0
        LD      HL,(SCORE)
        ADD     HL,DE
        LD      (SCORE),HL
        LD      A,3
        CALL    game_wait       ; 約 30 ミリ秒
        JR      LOOP
QUIT:   LD      HL,348          ; 約 440 Hz
        LD      DE,44           ; 0.1 秒
        CALL    sound_tone
        CALL    game_end        ; 音を止め、キーが離されるまで待ち、画面を消す
        RET
PX:     DB      0
SCORE:  DW      0
TITLE:  DB      "SCORE ",0
        INCLUDE "game.inc"      ; ルーチンなので最後の RET の後に置く
        INCLUDE "random.inc"
        INCLUDE "pad.inc"
        INCLUDE "screen.inc"
        INCLUDE "sprite.inc"
        INCLUDE "text.inc"
WALK:   INCBIN  "walk.spr"
screen: DS      864             ; 仮想画面（この名前で取る）
        END
```

INCLUDE ファイルは拡張機能の `inc` にあり、コピーしなくても `INCLUDE` できます（拡張機能の「INCLUDE ファイルをコピー」で隣にコピーもできる）。`g850asm` では `-I` でその場所を指します。中に変数（`DB`）とルーチンを持つものは、プログラムの後ろ（最後の `RET` の後）に置きます。名前だけのもの（`g850.inc`、`hardware.inc`、`keycode.inc`）は先頭に置けます。テンプレートの `game`（`g850 new 名前 --kind game`）は `screen.inc`、`sprite.inc`、`pad.inc`、`game.inc`、`random.inc` を使います。

## INCLUDE ファイル

| ファイル | 中身 | 要るもの |
|---|---|---|
| `g850.inc` | ROM の呼び出し口とワークエリアの名前（`EQU` だけ） | − |
| `hardware.inc` | I/O ポート、液晶の命令、ビットの名前（`EQU` だけ） | − |
| `keycode.inc` | キーコードの名前 `KEY_A`、`KEY_RETURN`、`KEY_BREAK` など（`EQU` だけ） | − |
| `screen.inc` | 仮想画面（`screen: DS 864` を自分で取る）と液晶へ送る | `g850.inc` |
| `screen_part.inc` | 仮想画面の四角い一部だけを送る | `screen.inc` |
| `sprite.inc` | `.spr` のキャラクタを仮想画面に描く | `screen.inc` |
| `text.inc` | 仮想画面に文字（ROM のフォント）と数を描く | `screen.inc` |
| `pad.inc` | ゲーム用のキー（同時押し、押し続け） | − |
| `random.inc` | 乱数（16 ビットの LFSR） | − |
| `game.inc` | 始まりと終わり、時間待ち、音 | `g850.inc`、`hardware.inc` |

PC-E200 / E220 では `g850.inc` と `hardware.inc` の代わりに `e200.inc` を、`screen.inc`、`text.inc`、`screen_part.inc` の代わりに `screen_e200.inc`、`text_e200.inc`、`screen_part_e200.inc` を使います（PC-G815 は `g815.inc` と `*_g815.inc`）。画面は 144 × 32 点（`screen: DS 576`、行 0〜3）です。`e200.inc` か `g815.inc` を INCLUDE すると、F5、テスト、`g850 run`、`g850 test` はその機種の ROM で動きます。

## 呼ぶもの

| 名前 | 渡す | 働き | 壊すもの |
|---|---|---|---|
| `screen_clear` | − | 仮想画面を消す | AF、BC、DE、HL |
| `screen_load` | HL = 864 バイト（`.lcd`） | 絵を仮想画面へ | AF、BC、DE、HL |
| `screen_show` | − | 仮想画面を液晶へ（`YLINES` を見る。BUSY を待つ。約 53,000 サイクル、8 MHz で約 6.6 ミリ秒） | AF、BC、DE、HL |
| `screen_part` | `(screen_part_x)` = 左端、`(screen_part_w)` = 幅、A = 送る行のビット（ビット 0〜5 が行 0〜5） | 四角い一部だけを液晶へ | AF、BC、DE、HL |
| `screen_pset` / `screen_preset` | B = x（0〜143）、C = y（0〜47） | 点を点ける / 消す。外なら何もしない | AF、HL |
| `screen_point` | B、C | 点いていれば Z = 0 | AF、HL |
| `screen_addr` | A = 行（0〜5）、C = 列 | HL = 仮想画面のバイトの番地 | AF |
| `sprite_draw` | IX = `.spr`、A = コマ、B = x、C = y（左上） | キャラクタを描く。右と下にはみ出た所は描かない。負の座標は不可 | AF、BC、DE、HL |
| `text_draw` | HL = 0 で終わる文字列、`(text_x)` = 点の x、`(text_row)` = 行 | 文字を描く（1 文字 6 点進む。右端を越える文字は描かない） | AF、BC、DE |
| `text_put` | A = 文字 | 1 文字描く | AF、BC、DE |
| `number_draw` | HL = 0〜65535 | 右詰め 5 桁で描く（上の 0 は空白） | AF、BC、DE、HL |
| `pad_read` | − | A = `(pad_now)` 押されているキー、`(pad_new)` 今押されたキー | AF、BC |
| `pad_key` | A = キーコード（`KEY_` の名前） | そのキーを押していれば Z = 0 | AF |
| `pad_wait_break` | − | BREAK が離されるまで待つ | AF |
| `random` | − | A = 0〜255 の乱数。`random_seed`（2 バイト、0 以外）を変えると別の並び | AF、B |
| `random_below` | C = 1〜255 | A = 0〜C−1 の乱数 | AF、B |
| `game_start` | − | 割り込みを止め、音を止め、全部のキーが離されるまで待つ。最初に 1 回 | AF、B |
| `game_end` | − | 音を止め、全部のキー（BREAK を含む）が離されるまで待ち、画面を消す。BASIC に戻る前に 1 回 | AF、BC、DE、HL |
| `game_key_any` | − | 何かキー（BREAK を含む）を押していれば Z = 0 | AF、B |
| `game_wait` | A = 回数 | A × 約 10 ミリ秒待つ（回数は `hardware.inc` の `CPU_KHZ` = 8000 から決める） | AF、BC |
| `sound_tone` | HL = 半周期の長さ N、DE = 波の数 | 四角い波の音。8,000,000 ÷ (52 × N + 110) Hz（N = 348 で約 440 Hz）。BREAK で止まる | AF、BC、DE |
| `sound_off` | − | 音の線を下げる | AF |

`pad_now` のビット: `PAD_LEFT` 01h、`PAD_RIGHT` 02h、`PAD_UP` 04h、`PAD_DOWN` 08h、`PAD_SPACE` 10h、`PAD_RETURN` 20h、`PAD_BREAK` 80h。

`text.inc` は ROM の頁を切り替えてフォントを読むので、RAM（`0100h` など）に置いたプログラムから呼びます。

背景、玉、文字を描き、変わった所だけを `screen_part` で送る例が、pc-g850_tools の `Samples/Assembler/ScreenDemo` にあります（テスト付き）。

## ファイル

| ファイル | 形 |
|---|---|
| `.lcd`（864 バイト） | 画面の 6 行を上から。1 行は 144 バイト（列が左から）、1 バイトは縦 8 ドットでビット 0 が上。`screen_load` にも `WRPSTR` にもそのまま渡せる |
| `.pixels`（6912 バイト） | 1 ドット 1 バイト、行ごと（0 が消灯）。ドット絵エディタで開ける |
| `.spr` | バイト 0 = 幅（1〜64）、1 = 高さ ÷ 8（1〜4）、2 = コマの数、3 = 1 ならマスクあり。続けてコマ。1 コマは縦 8 ドットの段が上から、段の中は列が左から。マスクありは 1 列 2 バイト（マスク、絵）で、マスクの 1 の所に絵を描く（絵の 0 は消灯）。マスクなしは絵の 1 の所だけを点ける |

絵は拡張機能のドット絵エディタ（「新しいドット絵を作成」）で描きます。選んだ所を DB の行や `GPRINT` の行としてコピーもできます。

## 速さの目安

テンプレートの `game` は、エミュレータ（8 MHz）で 1 秒に約 23 コマでした（背景の写し、キャラクタ 2 つ、`screen_show`、約 30 ミリ秒の待ち。`g850 run --seconds` を変えて `COUNT` の増え方から測った）。動かすものを増やすときは、エミュレータでコマの数（テンプレートの `COUNT`）を数えて確かめます。実機の速さは確かめていません。

## 速くする（1 秒に 30 コマを超えたいとき）

上の流れで足りないときだけ使います。測った値と説明は `docs/analysis/27_SPEED.md` にあります（T はステート数。エミュレータも実機も 1 秒約 8,000,000 T。時間は 8 MHz の値を見ます。資料に 9 MHz の時間が残っていれば、その 9/8 倍が 8 MHz の時間です）。

| 仕事 | ROM を使う | 自分で書く |
|---|---|---|
| 1 画面（864 バイト）を送る | `PRINT` で 144 文字 194,300 T | 1 バイトずつ BUSY を待つループ 52,297 T（`screen_show` はこの形、8 MHz で約 6.5 ミリ秒）、`OTIR` 18,601 T |
| キーを読む | `INKEY` 23,719 T | 1 行 2,114 T（`pad_read`） |
| 1 行スクロール | 102,652 T | 3,540 T（表示開始ラインを動かす） |

- **変わった所だけ送る**: 8 × 8 ドットの絵 1 つなら、場所の命令と 8 バイトで約 530 T（BUSY を待つ形）。画面全体を毎回送らない。
- **BUSY を待つ**: エミュレータは液晶の BUSY を真似しないので、`OTIR` で詰めて送っても崩れません。実機で取りこぼさない間隔は測っていないので、BUSY を待つ形を使います。
- **測る**: `g850` はサイクル数を出しません。重いルーチンを `"call"` のテストにし、`"maxCycles"` を予算にします（超えると `… サイクル以内に戻りませんでした（PC=…）` で失敗し、止まった所も分かる）。

## 確かめ方

- `g850 run game.asm --seconds 2 --keys SPACE,wait:2,RIGHT --png s.png` の PNG を見ます。見せたい画面（タイトル、プレイ中、終わり）は `screens/` に残します。
- `--keys ON/BRK` で `ended` になる（BASIC に戻れる）ことを確かめます。BREAK を押したまま戻っていないかも見ます。
- 変数はラベルで読めます（`--memory SCORE:1`）。テストでは `"memory": { "FACEX": [10] }` で入れて調べます（[testing.md](testing.md)）。1 回ぶんの動きを `RET` で終わるルーチンに分けておくと、そのまま `"call"` で呼べます。
- テストに、タイトルの `picture`、`ON/BRK` で戻る、計算のルーチン（当たり判定、得点）を入れます。
- 大きさは `g850 bin` で見ます。機械語エリア（`0100h`〜`76FFh`）を越えると知らせが出ます。BASIC のプログラムやファイルが多いと `USER` で取れる場所が減るので、大きいものは利用者に空きを確かめてもらいます。
