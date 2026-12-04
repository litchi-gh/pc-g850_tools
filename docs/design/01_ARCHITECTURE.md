# 1. 全体の構造

この章は `pc-g850_tools` 全体の見取り図です。どのフォルダにどの部品があり、どちらがどちらを使っていて、ソースや ROM のバイト列がどう流れていくかを説明します。細かいことはあとの章に任せ、「この動きを直したいときは、どのファイルを開けばよいか」がすぐに分かることを目指しています。ソースを初めて触る人はここから読んでください。

[目次へ戻る](README.md)

## この章で分かること

- フォルダとプロジェクトの並び、それぞれの大きさ
- プロジェクトどうしの依存の向きと、その理由
- ソースから機械語へ、機械語や ROM からソースへ、データがどう流れるか
- 1 か所を変えたら、ほかにどこを直すか
- リポジトリ全体の決まり（`AGENTS.md`）

## 1.0 はじめに

`pc-g850_tools` は、SHARP PC-G850 シリーズ（CPU は Z80）の機械語を PC で作り、読むための道具です。この章（と 2〜5 章）が扱うのは、中心になる次の 2 つです。

| 道具 | 実行ファイル | 役目 |
|---|---|---|
| アセンブラ | `g850asm` | Z80 のソース（ザイログの書き方）を BIN か Intel HEX にする |
| 逆アセンブラ | `g850dasm`（コマンド）、`G850Disassembler`（画面） | BIN、Intel HEX、PC-G850 の ROM を、アセンブルし直せるソースに戻す |

作りは、PC-E500 用の `e500asm` / `e500dasm` に合わせています。オプションの名前、出力の形、「逆アセンブルした行は必ずアセンブラで照合し、違えば `DB` にする」決まりも同じです。CPU が SC62015 から Z80 に変わったので、命令の表（`InstructionEncoder.cs`、`Decoder.cs`）と入力の形式（`InputImage.cs`）は書き直しています。

どちらも C#（.NET 10）で書いた小さなプログラムです。実行時に .NET の標準ライブラリのほかは使いません。

## 1.1 フォルダとプロジェクト

| 場所 | 種類 | 内容 |
|---|---|---|
| `Assembler/src/G850Assembler.Core/` | ライブラリ | アセンブラ本体。式、命令の符号化、パス、出力 |
| `Assembler/src/G850Assembler.Cli/` | 実行ファイル `g850asm` | オプションを読み、ファイルに書き出す |
| `Assembler/tests/G850Assembler.Tests/` | 実行ファイル（テスト） | Core のテスト |
| `Assembler/include/` | ASM | `g850.inc`（ROM の呼び出し口、ワークエリアの名前。[4 章](04_INCLUDE_FILES.md)）。PC-E200 / E220 用の `e200.inc`、PC-G815 用の `g815.inc`（[10.12](10_EXTENSION_INCLUDE_FILES.md#1012-pc-e200--e220-と-pc-g815)） |
| `Assembler/examples/` | ASM と出力 | 例 `sum.asm` と、それから作った `.bin` `.ihx` `.lst` `.sym` |
| `Assembler/app/` | 置き場所 | ビルドした `g850asm.exe` を置く（リポジトリには入れない） |
| `DisAssembler/src/G850Disassembler.Core/` | ライブラリ | 逆アセンブラ本体。入力の形式、デコード、ソースの組み立て |
| `DisAssembler/src/G850Disassembler.Cli/` | 実行ファイル `g850dasm` | コマンドライン |
| `DisAssembler/src/G850Disassembler.Gui/` | 実行ファイル `G850Disassembler` | 画面（Windows Forms。Windows だけ） |
| `DisAssembler/tests/G850Disassembler.Tests/` | 実行ファイル（テスト） | Core のテスト。往復（`RoundTrip`）を含む |
| `DisAssembler/app/` | 置き場所 | `g850dasm.exe`、`G850Disassembler.exe` を置く |
| `docs/` | Markdown | マニュアル、講座、ツール、解析、この設計 |
| `Directory.Build.props` | MSBuild | すべてのプロジェクトに効く設定（`PathMap`、[5 章](05_BUILD_TEST_RELEASE.md#52-directorybuildprops)） |
| `AGENTS.md`、`CLAUDE.md` | Markdown | AI アシスタント向けの決まり（[1.6](#16-リポジトリの決まり)） |

各フォルダには、`build.cmd`（Windows。中身は `build.ps1`）、`build.sh`（Linux、macOS）、`*.slnx`（ソリューション）、実行ファイルを呼ぶ `g850asm.cmd` / `g850dasm.cmd` / `G850Disassembler.cmd` があります。

ほかに、VS Code 拡張 `pc-g850-devtools`（`VSCodeExtensions/`。[6 章](06_EXTENSION_ARCHITECTURE.md)〜[12 章](12_EXTENSION_BUILD_TEST_RELEASE.md)、[14 章](14_SDAS.md)）と、送り受けのアプリ `G850Transfer`（`Transfer/`。[13 章](13_TRANSFER_APP.md)）があります。どちらも `G850Assembler.Core` を参照します。実機から ROM を吸い出す画面のツール RomDump（`RomDump/`）もこのリポジトリにありますが、この設計の本では扱いません。作りと使い方は [RomDump の README](../../RomDump/README.md) にあります。

### ソースの大きさ

全体を読む順番を決める目安です（行数は 2026-12-04 に数えたもの）。

| ファイル | 行数 | 中身 |
|---|---|---|
| `Assembler/src/G850Assembler.Core/Assembler.cs` | 約 350 | 行の解釈、`INCLUDE`、パス、疑似命令、出力 |
| `Assembler/src/G850Assembler.Core/BuiltinAssembler.cs` | 約 350 | 本体の内蔵アセンブラの書式（`--syntax builtin`。[2.12](02_ASSEMBLER.md#212-内蔵アセンブラの書式builtinassemblercs)） |
| `Assembler/src/G850Assembler.Core/InstructionEncoder.cs` | 約 340 | Z80 の命令の符号化 |
| `Assembler/src/G850Assembler.Core/Expression.cs` | 約 175 | 式、コメント・オペランド・文字列の切り出し |
| `Assembler/src/G850Assembler.Cli/Program.cs` | 約 110 | `g850asm` |
| `DisAssembler/src/G850Disassembler.Core/Decoder.cs` | 約 200 | 1 命令のデコードと照合 |
| `DisAssembler/src/G850Disassembler.Core/InputImage.cs` | 約 120 | RAW、Intel HEX、ROM の読み込み |
| `DisAssembler/src/G850Disassembler.Core/Disassembler.cs` | 約 75 | ラベルとソースの組み立て |
| `DisAssembler/src/G850Disassembler.Cli/Program.cs` | 約 110 | `g850dasm` |
| `DisAssembler/src/G850Disassembler.Gui/MainForm.cs` | 約 150 | 画面 |
| テスト 2 つ | 約 255、約 150 | |

いちばん大事なのは `InstructionEncoder.cs` です。アセンブラはこれで機械語を作り、逆アセンブラはこれで自分の出力を確かめます。

## 1.2 依存の向き

![プロジェクトと依存の向き](../images/architecture.svg)

- `G850Disassembler.Core` は `G850Assembler.Core` を参照します（`G850Disassembler.Core.csproj` の `ProjectReference`）。デコードした 1 行を `Assembler.EncodeInstruction` でもう一度機械語にして、元のバイトと比べるためです（[3 章](03_DISASSEMBLER.md)）。
- 逆アセンブラの CLI と GUI は、`--org` や「開始アドレス」の欄を `Assembler.ParseAddress` で読みます。アドレスの書き方が 2 つの道具で同じになります。
- 逆アセンブラのテストは、出力を `Assembler.AssembleText` でアセンブルし直して比べます。だから `DisAssembler\build.cmd` はアセンブラのテストも動かします。
- 逆向き（アセンブラが逆アセンブラを使う）はありません。アセンブラだけを取り出して使えます。

### 依存の決まり

| プロジェクト | 参照してよいもの | 参照しないもの |
|---|---|---|
| `G850Assembler.Core` | .NET の標準 | CLI、逆アセンブラ |
| `G850Assembler.Cli` | `G850Assembler.Core` | 逆アセンブラ |
| `G850Disassembler.Core` | `G850Assembler.Core` | CLI、GUI |
| `G850Disassembler.Cli`、`.Gui` | `G850Disassembler.Core`（と、そこから見える `G850Assembler.Core`） | 互いに |

`G850Assembler.Core` の中で外から使えるのは `Assembler`、`AssemblerOptions`、`AssemblyResult`、`SourceLine`、`ListingLine`、`AssemblyException` です。式（`Expression`）と符号化（`InstructionEncoder`）は `internal` で、外からは `Assembler.EncodeInstruction` と `Assembler.EvaluateExpression` を通して使います。

## 1.3 データの流れ

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  SRC[".asm"] --> ASM["g850asm"]
  INC["g850.inc など<br>INCLUDE"] --> ASM
  BINI["INCBIN の<br>ファイル"] --> ASM
  ASM --> BIN[".bin"]
  ASM --> HEX[".ihx"]
  ASM --> LST[".lst .sym"]
  BIN --> EMU["エミュレータ、実機"]
  HEX --> EMU
  BIN --> DIS["g850dasm<br>G850Disassembler"]
  HEX --> DIS
  ROM["ROM イメージ<br>16 KB × 頁"] --> DIS
  DIS --> OUT[".asm<br>（ROM は頁ごと）"]
  OUT --> ASM
```

| データ | 作るもの | 使うもの | 形 |
|---|---|---|---|
| `.asm` `.inc` | 人、逆アセンブラ | `g850asm` | UTF-8（`--encoding` で Shift-JIS なども） |
| `.bin` | `g850asm -f bin` | エミュレータ、転送のツール、`g850dasm` | ヘッダーのないバイト列。いちばん小さいアドレスから大きいアドレスまで |
| `.ihx` | `g850asm -f hex` | 本体の `MON` の読み込み、`g850dasm` | Intel HEX。`ORG` の間の空きは出さない。読むツールは `.hex` も受け付ける |
| `.lst` | `g850asm -l` | 人 | アドレス、機械語、ソース |
| `.sym` | `g850asm -s` | 人、ほかのソース（`INCLUDE` できる） | `名前 EQU $XXXX` |
| ROM イメージ | 実機から吸い出したもの | `g850dasm` | 16 KB の頁の並び。先頭に 64 バイトの RAM が付くこともある |
| 逆アセンブルの `.asm` | `g850dasm` | 人、`g850asm` | 先頭が `; Generated by g850dasm` |

ファイルの形の細かいことは[ファイル形式](../tools/12_FILE_FORMATS.md)にあります。

### 例: 1 行のソースが機械語になるまで

`LD A,(IX-128)` を、`ORG 1000h` のあとに書いたときの道のりです。

| 段 | 場所 | 姿 |
|---|---|---|
| 1 | ソース | `        LD    A,(IX-128)` |
| 2 | `Assembler.Parse` | ラベルなし、命令 `LD`、オペランド `["A", "(IX-128)"]` |
| 3 | `InstructionEncoder.Parse` | `A` は 8 ビットのレジスタ（番号 7）、`(IX-128)` はメモリ（番号 6、プレフィックス DDh、変位の式 `-128`） |
| 4 | `InstructionEncoder.Load` | `LD r,r'` の形。40h + 8 × 7 + 6 = 7Eh。前に DDh、後ろに変位 |
| 5 | 厳密なパス | 変位 −128 は −128〜127 に入る → 80h |
| 6 | 出力 | アドレス 1000h に `DD 7E 80` |

逆アセンブラは `DD 7E 80` を読むと `LD A,(IX-$80)` を作り、これを `EncodeInstruction` に通して `DD 7E 80` に戻ることを確かめてから、命令として出します。

## 1.4 どこを直せばよいか

| 直したいこと | 開くファイル | 合わせて直す・確かめるもの |
|---|---|---|
| 命令の形を足す、符号を直す | `Assembler/src/G850Assembler.Core/InstructionEncoder.cs` | `Decoder.cs`、両方のテスト、[g850asm の使い方](../tools/01_ASSEMBLER.md)、[Z80 の命令](../analysis/14_Z80_INSTRUCTIONS.md) |
| 数の書き方、演算子、関数 | `Expression.cs`（`Expression`） | `Assembler.ParseAddress`（コマンドラインのアドレス）、[g850asm の使い方](../tools/01_ASSEMBLER.md#144-式と演算子) |
| 文字列、カナ、`\x` | `Expression.cs`（`Syntax.Bytes`、`Syntax.Parse`） | アセンブラのテスト |
| コメント、オペランドの区切り | `Expression.cs`（`Syntax.StripComment`、`Syntax.Split`） | `AF'` の扱い（`Syntax.IsAfQuote`） |
| 疑似命令、パス、エラー | `Assembler.cs` | [g850asm の使い方](../tools/01_ASSEMBLER.md#18-エラーメッセージ) |
| `.ihx` `.lst` `.sym` の形 | `Assembler.cs` の `AssemblyResult` | 逆アセンブラの Intel HEX の読み込み、[ファイル形式](../tools/12_FILE_FORMATS.md) |
| `g850asm` のオプション | `Assembler/src/G850Assembler.Cli/Program.cs` | `--help` の文、`Assembler/README.md`、ツールの本 |
| 入力の形式、ROM の頁の番地 | `DisAssembler/src/G850Disassembler.Core/InputImage.cs` | CLI と GUI の形式の決め方、[メモリと ROM の頁](../analysis/03_MEMORY.md) |
| デコード | `Decoder.cs` | 先にアセンブラ。逆アセンブラのテスト |
| 出力の形（ラベル、コメントの列） | `Disassembler.cs` | テストの文字列の確認、[g850dasm の使い方](../tools/02_DISASSEMBLER.md#24-出力の読み方) |
| `g850dasm` のオプション、出力名 | `DisAssembler/src/G850Disassembler.Cli/Program.cs` | GUI の同じ働き、`DisAssembler/README.md` |
| 画面 | `DisAssembler/src/G850Disassembler.Gui/MainForm.cs` | CLI と同じ決まりになっているか |
| ROM の名前、ワークエリアの名前 | `docs/analysis/` の表 → `Assembler/include/g850.inc` | [4 章](04_INCLUDE_FILES.md) |
| ビルド、配布 | `build.ps1`、`build.sh`、`*.csproj`、`Directory.Build.props` | [5 章](05_BUILD_TEST_RELEASE.md) |
| 版の番号 | 2 つの `Cli/Program.cs` | [5.7](05_BUILD_TEST_RELEASE.md#57-版の上げ方) |

### 同じ知識を 2 か所で持っているところ

| 知識 | 持っている場所 | 揃え方 |
|---|---|---|
| 命令の表 | `InstructionEncoder.cs`（作る向き）、`Decoder.cs`（読む向き） | 逆アセンブラは 1 行ごとにアセンブラで照合する。合わない行は `DB` になるので、出力が壊れることはない。テストの「全オペコード」で `DB` が増えていないかを見る |
| アドレスの書き方 | `Assembler.ParseAddress` | 3 つの道具（`g850asm --org`、`g850dasm --org`、GUI の欄）が同じ関数を呼ぶ |
| ROM の頁の番地（頁 0 は 8000h、ほかは C000h） | `InputImage.RomPageAddress` | CLI の `--help`、GUI の頁の一覧も同じ関数を使う |
| 出力を壊さない書き方 | 両方の `Cli/Program.cs`、`MainForm.cs` | 一時ファイルに書いてから名前を変える。同じ書き方を 3 か所に持っている |
| 大文字小文字を区別するファイルシステムか | `Assembler.FileNames`、両方の `Cli/Program.cs` | Windows と macOS は区別しない、Linux は区別する |
| ROM とワークエリアの名前 | `docs/analysis/` の表、`g850.inc` | `g850.inc` は表から作る。直すのは表のほう（[4 章](04_INCLUDE_FILES.md)） |

## 1.5 共通の方針

| 方針 | どう表れているか |
|---|---|
| 誤った機械語を黙って出さない | 値の範囲や分岐の距離は、最後の厳密なパスでまとめて調べる。出力の重なりは同じ値でもエラー |
| 逆アセンブルの結果は必ず元に戻る | 1 行ごとに照合し、合わなければ `DB` |
| 推測しない | RAW の入力は開始アドレスを必ずもらう。コードとデータを推測で分けない |
| 出力を壊さない | エラーのときは前の出力を変えない。入力や `INCLUDE` したファイルには書かない。逆アセンブラは、自分が作ったのではないファイルを既定の名前で上書きしない |
| 個人の情報を出さない | リストのソース欄はファイル名だけ。ビルドした EXE にもフォルダ名を残さない（`PathMap`） |
| 実行時に外の部品を使わない | .NET の標準だけ。自己完結型の 1 ファイルにする |
| メッセージは英語 | コマンドラインのメッセージは英語。画面（GUI）は日本語 |

## 1.6 リポジトリの決まり

リポジトリの根にある `AGENTS.md` に、作業の決まりがまとめてあります（`CLAUDE.md` は `AGENTS.md` を読み込むだけです）。人が直すときも同じ決まりに従います。

| 決まり | 内容 |
|---|---|
| 両方を見る | 命令を足したり直したりしたら、`InstructionEncoder.cs` と `Decoder.cs` の両方を見て、両方のテストを動かす |
| 往復 | 逆アセンブラの出力は、どんな入力でもアセンブルし直すと元のバイト列と同じになること（テストの `RoundTrip`） |
| 中身を入れない | ROM、操作説明書、ユーザーガイド、解析資料の中身（画像、逆アセンブル結果、本文の写し）を入れない。ROM で試したときの出力はリポジトリの外に置く |
| 根拠 | 文書には根拠（ユーザーガイド p.N、解析資料第 6 版、ROM、実験）を付ける。書き方は `docs/README.md` |
| 個人の情報 | 個人の名前や PC のパスを書かない |
| 言葉 | 文書は日本語（です・ます体） |
| 確かめてから書く | 機種や ROM で違うことは、動かすか ROM を読んで確かめてから書く |
| 文字コード | UTF-8、改行は LF（`.cmd` だけ CRLF。`.gitattributes` で決めてある）。Windows PowerShell 5.1 の `Get-Content` / `Set-Content` で書き換えない |

## まとめ

| 覚えること | 内容 |
|---|---|
| 部品 | アセンブラ（Core、Cli）と逆アセンブラ（Core、Cli、Gui）、それぞれのテスト |
| 依存 | `G850Disassembler.Core` → `G850Assembler.Core` の一方向だけ |
| 正解の中心 | `InstructionEncoder.cs`。逆アセンブラはこれで照合する |
| 変えたら | [1.4](#14-どこを直せばよいか) の表で、合わせて直す場所を確かめる |

## 次に読むもの

- [アセンブラ](02_ASSEMBLER.md): 正解の中心の作り
- [逆アセンブラ](03_DISASSEMBLER.md): 照合で往復を守るしくみ
- [テスト、ビルド、配布](05_BUILD_TEST_RELEASE.md): 直したあとの確かめ方
