# 28. ゲームを作る

この章は、拡張のテンプレート「キャラクタを動かすゲーム」から始めて、INCLUDE ファイルを使ったゲームを作る手順です。テンプレートを読み、絵を変え、点数の出し方を変え、テストを書くところまで進みます。INCLUDE ファイルの一覧は [26 章](26_INCLUDE_FILES.md)、機械語でゲームを一から作る考え方は[講座 12 回](../course/12_GAME.md)にあります。

[目次へ戻る](README.md)

## この章で分かること

- テンプレートからゲームを作る手順と、できるファイル
- 1 コマの流れと、プログラムの読み方
- 絵とキャラクタの変え方
- 点数を仮想画面に描く変え方
- ゲームのテストの書き方

この章の（実験）は、2026-12-02 に Windows 11 で、`g850 new` で作ったゲームを `g850 run` と `g850 test` で PC-G850V の ROM で動かして確かめたものです。

## 28.1 始める

VS Code のエクスプローラーでフォルダを右クリックし、「PC-G850」→「新しいプログラムを作成」→「キャラクタを動かすゲーム」を選んで名前（英字で始まる 8 文字まで）を打ちます。ターミナルでは次のとおりです（[19 章](19_COMMAND_LINE_G850.md)）。

```text
g850 new star --kind game
```

| ファイル | 中身 |
|---|---|
| `star.asm` | ゲームの本体 |
| `star.lcd` | 背景（144 × 48 ドット） |
| `starp.spr` | 自分の顔（8 × 8 ドット、2 コマ） |
| `stars.spr` | 星（8 × 8 ドット） |

`star.asm` を開いて `F5` を押すと、エミュレータで動きます。矢印キーで顔を動かして星を取ると、右上の点数が 1 増え、短い音が鳴って星が別の所に出ます。BREAK（ON）で画面が消えて BASIC に戻ります。

実機で動かすときは、`g850 bin star.asm` が出す `USER` で場所を取ります。テンプレートのままなら 2,763 バイト（`0100h`〜`0BCAh`）で、`USER0BCA` 以上です（実験）。

## 28.2 1 コマの流れ

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  S["START<br>game_start、顔を真ん中に、NEWSTAR"] --> L["LOOP<br>pad_read"]
  L --> B{"BREAK か"}
  B -->|はい| Q["QUIT<br>game_end（画面を消して BASIC へ）"]
  B -->|いいえ| M["MOVE<br>矢印の向きに 2 ドット"]
  M --> C["CATCH<br>星に重なれば点、SOUND、NEWSTAR"]
  C --> D["DRAW<br>背景、星、顔を仮想画面に描いて送る"]
  D --> T["TICK<br>game_wait（約 30 ミリ秒）"]
  T --> L
```

1 コマごとに、仮想画面に背景を写し、星と顔を描いてから、`screen_show` で液晶にまとめて送ります。液晶に直接 1 つずつ描くより、ちらつきません。

## 28.3 プログラムを読む

### 使う INCLUDE ファイル

| ファイル | 使うもの |
|---|---|
| `g850.inc`、`hardware.inc` | ROM とポートの名前（先頭） |
| `screen.inc`、`sprite.inc` | `screen_load`、`screen_show`、`sprite_draw` |
| `pad.inc` | `pad_read`、`pad_now`、`PAD_BREAK` |
| `game.inc` | `game_start`、`game_wait`、`sound_tone`、`game_end` |
| `random.inc` | `random_below` |

### 変数

| 名前 | 大きさ | 中身 |
|---|---|---|
| `FACEX`、`FACEY` | 1 ずつ | 顔の左上（x 0〜136、y 0〜40）。この順に並べ、`LD HL,(FACEX)` で 2 つを読む |
| `STARX`、`STARY` | 1 ずつ | 星の左上 |
| `SCORE` | 1 | 点数 |
| `COUNT` | 1 | コマの数。8 コマごとに顔の絵を変えるのに使う |

### ルーチン

| ルーチン | すること |
|---|---|
| `MOVE` | `pad_now` のビットを見て、顔を `STEP`（2 ドット）ずつ動かす。画面の端で止める |
| `CATCH` | 顔と星の x と y の差がどちらも 6 未満なら、`SCORE` を 1 増やし、`SOUND` を鳴らし、`NEWSTAR` へ続く |
| `NEWSTAR` | `random_below` で、星を x 0〜136、y 0〜40 のどこかに置く |
| `DRAW` | `screen_load` で背景、`sprite_draw` で星（コマ 0）と顔（`COUNT` のビット 3 でコマ 0 か 1）、`screen_show` で送り、ROM の `PRINT` で点数を 0 行 21 桁に出す |
| `TICK` | `COUNT` を 1 増やし、`game_wait` で 3 × 約 10 ミリ秒待つ |
| `SOUND` | `sound_tone` で短い音（半周期 20、60 波） |

`game_start` は、`CALL &H100` を打った RETURN が離されるまで待ちます。待たないと、最初の `pad_read` でまだ押されている RETURN を読みます。`game_end` は、BREAK が離されるまで待ってから画面を消します。BREAK を押したまま BASIC に戻ると、プログラムが止まってしまうからです（[26 章](26_INCLUDE_FILES.md)）。

## 28.4 絵を変える

`star.lcd`、`starp.spr`、`stars.spr` を開くと、ドットエディタが出ます（[22 章](22_DOT_EDITOR.md)）。保存してから `F5` を押すと、新しい絵で動きます。ソースは `INCBIN` で読み込むので、書き換えは要りません。

| ファイル | 気をつけること |
|---|---|
| `.lcd` | 864 バイトのまま。点数を出す右上（0 行の 21〜23 桁）は空けておく |
| `.spr` | 8 × 8 ドットのまま使う。大きさを変えたら、`MOVE` の端（`MAXX`、`MAXY`）と `CATCH` の差（6）も直す |
| 顔の 2 コマ | `DRAW` が 8 コマごとに入れ替える。マスクありなので、背景の上に透明の所を残して描ける |

## 28.5 点数を仮想画面に描く

テンプレートは、点数を ROM の `PRINT` で液晶に直接書きます。`text.inc` を使うと、点数も仮想画面に描けるので、ほかの絵と一緒に 1 回で送れます。`DRAW` の `CALL screen_show` から後ろを、次のように変えます。

```asm
        LD      A,114           ; 点数を仮想画面の右上に 5 桁で
        LD      (text_x),A
        XOR     A
        LD      (text_row),A
        LD      A,(SCORE)
        LD      L,A
        LD      H,0
        CALL    number_draw
        JP      screen_show
```

ファイルの後ろの `INCLUDE` に 1 行足します。

```asm
        INCLUDE "text.inc"      ; 文字と数
```

アセンブルすると 2,920 バイト（`0100h`〜`0C67h`）になり、右上に `    0` の形で点数が出ました（実験）。`DIGIT` と `DIGITS` は使わなくなるので、消してもかまいません。

## 28.6 テストを書く

ゲームのルーチンも、テスト（[18 章](18_TESTS.md)）で確かめられます。`star.g850test.json` の例です。28.5 の変更をしたあとで、4 件とも通りました（実験）。

```json
{
  "program": "star.asm",
  "tests": [
    { "name": "星に重なると 1 点", "call": "CATCH", "memory": { "FACEX": [10, 10], "STARX": [12, 14], "SCORE": [0] }, "expect": { "memory": { "SCORE": [1] } } },
    { "name": "離れていれば点は増えない", "call": "CATCH", "memory": { "FACEX": [10, 10], "STARX": [16, 10], "SCORE": [0] }, "expect": { "memory": { "SCORE": [0] } } },
    { "name": "点数を右上に描く", "call": "DRAW", "memory": { "SCORE": [42] }, "expect": { "screen": "42" } },
    { "name": "BREAK で戻る", "basic": "CALL &H100", "keys": ["wait:1", "ON/BRK"], "expect": { "state": "ended" } }
  ]
}
```

| テスト | 書き方 |
|---|---|
| 1 件目、2 件目 | `FACEX` から 2 バイト（x、y）、`STARX` から 2 バイトを置いて `CATCH` を呼ぶ |
| 3 件目 | `DRAW` を呼び、液晶の文字に `42` があるかを見る |
| 4 件目 | BASIC で `CALL &H100` を打ち、1 秒待って BREAK を押す。BASIC に戻れば `ended` |

`MOVE` のように `pad_now` を見るルーチンは、`memory` で `pad_now` を置いてから呼ぶと、キーを押さずに確かめられます。

## 28.7 もっと大きな例

| 例 | 見どころ |
|---|---|
| `Samples/Assembler/ScreenDemo`（[27 章](27_SAMPLES.md)） | `text.inc` の見出し、`screen_part` で変わった所だけ送る、`IX` で玉を並べて持つ、SPACE で玉を足す |
| `Samples/Assembler/Tutorial/12_game.asm`（[講座 12 回](../course/12_GAME.md)） | INCLUDE ファイルを使わず、液晶に直接 8 × 8 の絵を描く岩よけのゲーム。乱数、だんだん速く、ゲームオーバー |

## 28.8 気をつけること

| こと | 理由 |
|---|---|
| `INCLUDE` の置き場所 | ルーチンのファイルは最後の `RET` の後ろ。`ORG` の直後に置くと、`CALL &H100` でそのルーチンから動き出してしまう |
| `screen: DS 864` を忘れない | 仮想画面は自分で取る。ないと `screen` が見つからないエラーになる |
| キャラクタを負の座標に置かない | `sprite_draw` は右と下のはみ出しだけ切る。左と上は 0 で止める |
| 時間は CPU の速さで決まる | `game_wait` は命令を数えて待つ（`hardware.inc` の `CPU_KHZ` は 8000）。エミュレータは 8 MHz、実機の PC-G850VS も約 8 MHz（約 8.03 MHz と測った）なので、ほぼ同じ速さで動く。ほかの機種の実機は測っていない |
| 機械語の領域 | 大きくなったら `g850 bin` が出す `USER` に合わせて確保し直す |

## まとめ

- テンプレート「キャラクタを動かすゲーム」から始め、`F5` で動かしながら直す。
- 1 コマは「キーを読む、動かす、当たりを調べる、仮想画面に描いて送る、待つ」。
- 絵はドットエディタで変え、点数などの文字は `text.inc` で仮想画面に描ける。
- ルーチンは `call` と `memory` のテストで確かめる。

## 根拠の印

| 印 | 意味 |
|---|---|
| （実験） | この章を書いた PC で、`g850 new`、`g850 bin`、`g850 run`、`g850 test` を PC-G850V の ROM で動かして確かめた |

## 次に読むもの

- [INCLUDE ファイル](26_INCLUDE_FILES.md): ルーチンの一覧
- [サンプル](27_SAMPLES.md): `ScreenDemo`
- [講座 12 回](../course/12_GAME.md): ゲームを一から作る
