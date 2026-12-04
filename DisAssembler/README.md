# g850dasm / G850Disassembler

Z80 の機械語を、`g850asm` でアセンブルし直せる ASM に戻します。出力は、元のバイト列と完全に一致するように作ります。

- `g850dasm`: コマンドライン（Windows、Linux、macOS）
- `G850Disassembler`: 画面（Windows）

読めるものは 3 つです。

| 入力 | `--format` | アドレス |
|---|---|---|
| Z80 の機械語（BIN） | `raw` | `--org` で教える |
| Intel HEX | `hex` | ファイルに入っている。とびとびのブロックはそれぞれ `ORG` にする。本体のモニタの `W` が送る形（行の終わりが CR だけ、最後に `1Ah`）も読める |
| PC-G850 の ROM | `rom` | 頁 0 は 8000h、ほかの頁は C000h（Z80 から見える場所） |

`--format` を省くと、名前で決めます（`.ihx` と `.hex` は Intel HEX、`.rom` は ROM、ほかは BIN）。`--format` には `bin`（`raw` と同じ）、`ihex`（`hex` と同じ）も使えます。`.bin` の名前でも、64 KB より大きく 16 KB の倍数のファイルは ROM として読みます。

このフォルダで打つ例です。

Windows（PowerShell）

```powershell
.\g850dasm.cmd program.bin --org 100 -o program.asm
.\g850dasm.cmd program.ihx -o program.asm
.\g850dasm.cmd PC-G850.ROM -o out\g850.asm
.\g850dasm.cmd PC-G850.ROM --page 3 -o page3.asm
.\G850Disassembler.cmd
```

Linux、macOS

```sh
app/g850dasm program.bin --org 100 -o program.asm
app/g850dasm PC-G850.ROM -o out/g850.asm
```

| 行 | 何をするか |
|---|---|
| 1 | 機械語だけのファイルを、0100h から置いたものとして ASM に戻す |
| 2 | Intel HEX を ASM に戻す。アドレスはファイルから読む |
| 3 | ROM の全部の頁を、頁ごとのファイル（`g850_p00.asm`、`g850_p01.asm` …）に戻す |
| 4 | ROM の頁 3 だけを戻す |
| 5 | 画面で使うツールを開く（Windows だけ） |

## オプション

| オプション | 内容 |
|---|---|
| `-f`、`--format raw\|hex\|rom` | 入力の形式 |
| `--org アドレス` | BIN を置いたアドレス（BIN では必須）。ROM の 1 頁のときは 8000h / C000h の代わりに使う |
| `--page N\|all` | ROM の頁（既定は `all`） |
| `-o`、`--output パス` | 出力先（既定は入力と同じ名前の `.asm`。ROM の 1 頁のときは `名前_pNN.asm`、全頁のときは名前の元） |
| `--force` | 逆アセンブラが作ったものではない同じ名前のファイルを置き換える |
| `--no-labels` | 分岐先をラベルにせず数のままにする |
| `--no-addresses`、`--no-bytes` | コメントのアドレス、機械語を出さない |

## ROM のファイル

ROM は 16 KB の頁を順に並べたものです（PC-G850 は 18 頁、PC-G850S は 19 頁、PC-G850V・G850VS は 22 頁）。先頭に g800 の 64 バイトの RAM 初期値が付いていてもかまいません（読み飛ばします）。エミュレータの `app\rom` に置く ROM と同じ形です。

Z80 のメモリでは、頁 0 が 8000h〜BFFFh にいつも見え、ほかの頁はポート 69h で選ぶと C000h〜FFFFh に見えます。そのため、頁 0 は `ORG $8000`、ほかの頁は `ORG $C000` で出します。頁ごとのファイルは、アセンブルし直すとその頁の 16 KB と同じになります。

ROM の中身を逆アセンブルしたものは、配ったり公開したりしないでください。

## 出力の読み方

```asm
        ORG $0100

        LD     B,$0A                    ; 0100 | 06 0A
L0103:
        ADD    A,B                      ; 0103 | 80
        DJNZ   L0103                    ; 0104 | 10 FD
        DB     $ED,$4C                  ; 0106 | ED 4C | byte-preserving fallback; decoded: NEG
```

- コメントはアドレスと機械語です。
- 分岐先（`JP` `JR` `DJNZ` `CALL`）が命令の先頭のときは `L` + アドレスのラベルにします。
- 先頭から順にデコードします。コードとデータは区別しません。

### DB になるもの

1 命令ごとに `g850asm` で符号化し直して照合し、同じバイト列にならないものは `DB` にします。意味は注記に残します。

| 例 | 理由 |
|---|---|
| `ED 4C`（`NEG` の別の符号）、`ED 63 nn`（`LD (nn),HL` の長い形） | `g850asm` は別の符号を作る |
| `ED 00` など | 決まっていない ED の命令 |
| `DD 00` の `DD` | 後ろの命令に効かないプレフィックス。`DD` だけを `DB` にして、後ろは命令として読む |
| 末尾で切れた命令 | 残りのバイトを `DB` にする |

## フォルダ

| 場所 | 内容 |
|---|---|
| `g850dasm.cmd`、`G850Disassembler.cmd` | `app/` の実行ファイルを呼び出す |
| `src/G850Disassembler.Core/` | 逆アセンブラ本体。`InputImage.cs`（入力の形式）、`Decoder.cs`（Z80 のデコードと照合）、`Disassembler.cs`（ラベル、出力） |
| `src/G850Disassembler.Cli/`、`src/G850Disassembler.Gui/` | コマンドライン、画面 |
| `tests/` | 自動テスト（全ページの全命令と乱数データの往復、Intel HEX、ROM の頁） |
| `build.cmd`、`build.sh` | ビルド（`-TestOnly` / `--test-only` でテストだけ） |

ビルドには .NET 10 SDK が要ります。`build.cmd` と `build.sh` は、逆アセンブラとアセンブラの自動テストを動かし、通れば実行ファイルを `app/` に作ります。Windows x64 用の実行ファイルは 1 つ 70〜120 MB あるため、リポジトリに入れていません。使うだけの人は、作ってあるもの（[Releases](https://github.com/litchi-gh/pc-g850_tools/releases) の `pc-g850-tools-<種類>`。アセンブラといっしょに入っている）を展開して使います（[docs/tools/05](../docs/tools/05_INSTALL_WINDOWS.md)〜07 のインストールの章）。
