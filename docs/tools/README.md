# ツールの使い方

PC で PC-G850 の機械語と BASIC を作るツール、`g850asm`（アセンブラ）と `g850dasm`・`G850Disassembler`（逆アセンブラ）、PC-G850 エミュレータ、VS Code 拡張「PC-G850 開発ツール」（エディタ、デバッグ、ドットエディタ、テスト、設定）とコマンド `g850` の使い方です。**初めての方は[クイックスタート](04_QUICKSTART.md)から読んでください。** 機械語の書き方を初めから学ぶときは [Z80 アセンブラ講座](../course/README.md) へ進んでください。

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart LR
  S["ソース<br>.asm"] --> A["g850asm"]
  A --> B["BIN / Intel HEX<br>リスト、シンボル表"]
  B --> E["エミュレータ"]
  B --> R["実機"]
  B --> D["g850dasm<br>確かめる"]
  D --> S
```

## はじめに

| 章 | 題 | 内容 |
|---|---|---|
| 4 | [クイックスタート](04_QUICKSTART.md) | VS Code と拡張機能でゲームを作り、エミュレータで動かして実機へ送るまで。OS ごとに [Windows](04_QUICKSTART_WINDOWS.md)、[Linux](04_QUICKSTART_LINUX.md)、[macOS](04_QUICKSTART_MACOS.md) |
| 5 | [インストール（Windows）](05_INSTALL_WINDOWS.md) | 配布物（zip）を展開して PATH に足す。新しくする、消す。エミュレータの入れ方の場所 |
| 6 | [インストール（Linux）](06_INSTALL_LINUX.md) | 配布物（tar.gz）を展開して `~/.local/bin` にリンクを置く。新しくする、消す |
| 7 | [インストール（macOS）](07_INSTALL_MACOS.md) | 配布物（tar.gz）を展開して PATH に足す。新しくする、消す |

## ツールの詳しい使い方

| 章 | 題 | 内容 |
|---|---|---|
| 1 | [g850asm の使い方](01_ASSEMBLER.md) | コマンドとオプション、出力の形、文法、疑似命令、式、エラーの一覧 |
| 2 | [g850dasm の使い方](02_DISASSEMBLER.md) | 入力の形、オプション、出力の読み方、DB になるもの、ROM の逆アセンブル、画面版 |
| 3 | [作って動かす流れ](03_WORKFLOW.md) | 書く、アセンブルする、エミュレータで試す、実機へ入れる、直す |
| 16 | [エミュレータの使い方](16_EMULATOR.md) | 起動、キー、メニュー、デバッグ画面、確認用の起動 |
| 8 | [コマンドで使う（Windows）](08_COMMAND_LINE_WINDOWS.md) | PowerShell と cmd での使い方の例 |
| 9 | [コマンドで使う（Linux）](09_COMMAND_LINE_LINUX.md) | シェルでの使い方の例 |
| 10 | [コマンドで使う（macOS）](10_COMMAND_LINE_MACOS.md) | シェルでの使い方の例 |
| 11 | [実機へ送る](11_TRANSFER.md) | モニタで打つ、BASIC の POKE、SIO、ケーブル |
| 29 | [送り受けのアプリ](29_TRANSFER_APP.md) | `G850Transfer` で BASIC と機械語を送り受けする。PC-E200 / E220、PC-G815 シリーズも。機種の違い |
| 30 | [z88dk の C を動かす](30_Z88DK.md) | z88dk（別に入れる）の `zcc +g800` でビルドした `.ihx` を、エミュレータ、`g850 run`、実機、逆アセンブラで使う。スタックの直し方 |
| 31 | [C を VS Code で動かし、デバッグする](31_C_DEBUG.md) | `.c` を `F5` でビルドして動かす。C の行で止める、行ごとに進める、変数と構造体を見る。`zcc` の場所とオプションの設定 |
| 32 | [本体の C を VS Code で動かす](32_BUILTIN_C.md) | 本体内蔵の C の `.c` を TEXT と RAM ディスクに入れて `G` で動かす。z88dk との決め方、行番号、`#include "…"`、間違いの行、テスト、IntelliSense |
| 33 | [本体のアセンブラのソースを扱う](33_BUILTIN_ASM.md) | 内蔵アセンブラの書式（行番号、左から順の式）を `g850asm` で本体と同じバイトに組む。ソースを TEXT に入れて本体のアセンブラで組んで動かす。エラーの行、デバッグ、テスト |
| 34 | [SDCC の sdasz80 で書く](34_SDAS.md) | SDCC（別に入れる）の `sdasz80` の書式（`.s`）のソースを、`F5`、`g850 run`、`g850 test` で `sdasz80` と `sdldz80` で組んで動かす。区域の置き場所、`g850_sdas.inc`、書き方の要点、エラーの行、デバッグ |

## VS Code 拡張

| 章 | 題 | 内容 |
|---|---|---|
| 17 | [VS Code 拡張の使い方](17_VSCODE_EXTENSION.md) | 入れ方（ソース、VSIX）、エミュレータとのつなぎ方、設定、コマンド、F5 でのデバッグ、パネル、ドットエディタ |
| 18 | [テスト](18_TESTS.md) | `*.g850test.json` の書き方、動かし方、失敗の読み方。動かして確かめた例 |
| 19 | [コマンド g850 と AI](19_COMMAND_LINE_G850.md) | `g850` の命令とオプション、終了コードと JSON、AI アシスタントにスキルを渡して書かせる |
| 20 | [エディタ](20_EDITOR.md) | 間違いの表示（ASM と BASIC のコード）、候補、説明、定義へ移動、スニペット、ファイルの分け方 |
| 21 | [デバッグ](21_DEBUG.md) | ASM と BASIC を止めて調べる、ウォッチ、ルーチンを直接呼ぶ、デバッグ画面、間違いを追う例 |
| 22 | [ドットエディタ](22_DOT_EDITOR.md) | `.lcd`、`.pixels`、`.spr` を描く、`DB` と `GPRINT` への書き出し、実習 |
| 23 | [BASIC](23_BASIC.md) | 拡張での BASIC の書き方、間違いのコード、本体に入るまで、機種の違い、入門 |
| 24 | [BASIC のファイルと文字](24_BASIC_FILES.md) | PC と本体の間の BASIC の形、`g850 bin` のテキスト、文字の対応 |
| 25 | [設定とコマンド](25_SETTINGS.md) | すべての設定、コマンドの ID、キー、`launch.json`、タスク |
| 26 | [INCLUDE ファイル](26_INCLUDE_FILES.md) | 拡張の `inc` にあるゲーム用などの INCLUDE ファイルの使い方 |
| 27 | [サンプル](27_SAMPLES.md) | リポジトリの `Samples` の一覧と動かし方 |
| 28 | [ゲームを作る](28_GAME.md) | INCLUDE ファイルを使ったゲームの作り方 |

## 読む順

| したいこと | 読む順 |
|---|---|
| 初めて使う | 4 → 5（6、7）→ 3 → 16 |
| VS Code で機械語を書く | 17 → 20 → 21 → 18 → 25 |
| VS Code で BASIC を書く | 17 → 23 → 21 → 24 |
| 絵やゲームを作る | 22 → 26 → 28 → 27 |
| AI に書かせる | 19 → 18 |
| C で書く（z88dk） | 30 → 31 → 19 → 29 |
| C で書く（本体の C） | 32 → 18 → 19 |
| 本体の内蔵アセンブラのソースを使う | 33 → 21 → 18 |
| SDCC の sdasz80 の書式で書く | 34 → 21 → 18 |
| 実機へ入れる | 11 → 12 → 24 |

## 資料

| 章 | 題 | 内容 |
|---|---|---|
| 12 | [ファイル形式](12_FILE_FORMATS.md) | ソース、BIN、Intel HEX、リスト、ROM ファイル、エミュレータの保存ファイル |
| 13 | [逆引きレシピ](13_RECIPES.md) | 「〇〇したい」から手順と短いソース |
| 14 | [用語集](14_GLOSSARY.md) | この文書で使う言葉 |
| 15 | [困ったとき](15_TROUBLESHOOTING.md) | 症状、原因、対処 |

## 関係する資料

| 知りたいこと | 資料 |
|---|---|
| 本体の内蔵アセンブラとモニタ | [マニュアル 10 章](../manual/10_ASSEMBLER.md)、[9 章](../manual/09_MONITOR.md)、PC で扱うときは [33 章](33_BUILTIN_ASM.md) |
| Z80 の命令の意味、ステート数 | [解析 14 章](../analysis/14_Z80_INSTRUCTIONS.md)、[15 章](../analysis/15_Z80_OPCODES.md) |
| ROM のルーチンとワークエリアの番地 | [解析 9 章](../analysis/09_ROM_ENTRIES.md)、[10 章](../analysis/10_WORK_AREA.md)、[g850.inc](../../Assembler/include/g850.inc) |
| ツールのソースの作り | [設計](../design/README.md) |
| VS Code 拡張と `g850dbg` の作り | [設計 6〜12 章](../design/06_EXTENSION_ARCHITECTURE.md) |
