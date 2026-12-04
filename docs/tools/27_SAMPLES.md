# 27. サンプル

この章は、リポジトリの `Samples` フォルダにあるサンプルの一覧と動かし方です。どのサンプルにもテスト（`*.g850test.json`）が付いていて、PC-G850V の ROM で全部通ります。`E200` と `G815` のサンプルは、`e200.inc`・`g815.inc` を INCLUDE しているので、その機種の ROM で動きます。自分のプログラムを書くときの手本や、テストの書き方の例として使えます。

[目次へ戻る](README.md)

## この章で分かること

- サンプルの一覧と、それぞれで覚えること
- エミュレータと実機での動かし方
- テストの動かし方と、テストに使っている書き方
- 拡張の `examples` との違い

この章の（実験）は、2026-12-02 に Windows 11 で、`g850 test Samples` と拡張のテスト（「examples and samples」）を PC-G850V の ROM で動かして確かめたものです。`E200` と `G815` は、PC-E200、PC-E220、PC-G815 の ROM で確かめました。

## 27.1 一覧

```text
Samples/
  README.md
  Assembler/
    Tutorial/     講座 15 回の例（15 本と show.asm）
    Basics/       表示、足し算、10 進の足し算
    Recipes/      逆引きレシピのルーチン集
    ScreenDemo/   INCLUDE ファイルを全部使うデモ
    E200/         PC-E200 / E220 用（e200.inc）
    G815/         PC-G815 用（g815.inc）
    BuiltinAsm/   本体の内蔵アセンブラの書式（行番号、左から順の式）
    Sdas/         SDCC の sdasz80 の書式（hello.s、sum.s）
  BASIC/
    Curves/       サインとコサインのグラフ
    MachineCode/  BASIC から機械語を呼ぶ
  C/              z88dk でビルドする C（hello.c、sum.c）
```

| サンプル | 内容 | 大きさ | テスト |
|---|---|---|---|
| Tutorial | [Z80 アセンブラ講座](../course/README.md)の 15 回から 1 本ずつ。ソースは講座の本文と同じ | 16〜786 バイト | 44 件 |
| Basics | ROM の `PRINT` で表示、2 つの数の足し算、`DAA` による 4 桁の 10 進（BCD）の足し算 | 21〜35 バイト | 9 件 |
| Recipes | [13 章](13_RECIPES.md)のルーチン 19 組を 1 つのソースに | 425 バイト | 23 件 |
| ScreenDemo | 仮想画面に背景、玉、文字を描き、変わった所だけを液晶に送る。SPACE で玉が増える | 3,167 バイト | 14 件 |
| E200 | PC-E200 / E220 用。ROM の `PRINT` で表示（`hello.asm`）と、仮想画面に枠と玉と字を描く（`draw.asm`） | 28〜1,443 バイト | 5 件 |
| G815 | PC-G815 用。E200 と同じ 2 本 | 28〜1,449 バイト | 5 件 |
| BuiltinAsm | 本体の内蔵アセンブラの書式の 4 本。画面に出す（`hello.asm`）、1 から N の和をメモリへ（`sum.asm`。行番号なし）、数・式・疑似命令・文字列の書き方（`syntax.asm`）、キーを 3 つ読む（`keys.asm`）。テストは本体のアセンブラで組んでから動かす（[33 章](33_BUILTIN_ASM.md)） | 23〜59 バイト | 13 件 |
| Sdas | SDCC の sdasz80 の書式（`.s`）の 2 本。ROM の `PRINT` で表示（`hello.s`）と、`.area` で命令とデータを分け、マクロと `1$:` のラベルで表を足す（`sum.s`）。sdasz80 と sdldz80 で作る（[34 章](34_SDAS.md)） | 28〜42 バイト | 5 件 |
| Curves | `LINE` と `PSET` で、サインとコサインの曲線 | 15 行 | 3 件 |
| MachineCode | `DATA` の機械語（講座 15 回の 16 ビットの掛け算）を `POKE` して `CALL` | 16 行 | 2 件 |
| C | `printf` で出してキーを待つ `hello.c`、関数・配列・構造体で表を足す `sum.c`。z88dk の `zcc` でビルドする（[30 章](30_Z88DK.md)）。デバッガーを試すのに使う（[31 章](31_C_DEBUG.md)） | 13〜37 行 | 4 件 |

それぞれのフォルダの `README.md` に、ソースの説明と、BASIC での試し方があります。

## 27.2 動かす

### エミュレータ

VS Code で開いて `F5` を押します（[17 章](17_VSCODE_EXTENSION.md)、[21 章](21_DEBUG.md)）。`E200` と `G815` は、INCLUDE から機種が決まり、その機種の ROM で起動します（ROM がエミュレータの `rom` フォルダか、設定 `pcG850.romPath` の ROM と同じフォルダに要ります。[26.10](26_INCLUDE_FILES.md#2610-pc-e200--e220-と-pc-g815)）。ASM は `0100h` からの機械語の領域を確保して書き込み、`CALL &H100` を打ちます。BASIC はプログラムを入れて `RUN` を打ちます。ターミナルでは `g850 run` で同じことができます（[19 章](19_COMMAND_LINE_G850.md)）。

```text
g850 run Samples/Assembler/ScreenDemo/screendemo.asm --seconds 3 --keys wait:1,SPACE
g850 run Samples/BASIC/Curves/CURVES.BAS --seconds 8 --png curves.png
```

### 実機

ASM は、モニタの `USER` で機械語の領域を確保してから入れ、`CALL &H100` で動かします（[11 章](11_TRANSFER.md)）。`g850 bin` が、BIN と、打つ `USER` と `CALL` を出します。

| サンプル | 要る広さ |
|---|---|
| Tutorial（12 回のゲームのほか）、Basics、BuiltinAsm、Sdas | `USER03FF` |
| Tutorial の 12 回のゲーム | `USER07FF` |
| Recipes | `USER03FF` |
| ScreenDemo | `USER0DFF` |
| E200、G815 の `draw.asm` | `g850 bin` が出すのは `USER06A2`（E200）、`USER06A8`（G815）。その機種の実機では確かめていない |

`MachineCode` の BASIC は、先に `MON` で `USER1FF` を打ってから `RUN` します。

C は、F5 でビルドしたときにデバッグコンソールに出る `.ihx` を送り、`G200`（BASIC では `CALL &H200`）で動かします。送り受けのアプリが `USER` を教えます（[30 章](30_Z88DK.md) §30.6）。

`Sdas` は、sdldz80 が作る `.ihx` を送るか、`g850 bin` で BIN にして送ります。`g850 bin` は拡張の中のアセンブラで作りますが、2 本とも sdasz80 と同じバイトになることを確かめてあります（2026-12-04、実験）。

## 27.3 テスト

```text
g850 test Samples
```

で、34 のファイルの 127 件が動きます（約 35 秒。実験）。`E200`、`G815` のファイルは、その機種の ROM で動きます。ROM がないと、置くファイルを書いた失敗になります。`C` の 2 つのファイルは z88dk の `zcc` でビルドします。`zcc` が見つからないと飛ばし、123 件になります。`Sdas` の 2 つのファイルは SDCC の sdasz80 と sdldz80 で作ります。見つからないと飛ばし、122 件になります。どちらもないと 118 件です（実験）。`BuiltinAsm` のファイルは `"assembler": "builtin"` なので、ソースを TEXT に入れて本体のアセンブラで組んでから動かします。VS Code では、テストのエクスプローラーにファイルごとに並びます（[18 章](18_TESTS.md)）。拡張のテスト「examples and samples」も、同じテストを全部動かします（[設計 12 章](../design/12_EXTENSION_BUILD_TEST_RELEASE.md)）。

テストには、[18 章](18_TESTS.md)の書き方をひととおり使っています。書くときの例にしてください。

| 書き方 | 例 |
|---|---|
| ルーチンをレジスタで呼んで、レジスタを確かめる | `Tutorial/06_subroutine`（`ISDIG` の境目）、`Recipes`（`MUL8`、`DIV8`） |
| メモリに置いて呼び、メモリを確かめる | `Basics/bcd`、`Tutorial/15_basic_link`、`Tutorial/12_game`（盤、点、乱数の種） |
| 画面の文字 | `Tutorial/03_arithmetic`（4 行の結果とフラグ）、`Tutorial/08_numbers` |
| 絵（`picture`） | `Tutorial/10_lcd`（枠と対角線）、`Recipes`（点、線、ハート）、`ScreenDemo`（1、15、50 コマ目の場）、`E200/draw`・`G815/draw`（144 × 32 点の液晶。`.lcd` の上の 4 行と比べる） |
| BASIC の行を打つ | `Basics/add`（`POKE`、`CALL`、`PEEK`）、`Tutorial/02_registers` |
| キーを押す | `Tutorial/07_rom_calls`、`Tutorial/12_game`（SPACE、`wait:2`、BREAK）、`Recipes`（`CALL &H103` と `A`）、`ScreenDemo`（SPACE で玉が増える） |
| 動き続けていること（`state: running`） | `Tutorial/09_keyboard`、`ScreenDemo` |
| 時間（`maxCycles`） | `Tutorial/11_sound`（0.5 秒の音が 0.55 秒以内に終わる）、`ScreenDemo`（`game_wait`） |
| BASIC のプログラム | `Curves`（変数 `X`、終わり方）、`MachineCode`（`MON`、`USER1FF`、`BASIC` キー、`RUN`、`INPUT` への答え） |
| C のプログラム | `C/sum`（大域変数の名前でメモリを書いて確かめる）、`C/hello`（`state: running` と、キーで戻る） |
| sdasz80 のソース | `Sdas/sum`（ラベルの名前でメモリを書いて確かめる。番地はリンクしたあとのもの） |
| 本体のアセンブラで組む（`"assembler": "builtin"`） | `BuiltinAsm/syntax`（本体が書いた値をラベルの名前で確かめる）、`BuiltinAsm/keys`（`wait:0.5` の後のキー） |

### テストだけの入口

テストのために、本体を `INCLUDE` して入口を足したソースがあります。テストの `program` はこちらを指します。

| ソース | 足した入口 |
|---|---|
| `Tutorial/10_lcd_test.asm` | 液晶の表示 RAM を全部消してから `START` を呼ぶ（描いた点だけを絵で比べるため） |
| `ScreenDemo/screendemo_test.asm` | 決まった玉で n コマ動かす、`text.inc` の字を ROM の字と比べる、`screen_part`、乱数 |

本体の `screendemo.asm` は `END` を書かず、後ろに入口を足せるようにしてあります。

### 絵を比べるときの決まり

ROM の中身をリポジトリに入れないため、テストで比べる絵（`.lcd`）には、ROM の字を入れていません。自分で描いた点だけの画面を、計算で作っています（`Tutorial/10_lcd_expected.lcd`、`Recipes/draw.lcd`、`ScreenDemo/make_data.py` が作る `test/*.lcd`、`E200/make_data.py`・`G815/make_data.py` が作る `frame.lcd`）。PC-E200 / E220 の絵は、液晶に無い点（x を 6 で割った余りが 5 の列と、各行の一番下）を消して作ります。字が正しいかは、`screen` で文字として確かめるか、`ScreenDemo` のように機械語の中で ROM の字と比べます。

## 27.4 拡張の examples との違い

拡張のフォルダの `examples` には、F5 とテストのエクスプローラーを試すための小さなファイル（`hello.asm`、`hello.g850test.json`、`sample.asm`、`sample.bas`）があります。拡張を開発するときに F5 で開く窓（`.vscode/launch.json`）がこれを開きます。VSIX にも入ります。`Samples` はリポジトリだけにあり、VSIX には入りません。

## まとめ

- `Samples` は講座の例、基本、レシピ、INCLUDE ファイルのデモ、機種別、本体のアセンブラ、sdasz80、BASIC、C。
- VS Code では F5、ターミナルでは `g850 run`。実機では `USER` で場所を取ってから。
- `g850 test Samples` で 127 件のテストが動き、全部通る（`zcc` がなければ C を飛ばして 123 件、sdasz80 がなければ `Sdas` を飛ばして 122 件）。テストの書き方の例にもなる。

## 根拠の印

| 印 | 意味 |
|---|---|
| （実験） | この章を書いた PC で、`g850 test` と `g850 run` を PC-G850V の ROM で動かして確かめた。C は z88dk v2.5 でビルドした（2026-12-03）。`Sdas` は SDCC 4.6.0 の sdasz80 と sdldz80 で作った（2026-12-04） |

## 次に読むもの

- [INCLUDE ファイル](26_INCLUDE_FILES.md): `ScreenDemo` が使うルーチン
- [sdasz80 で書く](34_SDAS.md): `Sdas` の書式とビルド
- [ゲームを作る](28_GAME.md)
- [テスト](18_TESTS.md): テストの書き方
