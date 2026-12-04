# サンプル

PC-G850 シリーズ（CPU は Z80）で動くプログラムを集めました。VS Code 拡張「PC-G850 開発ツール」で開いて `F5` を押すと、エミュレータで動きます（[クイックスタート](../docs/tools/04_QUICKSTART.md)、[VS Code 拡張の使い方](../docs/tools/17_VSCODE_EXTENSION.md)）。

どのサンプルにもテスト（`*.g850test.json`）が付いています。PC-G850V の ROM で、全部のテストが通ることを確かめてあります（2026-12-03、実験。内蔵アセンブラのサンプルは本体のアセンブラで組んで）。E200 と G815 のサンプルは、`e200.inc`・`g815.inc` を INCLUDE しているので、その機種の ROM で動きます（PC-E200・PC-E220・PC-G815 の ROM で確かめました。2026-12-02、実験）。C のサンプルは、z88dk v2.5 でビルドして PC-G850V の ROM で確かめました（2026-12-03、実験）。sdasz80 のサンプルは、SDCC 4.6.0 の sdasz80 と sdldz80 で作って PC-G850V の ROM で確かめました（2026-12-04、実験）。

## アセンブラ

| サンプル | 内容 | 大きさ |
|---|---|---|
| [Tutorial](Assembler/Tutorial/README.md) | [Z80 アセンブラ講座](../docs/course/README.md)の 15 回から 1 本ずつ | 16〜786 バイト |
| [Basics](Assembler/Basics/README.md) | 文字の表示、足し算、10 進（BCD）の足し算 | 21〜35 バイト |
| [Recipes](Assembler/Recipes/README.md) | 文字、数、キー、点、音、計算などのルーチン 19 組（[逆引きレシピ](../docs/tools/13_RECIPES.md)） | 425 バイト |
| [ScreenDemo](Assembler/ScreenDemo/README.md) | 仮想画面に背景、玉、文字を描き、変わった所だけを液晶に送る（INCLUDE ファイルの使い方） | 3,167 バイト |
| [E200](Assembler/E200/README.md) | PC-E200 / E220 用。文字の表示と、仮想画面に枠と玉と字を描く例（`e200.inc` を INCLUDE するので、PC-E200 / E220 の ROM で動く） | 28〜1,443 バイト |
| [G815](Assembler/G815/README.md) | PC-G815 用。E200 と同じ 2 本（`g815.inc` を INCLUDE するので、PC-G815 の ROM で動く） | 28〜1,449 バイト |
| [BuiltinAsm](Assembler/BuiltinAsm/README.md) | 本体の内蔵アセンブラの書式（行番号、左から順の式）の 4 本。表示、計算してメモリへ、書き方の一覧、キー入力。テストは本体のアセンブラで組んでから動かす（[33 章](../docs/tools/33_BUILTIN_ASM.md)） | 23〜59 バイト |
| [Sdas](Assembler/Sdas/README.md) | SDCC の sdasz80 の書式（`.s`）の 2 本。文字の表示と、`.area`・マクロ・`1$:` のラベルを使う表の足し算。sdasz80 がないとテストは飛ぶ（[34 章](../docs/tools/34_SDAS.md)） | 28〜42 バイト |

## BASIC

| サンプル | 内容 | 主に使う命令 |
|---|---|---|
| [Curves](BASIC/Curves/README.md) | サインとコサインのグラフ | `LINE` `PSET` `SIN` `COS` |
| [MachineCode](BASIC/MachineCode/README.md) | BASIC から機械語を呼ぶ | `READ` `POKE` `CALL` `PEEK` `DATA` |

## C

z88dk の `zcc` でビルドします。z88dk は自分で入れてください（[z88dk の C を動かす](../docs/tools/30_Z88DK.md)）。`zcc` がないと、`g850 test` はこのテストを飛ばします。

| サンプル | 内容 | 使うもの |
|---|---|---|
| [C](C/README.md) | `printf` と `getch` の `hello.c`、関数・配列・構造体を使う `sum.c`（[C のデバッグ](../docs/tools/31_C_DEBUG.md)を試す） | `printf` `getch` 関数 構造体 |

## 動かし方

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart LR
  A["サンプルを開く"] --> B{"種類"}
  B -- ".asm" --> C["F5: アセンブルして<br>CALL &H100"]
  B -- ".BAS" --> D["F5: 入れて RUN"]
  B -- ".c" --> I["F5: zcc でビルドして<br>CALL &H200"]
  B -- ".s" --> L["F5: sdasz80 と sdldz80 で<br>作って CALL &H100"]
  L --> E
  C --> E["g850 bin で BIN を作る"] --> F["実機: USER で場所を取り、<br>入れて CALL"]
  D --> G["実機へ送る"] --> H["実機: RUN"]
  I --> J["できた .ihx を送る"] --> K["実機: USER で場所を取り、<br>R で受けて G200"]
```

| したいこと | 方法 |
|---|---|
| エミュレータで動かす | VS Code で開いて `F5` |
| 途中で止めて調べる | 行番号の左をクリックしてから `F5`（[デバッグ](../docs/tools/21_DEBUG.md)） |
| 自動で確かめる | テストのエクスプローラーか、ターミナルで `g850 test Samples`（[テスト](../docs/tools/18_TESTS.md)） |
| 実機で動かす | [実機へ送る](../docs/tools/11_TRANSFER.md) |
| 自分用に変える | フォルダごとコピーして、名前を変える |

`INCLUDE "g850.inc"` などは、拡張の `inc` フォルダから読みます。`g850asm` だけでアセンブルするときは、`-I` に `VSCodeExtensions/pc-g850-devtools/inc` を付けます。サンプルの詳しい説明は [サンプルの説明](../docs/tools/27_SAMPLES.md) にあります。
