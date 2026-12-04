# 設計

`pc-g850_tools` のソースの作りです。アセンブラや逆アセンブラを直す人、命令やシンボルを足す人、VS Code 拡張 `pc-g850-devtools` とデバッグサーバー `g850dbg` を直す人に向けています。ツールの使い方は[ツールの使い方](../tools/README.md)にあります。

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart LR
  A["1 全体の構造"] --> B["2 アセンブラ"]
  A --> C["3 逆アセンブラ"]
  B --> C
  B --> D["4 INCLUDE ファイル"]
  B --> E["5 テスト、ビルド、配布"]
  C --> E
  B --> F["6 拡張の全体"]
  F --> G["7 VS Code 拡張"]
  F --> H["8 デバッグサーバー"]
  H --> I["9 デバッガー"]
  D --> J["10 INCLUDE ファイル（拡張）"]
  I --> K["11 テストの実行"]
  G --> L["12 テスト、ビルド、配布（拡張）"]
  K --> L
  G --> M["14 sdasz80 の書式（拡張）"]
```

| 章 | 題 | 内容 |
|---|---|---|
| 1 | [全体の構造](01_ARCHITECTURE.md) | フォルダとプロジェクト、依存の向き、どこを直せばよいか |
| 2 | [アセンブラ](02_ASSEMBLER.md) | 式、命令の符号化、パス、疑似命令、出力。命令を足す手順 |
| 3 | [逆アセンブラ](03_DISASSEMBLER.md) | 入力の形、デコード、照合と DB、ラベル、出力。元に戻ることの守り方 |
| 4 | [INCLUDE ファイル](04_INCLUDE_FILES.md) | `g850.inc` の構成と、作り直す手順 |
| 5 | [テスト、ビルド、配布](05_BUILD_TEST_RELEASE.md) | テストの中身、ビルドの手順、実行ファイル、文書の確かめ方 |
| 13 | [送り受けのアプリ](13_TRANSFER_APP.md) | `G850Transfer` の作り。通信の口 `ISioLink`、機種の違い、手順の文、エミュレータのコアで ROM を動かすテスト |

### VS Code 拡張

| 章 | 題 | 内容 |
|---|---|---|
| 6 | [VS Code 拡張の全体](06_EXTENSION_ARCHITECTURE.md) | フォルダとモジュール、プロセス、ソースがエミュレータで動くまでの流れ、二重に持っている知識 |
| 7 | [VS Code 拡張](07_VSCODE_EXTENSION.md) | 診断、候補、説明、ドットエディタと `.lcd` `.pixels` `.spr` の形、パネル、環境の確認、コマンド |
| 8 | [デバッグサーバー](08_DEBUG_SERVER.md) | `g850dbg` の通信、コマンドと通知、実行のループ、コアの関数、キー、起動と機械語の領域 |
| 9 | [デバッガー](09_DEBUGGER.md) | ASM と BASIC のデバッグアダプター。`watchReads` で BASIC の行の始まりを捕まえるしくみ、変数 |
| 10 | [INCLUDE ファイル（拡張）](10_EXTENSION_INCLUDE_FILES.md) | `hardware.inc`、`keycode.inc`、`screen.inc`、`sprite.inc`、`pad.inc`、`text.inc`、`screen_part.inc`、`game.inc`、`random.inc` と、PC-E200 / E220・PC-G815 用のファイル |
| 11 | [テストの実行](11_EXTENSION_TESTS.md) | `*.g850test.json` を読んで動かし、確かめるしくみ |
| 12 | [テスト、ビルド、配布（拡張）](12_EXTENSION_BUILD_TEST_RELEASE.md) | コンパイル、`g850dbg` のビルド、67 組 257 件のテスト、VSIX |
| 14 | [sdasz80 の書式（拡張）](14_SDAS.md) | SDCC の `sdasz80`・`sdldz80` を動かして `.rst` から行と番地を読むしくみ、エラーの行の直し方、拡張の中の sdasz80 の書式のアセンブラ、`inc/sdas` の作り方 |

## 目的から読む

| やりたいこと | 読むところ |
|---|---|
| 拡張を初めて触る | [6 章](06_EXTENSION_ARCHITECTURE.md) → 触る部分の章 → [12 章](12_EXTENSION_BUILD_TEST_RELEASE.md) |
| 設定、コマンド、テンプレートを足す | [7.9 変更の手順](07_VSCODE_EXTENSION.md#79-変更の手順) |
| `g850dbg` のコマンドを足す | [8.11 変更の手順](08_DEBUG_SERVER.md#811-変更の手順) |
| BASIC のデバッグを別の ROM で確かめる | [9.7 変更の手順](09_DEBUGGER.md#97-変更の手順) |
| テストの項目を足す | [11.9 変更の手順](11_EXTENSION_TESTS.md#119-変更の手順) |
| 拡張を配る | [12.5 版と配布](12_EXTENSION_BUILD_TEST_RELEASE.md#125-版と配布) |

決まり（ROM の中身を入れない、文書は日本語のです・ます体、など）は [AGENTS.md](../../AGENTS.md) にあります。
