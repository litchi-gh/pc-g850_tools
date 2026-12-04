# g850asm

SHARP PC-G850 シリーズ（CPU は Z80）用のクロスアセンブラです。Z80 の全命令（ザイログの書き方）と、よく使われる隠し命令（`IXH` `IXL` `IYH` `IYL`、`SLL`、`IN F,(C)`、`OUT (C),0`、`DD CB` の結果を写す形）、`INCLUDE`、バイナリと Intel HEX の出力に対応しています。本体の内蔵アセンブラのために書いたソース（行番号、左から順の式）も、`--syntax builtin` で本体と同じバイトに組めます（[内蔵アセンブラの書式](#内蔵アセンブラの書式--syntax-builtin)）。

このフォルダで、`examples` の `sum.asm` をアセンブルする例です。

Windows（PowerShell）

```powershell
.\g850asm.cmd examples\sum.asm -o examples\sum.bin -l examples\sum.lst -s examples\sum.sym
```

Linux、macOS

```sh
app/g850asm examples/sum.asm -o examples/sum.bin -l examples/sum.lst -s examples/sum.sym
```

うまくいくと、大きさと先頭のアドレスが出ます。

```text
OK: 11 bytes, origin=0100h -> ...\examples\sum.bin
```

## オプション

| オプション | 値 | 既定 | 内容 |
|---|---|---|---|
| `-o`、`--output` | パス | 入力と同じ名前の `.bin` / `.ihx` | 出力ファイル |
| `-f`、`--format` | `bin` / `hex` | `bin` | `bin` は機械語だけ、`hex` は Intel HEX（`ORG` の間の空きは出さない） |
| `-l`、`--listing` | パス | 作らない | アドレス、機械語、ソースを並べたリスト |
| `-s`、`--symbols` | パス | 作らない | シンボル表（`名前 EQU $アドレス`。そのまま `INCLUDE` できる） |
| `--org` | アドレス（16 進） | 0 | `ORG` がないときの開始アドレス。ソースの `ORG` が優先 |
| `--fill` | 0〜255 | 0 | `DS`、`ALIGN`、`ORG` の間の空きを埋める値（`bin` のとき） |
| `--encoding` | 名前 | `utf-8` | ソースの文字コード。Shift-JIS は `shift_jis` |
| `--start-record` | − | 書かない | `-f hex` のとき、`END 番地` を開始番地のレコード（種類 05）として書く。エミュレータはそこを実行する。本体のモニタの `R` は受け付けない |
| `-I` | フォルダ | なし | `INCLUDE` / `INCBIN` を探す場所。何回でも書ける |
| `-D` | `名前=値` | なし | 定数を外から定義する。`=値` を省くと 1 |
| `--syntax` | `auto` / `builtin` / `g850asm` | `auto` | ソースの書式。`auto` は、`; syntax: builtin`（か `g850asm`）の注釈の行があればそれ、なければ空でない全部の行が数字で始まるときに `builtin`、ほかは `g850asm` |

終了コードは、成功が 0、エラーが 1 です。エラーのときは、前の出力ファイルを変えません。

## ソースの書き方

```asm
LABEL:  LD      A,(IX+5)        ; コメント
COUNT   EQU     10
```

- 1 行に命令は 1 つ。ラベルは `名前:`（コロンが必要）。定数は `名前 EQU 式` か `名前 = 式`。
- 大文字と小文字は区別しません。`;` から行末はコメントです。
- レジスタや条件と同じ名前（`A`、`C`、`HL`、`Z`、`M`、`P` など）はラベルに使わないでください。

### 数と式

| 書き方 | 意味 |
|---|---|
| `123` | 10 進 |
| `0FFH`、`$FF`、`&HFF`、`0xFF` | 16 進（`H` の形は数字で始める） |
| `0b1010` | 2 進 |
| `'A'` | 文字コード |
| `$` | その行のアドレス |

演算子は `+ - * / % << >> & ^ |`、単項の `- ~`、括弧です。関数 `LOW(x)`、`HIGH(x)` があります。

### オペランド

| 種類 | 書き方 |
|---|---|
| 8 ビット | `A B C D E H L`、`IXH IXL IYH IYL`、`I R` |
| 16 ビット | `BC DE HL SP IX IY AF AF'` |
| メモリ | `(HL)`、`(IX+d)`、`(IY-d)`、`(BC)`、`(DE)`、`(SP)`、`(nn)` |
| ポート | `(n)`、`(C)` |
| 条件 | `NZ Z NC C PO PE P M`（`JR` は `NZ Z NC C` だけ） |

- 式全体が括弧で囲まれているときはメモリです。`LD A,(5)` はメモリ、`LD A,(1+2)*3` は値 9 です。
- `JR`、`DJNZ` の行き先はアドレス（ラベル）で書きます。届かないとエラーになります。
- `SUB B` と `SUB A,B`、`ADD A,B` と `ADD B` はどちらも書けます。

### 疑似命令

| 命令 | 内容 |
|---|---|
| `ORG 式` | 置くアドレス（0000h〜FFFFh） |
| `EQU 式` | 定数 |
| `DB`、`DEFB`、`DEFM`、`BYTE` | バイト、文字列（`"ABC"`、`\n` `\xNN` が使える。半角カナは A1h〜DFh） |
| `DW`、`DEFW`、`WORD` | 2 バイト（下位が先） |
| `DS`、`DEFS`、`SPACE` | `DS 個数[,値]` 空き |
| `ALIGN 式` | 境界まで空ける |
| `INCLUDE "ファイル"` | ソースを読み込む |
| `INCBIN "ファイル"[,位置[,長さ]]` | バイナリを読み込む |
| `ASSERT 式` | 0 ならエラー |
| `END [番地]` | ソースの終わり。番地は `--start-record` で HEX に書く |

## 内蔵アセンブラの書式（--syntax builtin）

本体の内蔵アセンブラ（`ASMBL`）と同じ規則で読み、同じバイトを作ります。規則は PC-G850V の ROM の内蔵アセンブラで試して決めました（[ツール 33 章](../docs/tools/33_BUILTIN_ASM.md)）。

```text
10 ORG 0100H
20START: LD B,10
30 XOR A
40LOOP: ADD A,B
50 DJNZ LOOP
60 LD (RESULT),A
70 RET
80RESULT: DB 0
90 END
```

| 項目 | 読み方 |
|---|---|
| 行番号 | 全部の行にあれば読んで捨てる（1〜65279、増えていく）。なくてもよい |
| ラベル | 行番号のすぐ後ろ（なければ行の先頭）。`A`〜`Z` `0`〜`9` `@ ? [ ] _` の 6 文字まで |
| 数、式 | `123`、`0FFH`、`1010B`、`'A'`、`'AB'`。`+ - * /` を左から順に、16 ビットで |
| 疑似命令 | `ORG`、`EQU`、`DB`/`DEFB`/`DM`/`DEFM`、`DW`/`DEFW`、`DS`/`DEFS`、`END`（アドレスなし） |
| 範囲を超える値 | 下位を取る（本体と同じ） |
| 先頭と始まり | `ORG` がなければ `0100H`。始まり（`--start-record`）は最初のバイト |

本体が受け付けないものはエラー（メッセージに本体の文を付ける）、本体が黙って 1 回目の読みで 0 にするもの（`EQU`、`ORG`、`DS` の後ろで決まる名前。後ろのラベルのアドレスがずれる）は警告にします。警告は標準エラーに出し、終了コードは 0 です。`--org` と `-D` は使えません。

## ROM の番地の名前（include/g850.inc）

`include/g850.inc` は、PC-G850 の ROM の呼び出し口、頁 0 の内部のルーチン、ワークエリア、頁 1〜21 のルーチンの番地に名前を付けた `EQU` の集まりです。`-I` でこのフォルダを指定して `INCLUDE` すると、`CALL PUTCHR` や `LD A,(YLINES)` のように名前で書けます。

```asm
        INCLUDE "g850.inc"
        ORG     0100H
        LD      A,'A'
        LD      DE,0000H        ; D = 行、E = 桁
        CALL    PUTCHR          ; 1 文字表示（BE62h）
        RET
```

```powershell
.\g850asm.cmd prog.asm -I include -o prog.bin
```

- 中身は 4 つの部に分かれています。機械語から呼ぶときは、1 の部の呼び出し口（`BC00h`〜`BFFFh`）を使うのが安全です。2 の部（頁 0 の内部）は呼び出し口の表を通さないので、ROM の版が違うと番地が違うかもしれません。4 の部（頁 1〜21）は、頁をまたぐ呼び出し（`FARCALLX`）を通して呼びます。呼び方はファイルの中のコメントにあります。
- 番地は手元の ROM（PC-G850V 系、22 頁）で調べたものです。PC-G850 / G850S などほかの ROM では違うかもしれません。
- 名前と番地の根拠は [解析資料](../docs/analysis/README.md) の各章（9 章 ROM のエントリ、17 章 主なルーチン、10 章 ワークエリアなど）にあります。ファイルにあるのは番地と名前と短い説明だけで、ROM の中身は入っていません。

## フォルダ

| 場所 | 内容 |
|---|---|
| `g850asm.cmd` | `app/g850asm.exe` を呼び出す |
| `include/g850.inc` | ROM の呼び出し口、ルーチン、ワークエリアの名前（`EQU`） |
| `src/G850Assembler.Core/` | アセンブラ本体（C# のライブラリ）。`InstructionEncoder.cs` が Z80 の命令 |
| `src/G850Assembler.Cli/` | コマンドライン |
| `tests/` | 自動テスト（Z80 の主ページ 256 命令と ED ページの表、CB ページの全命令、エラー） |
| `examples/` | `sum.asm` と生成結果 |
| `build.cmd`、`build.sh` | ビルド（`-TestOnly` / `--test-only` でテストだけ） |

ビルドには .NET 10 SDK が要ります。`build.cmd` と `build.sh` は、自動テストを動かし、通れば、.NET を中に持った 1 つの実行ファイルを `app/` に作ります。Windows x64 用の `g850asm.exe` は約 70 MB あるため、リポジトリに入れていません。使うだけの人は、作ってあるもの（[Releases](https://github.com/litchi-gh/pc-g850_tools/releases) の `pc-g850-tools-<種類>`）を展開して使います（[docs/tools/05](../docs/tools/05_INSTALL_WINDOWS.md)〜07 のインストールの章）。配布物は `scripts/package-tools.ps1` が作ります。
