# 8. コマンドで使う（Windows）

この章は Windows の PowerShell とコマンドプロンプト（cmd）で `g850asm` と `g850dasm` を使う例を集めたものです。1 本を作って確かめる、まとめてアセンブルする、ROM の全頁を扱う、出力を比べる、スクリプトにする、の順に、打つとおりに並べました。

オプションの意味の全部は [g850asm の使い方](01_ASSEMBLER.md#12-コマンドとオプション) と [g850dasm の使い方](02_DISASSEMBLER.md#23-コマンドとオプション) にあり、ここでは繰り返しません。入れ方は [5 章](05_INSTALL_WINDOWS.md)、Linux は [9 章](09_COMMAND_LINE_LINUX.md)、macOS は [10 章](10_COMMAND_LINE_MACOS.md) にあります。

[目次へ戻る](README.md)

## この章で分かること

- PowerShell と cmd での打ち方の決まりと、PATH の通し方
- よく使う組み合わせ（リスト付き、Intel HEX、`INCLUDE`、`-D` で作り分け）
- 作った BIN を逆アセンブルし、アセンブルし直して元と比べる方法
- フォルダの中の `.asm` をまとめてアセンブルする方法（PowerShell と cmd）
- 自分の ROM の全頁を逆アセンブルし、全部の頁を照合する方法
- `fc.exe /b`、`Get-FileHash`、`Format-Hex` での比べ方と見方
- スクリプト（`.ps1`、`.cmd`）にするときの決まりと落とし穴
- PowerShell と cmd の違い、文字コードの注意

| 節 | 内容 |
|---|---|
| [8.1](#81-始める前に) | 開き方、書き方、最初に覚えるコマンド |
| [8.2](#82-どこからでも打てるようにする) | PATH |
| [8.3](#83-よく使う組み合わせ) | 早見表 |
| [8.4](#84-1-本を作って確かめる) | アセンブル → 逆アセンブル → 比べる |
| [8.5](#85-まとめてアセンブルする) | フォルダの全部 |
| [8.6](#86-rom-の全頁) | ROM |
| [8.7](#87-出力を比べる) | `fc.exe`、ハッシュ、ダンプ |
| [8.8](#88-スクリプトにする) | `.ps1`、`.cmd` |
| [8.9](#89-powershell-と-cmd-の違い) | 記号、終了コード、`call` |
| [8.10](#810-文字コード) | UTF-8、Shift-JIS、BOM |
| [8.11](#811-困ったとき) | メッセージと対処 |

この章の例はどれも Windows 11 の PowerShell 5.1 と cmd で実際に打って確かめたものです（実験）。ファイルの場所は `...` で省いています。

## 8.1 始める前に

### 開き方

| シェル | 開き方 | プロンプト |
|---|---|---|
| PowerShell | スタートボタンを右クリック →「ターミナル」 | `PS C:\…>` |
| コマンドプロンプト（cmd） | スタートメニューで `cmd` と打つ。ターミナルの「∨」から選んでもよい | `C:\…>` |

この章は PowerShell を主に書き、cmd での書き方が違う所に cmd の例を並べます。

### この章の書き方

| 書き方 | 意味 |
|---|---|
| `C:\PockeCom\pc-g850-tools` | ツールを展開したフォルダ（[5.2](05_INSTALL_WINDOWS.md#52-取って展開する)） |
| `C:\work` | 自分のプログラムを置くフォルダの例 |
| `g850asm`、`g850dasm` | PATH に足した短い形（[5.3](05_INSTALL_WINDOWS.md#53-どこからでも打てるようにする)） |
| `#`（PowerShell）、`rem`（cmd）より右 | 説明 |

### 最初に覚えるコマンド

| したいこと | PowerShell | cmd |
|---|---|---|
| フォルダを移る | `cd C:\work` | `cd /d C:\work`（`/d` でドライブも変える） |
| 今いるフォルダ | `pwd` | `cd` |
| ファイルの一覧 | `dir`、`Get-ChildItem` | `dir` |
| フォルダを作る | `mkdir out` | `mkdir out` |
| ファイルを消す | `Remove-Item a.bin` | `del a.bin` |
| 中身を見る（UTF-8） | `Get-Content a.lst -Encoding UTF8` | `type a.lst`（[8.10](#810-文字コード)） |
| メモ帳で開く | `notepad a.asm` | `notepad a.asm` |
| 前のコマンド | `↑` キー | `↑` キー |
| 名前を補う | `Tab` キー | `Tab` キー |
| 止める | `Ctrl`+`C` | `Ctrl`+`C` |

空白のある名前は `"…"` で囲みます（例 `g850asm "my prog\a.asm"`。実験）。

## 8.2 どこからでも打てるようにする

PATH の足し方は [5.3](05_INSTALL_WINDOWS.md#53-どこからでも打てるようにする) にあります。どれが動くかは、次で調べられます。

```powershell
Get-Command g850asm, g850dasm
```

```bat
where g850asm g850dasm
```

`Get-Command`（PowerShell）と `where`（cmd）は、その名前で動くものの場所を出します。`C:\PockeCom\pc-g850-tools\g850asm.exe` と `…\g850dasm.exe` が出れば使えます（実験）。

## 8.3 よく使う組み合わせ

| したいこと | コマンド |
|---|---|
| BIN を作る | `g850asm prog.asm` |
| BIN とリストとシンボル表 | `g850asm prog.asm -l prog.lst -s prog.sym` |
| Intel HEX（SIO で送る） | `g850asm prog.asm -f hex` |
| `g850.inc` を使う | `g850asm prog.asm -I C:\PockeCom\pc-g850-tools\include` |
| 出力を別のフォルダへ | `g850asm src\prog.asm -o out\prog.bin`（`out` がなければ作る） |
| 定数を変えて作り分ける | `g850asm prog.asm -D MODEL=2 -o prog2.bin` |
| Shift-JIS の古いソース | `g850asm old.asm --encoding shift_jis` |
| BIN を ASM に戻す | `g850dasm prog.bin --org 100 -o prog_dis.asm` |
| Intel HEX を ASM に戻す | `g850dasm prog.ihx -o prog_hex.asm` |
| ROM の全頁 | `g850dasm PC-G850.ROM -o C:\work\rom\g850.asm` |
| ROM の 1 頁 | `g850dasm PC-G850.ROM --page 3 -o C:\work\rom\p03.asm` |
| 画面版を開く | `G850Disassembler` |
| 2 つの BIN を比べる | `fc.exe /b a.bin b.bin` |
| BIN の中身を見る | `Format-Hex prog.bin` |
| バージョン | `g850asm --version`、`g850dasm --version` |

`-D` で作り分けた例です。ソースは `LD A,MODEL` と `RET` の 2 行です（実験）。

```powershell
foreach ($m in 1, 2) { g850asm v.asm -D MODEL=$m -o "v$m.bin" }
```

```text
OK: 3 bytes, origin=0100h -> ...\v1.bin
OK: 3 bytes, origin=0100h -> ...\v2.bin
```

`v1.bin` は `3E 01 C9`、`v2.bin` は `3E 02 C9` になりました。

## 8.4 1 本を作って確かめる

画面の 3 行目と 4 行目に 1 行ずつ文字を出して、BASIC に戻るプログラム `hello.asm` を使います。作業用のフォルダ（例 `C:\work\hello`）を作り、エディタで次のとおりに打ち、`hello.asm` という名前を付けて **UTF-8** で保存します。

```asm
; hello.asm: 画面の 3 行目と 4 行目に文字を出して BASIC に戻る（PC-G850 / Z80、g850asm）
        INCLUDE "g850.inc"      ; ROM の番地の名前（PRINT など）

        ORG     0100H           ; 機械語エリアの先頭に置く

START:  LD      HL,LINE1        ; 1 本目の文字列の先頭
        LD      B,LINE1E-LINE1  ; 文字数
        LD      DE,0300H        ; D = 3 行目、E = 0 桁目
        CALL    PRINT           ; HL からの B 文字を出す
        LD      HL,LINE2        ; 2 本目
        LD      B,LINE2E-LINE2
        LD      DE,0400H        ; D = 4 行目
        CALL    PRINT
        RET                     ; 呼んだ所（BASIC）へ戻る

LINE1:  DB      "MADE WITH g850asm"
LINE1E:
LINE2:  DB      "ON THE PC. OK!"
LINE2E:
        END
```

| 行 | 意味 |
|---|---|
| `INCLUDE "g850.inc"` | ROM の呼び出し口などの番地に名前を付けたファイルを読み込む。`PRINT` は `BFF1h` になる（[INCLUDE ファイル](26_INCLUDE_FILES.md)） |
| `ORG 0100H` | この後の命令を `0100h` から置く。`g850asm` は `ORG` がないと `0000h` から置くので、必ず書く |
| `LD HL,LINE1` | 文字列の先頭の番地を HL に入れる |
| `LD B,LINE1E-LINE1` | 文字数を B に入れる。ラベルの差なので、文字列を変えても数え直さなくてよい |
| `LD DE,0300H` | D に行（0〜5）、E に桁（0〜23）を入れる |
| `CALL PRINT` | ROM の `PRINT`（`BFF1h`）で、HL からの B 文字を D 行 E 桁から出す（[ROM のエントリ](../analysis/09_ROM_ENTRIES.md)） |
| `RET` | `CALL &H100` を打った BASIC に戻る |
| `DB "…"` | 文字のコードを並べる。小文字もそのまま出る |

文字を 3 行目より下に出すのは、戻った後で BASIC が `CALL &H100` の次の行に `>` を書くからです（[はじめての機械語](../course/01_FIRST_PROGRAM.md) §1.6）。

`hello.asm` のあるフォルダで、次を順に打ちます。

```powershell
cd C:\work\hello
$inc = "C:\PockeCom\pc-g850-tools\include"
g850asm hello.asm -I $inc -l hello.lst -s hello.sym
g850asm hello.asm -I $inc -f hex
g850dasm hello.bin --org 100 -o hello_dis.asm
g850asm hello_dis.asm -o rebuilt.bin
fc.exe /b hello.bin rebuilt.bin
```

```text
OK: 54 bytes, origin=0100h -> ...\hello.bin
OK: 54 bytes, origin=0100h -> ...\hello.ihx
OK: 54 bytes, origin=0100h, 32 instructions, 1 DB bytes -> ...\hello_dis.asm
OK: 54 bytes, origin=0100h -> ...\rebuilt.bin
Comparing files hello.bin and REBUILT.BIN
FC: no differences encountered
```

| 行 | 何をするか |
|---|---|
| 2 | `g850.inc` のフォルダを変数 `$inc` に入れておく。長いパスを何度も打たずに済む |
| 3 | BIN、リスト、シンボル表を作る。`g850.inc` の名前もシンボル表に全部入るので、`hello.sym` は 700 行を超える |
| 4 | Intel HEX を作る |
| 5 | BIN を ASM に戻す。`--org 100` は 16 進で `0100h` |
| 6 | 戻した ASM を、別の名前でアセンブルする |
| 7 | 1 バイトずつ比べる |

`-I` を書き忘れると `File not found: g850.inc` で止まります（実験）。リスト `hello.lst` の後ろの方に自分のソースの行が出ます。最後の命令が `C9`（`RET`）になっているかを見る癖をつけると、戻らないプログラムを動かさずに済みます。

```text
0100     21 17 01                  hello.asm(6): START:  LD      HL,LINE1        ; 1 本目の文字列の先頭
...
0116     C9                        hello.asm(14):         RET                     ; 呼んだ所（BASIC）へ戻る
```

エミュレータでは、[3.3](03_WORKFLOW.md#33-エミュレータで試す) の手順で `MON` → `USER01FF` で場所を取り、`POKE` の行で入れて、`CLS` → `CALL &H100` と打ちます。3 行目と 4 行目に文字が出て、BASIC の `>` に戻りました（実験）。

![hello.asm を動かしたあとのエミュレータの液晶](../images/screens/hello.png)

BIN の中身を見るなら `Format-Hex` です。

```powershell
Format-Hex hello.bin
```

左に位置（16 進）、真ん中に 16 バイトずつの値、右に文字が出ます。位置はファイルの先頭からの数なので、番地にするには `0100h` を足します。

> [!IMPORTANT]
> `-o` を付けずに `g850dasm hello.bin --org 100` と打つと、出力は `hello.asm` になります。自分のソースと同じ名前なので、`... exists and was not written by g850dasm. Name the output with -o, or replace it with --force` と出て止まります（実験）。逆アセンブルの出力にはいつも `_dis` などを付けた名前を `-o` で与えます。

## 8.5 まとめてアセンブルする

`src` の中の `.asm` を全部アセンブルし、BIN とリストを `out` に作ります。

### PowerShell

```powershell
$failed = 0
Get-ChildItem src\*.asm | ForEach-Object {
  g850asm $_.FullName -o "out\$($_.BaseName).bin" -l "out\$($_.BaseName).lst"
  if ($LASTEXITCODE -ne 0) { $failed++ }
}
"失敗: $failed"
```

| 部分 | 意味 |
|---|---|
| `Get-ChildItem src\*.asm` | `src` の中の `.asm` を全部探す |
| `ForEach-Object { … }` | 見つかった 1 つずつに `{ }` の中を行う。`$_` がそのファイル |
| `$_.FullName`、`$_.BaseName` | ファイルの完全な名前、拡張子を除いた名前（`a1.asm` なら `a1`） |
| `"out\$($_.BaseName).bin"` | `"…"` の中の `$( )` は、計算した値をそこに入れる |
| `$LASTEXITCODE` | すぐ前のコマンドの終了コード。`g850asm` は成功で 0、エラーで 1 |

3 つのうち 1 つにわざと間違いを入れたときの出力です（実験）。

```text
OK: 3 bytes, origin=0100h -> ...\out\a1.bin
OK: 3 bytes, origin=0100h -> ...\out\a2.bin
...\src\bad.asm(3): error: Value 300 outside -128..255
失敗: 1
```

1 つが失敗しても、残りは続けてアセンブルします。`out` のフォルダは `g850asm` が作ります。失敗したものの出力ファイルは作られません（前に作ったものは残ります。[1.2.3](01_ASSEMBLER.md#123-終了コードと失敗したときの出力)）。

### cmd

```bat
set FAILED=0
for %f in (src\*.asm) do @(g850asm "%f" -o "out\%~nf.bin" -l "out\%~nf.lst" || set FAILED=1)
echo FAILED=%FAILED%
```

| 部分 | 意味 |
|---|---|
| `for %f in (src\*.asm) do …` | 当てはまるファイルの 1 つずつに `do` の後ろを行う。`%f` がそのファイル |
| `%~nf` | `%f` の拡張子を除いた名前 |
| `\|\| set FAILED=1` | 前のコマンドが失敗したら（終了コードが 0 でなければ）右を行う |

バッチファイル（`.cmd`）の中では、`%f` を `%%f`、`%~nf` を `%%~nf` と `%` を 2 つにします（[8.8](#88-スクリプトにする)）。

## 8.6 ROM の全頁

自分の本体から吸い出した ROM を逆アセンブルします。**出力はリポジトリの外の作業用のフォルダに置き、配ったり公開したりしないでください**（[g850dasm の使い方](02_DISASSEMBLER.md#28-rom-を逆アセンブルする)）。

```powershell
cd C:\work\rom
g850dasm PC-G850.ROM -o out\g850.asm
```

```text
OK: 16384 bytes, origin=8000h, ... -> ...\out\g850_p00.asm
OK: 16384 bytes, origin=C000h, ... -> ...\out\g850_p01.asm
...
```

22 頁の ROM で、`g850_p00.asm`〜`g850_p21.asm` の 22 個ができ、2 秒ほどで終わりました（実験）。頁 0 は `8000h`、ほかの頁は `C000h` を先頭の番地として逆アセンブルします。

| 打ち方 | できるもの |
|---|---|
| `g850dasm PC-G850.ROM -o out\g850.asm` | `out\g850_p00.asm` 〜（`-o` の名前に `_pNN` を付けたもの） |
| `g850dasm PC-G850.ROM --page 3 -o out\p03.asm` | `out\p03.asm` だけ |
| `g850dasm PC-G850.ROM --page 3` | ROM の隣に `PC-G850_p03.asm`（入力の名前に `_pNN`） |
| `g850dasm PC-G850.ROM` | ROM の隣に `PC-G850_p00.asm` 〜。ROM のフォルダに出てしまうので避ける |

### 全部の頁を照合する

頁ごとのファイルをアセンブルし直し、ROM のその頁の 16 KB と比べます。逆アセンブラが正しく働いていることを、自分の ROM で確かめられます。

```powershell
$rom = [IO.File]::ReadAllBytes((Resolve-Path PC-G850.ROM))
$head = $rom.Length % 16384                  # 先頭に付いた 64 バイト（なければ 0）
$pages = ($rom.Length - $head) / 16384
$ng = 0
for ($p = 0; $p -lt $pages; $p++) {
  $nn = '{0:D2}' -f $p; $off = $head + $p * 16384
  [IO.File]::WriteAllBytes("$PWD\out\p$nn.bin", $rom[$off..($off + 16383)])
  g850asm "out\g850_p$nn.asm" -o "out\re_p$nn.bin" | Out-Null
  fc.exe /b "out\p$nn.bin" "out\re_p$nn.bin" | Out-Null
  if ($LASTEXITCODE -ne 0) { "違う: 頁 $nn"; $ng++ }
}
"$pages 頁、違い $ng"
```

| 行 | 何をするか |
|---|---|
| 1 | ROM を全部メモリに読む |
| 2、3 | 大きさを 16 KB で割った余りが先頭の付け足し、残りを 16 KB で割ったものが頁の数 |
| 6 | 頁の番号を 2 桁にする（`03` など） |
| 7 | その頁の 16 KB を `pNN.bin` に書き出す |
| 8、9 | 頁のファイルをアセンブルし、元の 16 KB と比べる。`\| Out-Null` は画面に出さない |

手元の ROM（22 頁）では `22 頁、違い 0` と出て、9 秒ほどで終わりました（実験）。

## 8.7 出力を比べる

| 道具 | 打ち方 | 同じとき | 違うとき |
|---|---|---|---|
| `fc.exe /b` | `fc.exe /b a.bin b.bin` | `FC: no differences encountered`（日本語の表示では「相違点は検出されませんでした」）。終了コード 0 | 違う位置（16 進）と 2 つの値を並べる。終了コード 1 |
| `fc.exe`（`/b` なし） | `fc.exe a.asm b.asm` | 同じ | 違う行を前後の行と一緒に出す |
| `Get-FileHash` | `Get-FileHash a.bin, b.bin` | `Hash` が同じ | `Hash` が違う |
| `Compare-Object` | `Compare-Object (Get-Content a.asm) (Get-Content b.asm)` | 何も出ない | 片方だけにある行に `<=`、`=>` を付ける |

`fc.exe /b` で違うときの例です。`a1.bin`（`3E 01 C9`）と `a2.bin`（`06 00 C9`）を比べました（実験）。

```text
Comparing files OUT\a1.bin and OUT\A2.BIN
00000000: 3E 06
00000001: 01 00
```

長さが違うときは、短い方の終わりまでの違いの後に `FC: ...\HELLO.BIN longer than OUT\a1.bin` が出ます（実験）。

> [!WARNING]
> PowerShell で `fc` とだけ打つと、`fc` は `Format-Custom` という別のコマンドの短い名前として読まれ、そちらが動きます。必ず `fc.exe` と書きます。cmd では `fc` でかまいません。

Intel HEX どうしは文字で比べられます。`g850asm` が作った HEX を逆アセンブルして `-f hex` でアセンブルし直すと、`fc.exe`（`/b` なし）で元の HEX と比べて同じでした（実験）。逆アセンブルした ASM どうしを比べるときは、先頭のコメント（`; Input: RAW, 54 bytes` と `; Input: Intel HEX, 54 bytes in 1 block`）が入力の形で違うことに気を付けます（実験）。

## 8.8 スクリプトにする

### PowerShell のスクリプト（.ps1）

`src` の `.asm` を全部アセンブルし、逆アセンブルし直して元と比べるスクリプトです。`make.ps1` という名前で保存します。

```powershell
# make.ps1: src の *.asm を全部アセンブルし、逆アセンブルし直して元と同じかを確かめる
param([string]$Src = 'src', [string]$Out = 'out')
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Out | Out-Null
$bad = 0
foreach ($f in Get-ChildItem "$Src\*.asm") {
    $name = $f.BaseName
    g850asm $f.FullName -o "$Out\$name.bin" -l "$Out\$name.lst"
    if ($LASTEXITCODE -ne 0) { $bad++; continue }
    g850dasm "$Out\$name.bin" --org 100 -o "$Out\${name}_dis.asm" | Out-Null
    g850asm "$Out\${name}_dis.asm" -o "$Out\${name}_re.bin" | Out-Null
    fc.exe /b "$Out\$name.bin" "$Out\${name}_re.bin" | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Host "DIFF: $name"; $bad++ }
}
Write-Host "失敗: $bad"
exit $bad
```

| 行 | 何をするか |
|---|---|
| `param(…)` | スクリプトに渡す値。`-Src`、`-Out` で変えられ、省くと `src`、`out` |
| `$ErrorActionPreference = 'Stop'` | PowerShell のコマンドが失敗したら、そこで止める。`g850asm` の失敗は止めないので、`$LASTEXITCODE` を見る |
| `"$Out\${name}_dis.asm"` | `$name_dis` と書くと、別の変数 `name_dis` と読まれる。`${name}` で名前の終わりを示す |
| `continue` | アセンブルに失敗したものは飛ばして次へ |
| `exit $bad` | 失敗の数を終了コードにする。0 なら全部よい |

実行します。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File make.ps1
```

`-ExecutionPolicy Bypass` は今回だけスクリプトの実行を許す、`-NoProfile` は自分の設定のファイルを読まない、という意味です。PC の設定は変わりません。中身を知っているスクリプトだけに使ってください。

> [!WARNING]
> **日本語を含む `.ps1` は、BOM 付きの UTF-8 で保存します。** Windows PowerShell 5.1 は BOM のない `.ps1` を Shift-JIS として読みます。上のスクリプトを BOM なしで保存したところ、1 行目のコメントの文字が化けて次の行と混ざり、`Cannot bind argument to parameter 'Path' because it is null.` で止まりました。BOM を付けると動きました（実験）。メモ帳なら「名前を付けて保存」の文字コードで「UTF-8 (BOM 付き)」を選びます。

### バッチファイル（.cmd）

```bat
@echo off
rem make.cmd: src の *.asm を全部アセンブルする
setlocal
if not exist out mkdir out
set BAD=0
for %%f in (src\*.asm) do (
  g850asm "%%f" -o "out\%%~nf.bin" -l "out\%%~nf.lst"
  if errorlevel 1 set /a BAD+=1
)
echo BAD=%BAD%
exit /b %BAD%
```

| 行 | 何をするか |
|---|---|
| `@echo off` | 打ったコマンドを画面に出さない |
| `setlocal` | このファイルの中で変えた変数（`BAD` など）を、終わったら元に戻す |
| `for %%f in (…) do ( … )` | バッチファイルの中では `%` を 2 つ重ねる |
| `if errorlevel 1 …` | 終了コードが 1 以上なら右を行う |
| `set /a BAD+=1` | 数として 1 足す |
| `exit /b %BAD%` | このバッチファイルを、その終了コードで終える |

PowerShell からは `.\make.cmd`、cmd からは `make` で動かします。3 つのうち 1 つに間違いを入れたフォルダで `BAD=1` と出ました（実験）。バッチファイルの改行は CR LF にします（リポジトリの `.gitattributes` も `.cmd` を CR LF に決めています）。

## 8.9 PowerShell と cmd の違い

| 項目 | PowerShell | cmd |
|---|---|---|
| 今いるフォルダのコマンド | `.\make.cmd` と `.\` が要る | `make` でよい |
| `.cmd` を呼んで戻る | そのまま書けば戻る | バッチファイルの中では `call` が要る |
| 終了コード | `$LASTEXITCODE` | `%ERRORLEVEL%`、`if errorlevel 1` |
| 成功したら次 | `a; if ($LASTEXITCODE -eq 0) { b }`（5.1 は `&&` がない） | `a && b` |
| 失敗したら | `if ($LASTEXITCODE -ne 0) { … }` | `a \|\| b` |
| 変数 | `$name`。**大文字と小文字を区別しない**（`$t` と `$T` は同じ変数） | `%NAME%` |
| `$` で始まる語 | 変数として読む。`--org $100` は `$100` が空になる | そのまま渡す |
| `&` | 呼び出しの記号 | コマンドの区切り |
| `fc` | `Format-Custom` の短い名前。`fc.exe` と書く | `fc` でよい |
| ファイルを 1 つずつ | `Get-ChildItem *.asm \| ForEach-Object { $_ }` | `for %f in (*.asm) do …` |
| 標準エラーをファイルへ | `2> err.txt` だと PowerShell の形のエラーとして書かれる | `2> err.txt` でそのまま書かれる |

### アドレスの書き方

`--org` には `100`、`0x100`、`100h`、`$100`、`&H100` が使えます（[1.2.1](01_ASSEMBLER.md#121-値の書き方)）。シェルによっては記号が別の意味に読まれるので、**`100` か `0x100` か `100h` を使うのが安全です**。試した結果は次のとおりです（実験）。

| 書き方 | PowerShell | cmd |
|---|---|---|
| `--org 100`、`0x100`、`100h` | 通る | 通る |
| `--org $100` | `$100` が変数として空になり、`Invalid address: -o`。`'$100'` と囲めば通る | 通る |
| `--org &H100` | `&` を書けないと言われて、打った行が動かない（`AmpersandNotAllowed`）。`'&H100'` と囲めば通る | `&` を区切りと読み、`Missing value for --org` と `'H100' is not recognized …`。`"&H100"` と囲めば通る |

### PowerShell 5.1 と外のコマンドのエラー

`g850asm` のエラーは標準エラーに出ます。PowerShell 5.1 で `2>&1` や `2> ファイル` を付けると、その行が `NativeCommandError` という PowerShell の形のエラーに包まれて出ます（実験）。エラーの文だけが欲しいときは、`2>` を付けずに画面で読むか、cmd で `2> err.txt` とします。終了コードは `$LASTEXITCODE` で正しく分かります。

## 8.10 文字コード

| もの | 文字コード | 注意 |
|---|---|---|
| ソース（`.asm`） | 既定は UTF-8（BOM はあってもなくてもよい） | Shift-JIS で書いたものは `--encoding shift_jis`（[1.7](01_ASSEMBLER.md#17-文字コード)） |
| リスト、シンボル表、逆アセンブルの出力 | UTF-8 | PowerShell 5.1 の `Get-Content` は `-Encoding UTF8` を付けないと化ける |
| Intel HEX | ASCII | どれで読んでもよい |
| `.ps1` | BOM 付きの UTF-8 | BOM がないと 5.1 は Shift-JIS として読む（[8.8](#88-スクリプトにする)） |
| `.cmd` | 日本語は `rem` の行だけにするのが無難 | `rem` の行に UTF-8 の日本語を書いた [8.8](#88-スクリプトにする) の `make.cmd` は、コードページ 65001 でも 932 でも動いた（実験）。`echo` で日本語を出すと、コードページによって化ける |

Shift-JIS で保存したソースを、何も付けずにアセンブルしたときの出力です（実験）。

```text
error: Unable to translate bytes [83] at index 2 from specified code page to Unicode.
```

`--encoding shift_jis` を付けると通り、`DB "ｱｲｳ"` は `B1 B2 B3` になりました（実験）。半角カナは UTF-8 で書いても同じ `A1h`〜`DFh` になります。

リストを化けずに見る方法です。

```powershell
Get-Content hello.lst -Encoding UTF8     # PowerShell 5.1
notepad hello.lst                        # メモ帳は UTF-8 を自分で見分ける
```

```bat
chcp 65001
type hello.lst
```

`chcp 65001` は cmd の文字の表し方（コードページ）を UTF-8 にするコマンドです。そのウィンドウを閉じるまで効きます。`Get-Content` に `-Encoding UTF8` を付けないと、リストの中の日本語のコメントが `逕ｻ髱｢縺ｮ` のように化けました（実験）。

PowerShell の `>` や `Out-File` でファイルに書くと、5.1 の既定では UTF-16 のファイルになります（設定で変わります。この章を書いた PC は UTF-8 に変えてあったので、既定の動きは確かめていません）。ほかのツールで読むファイルは `| Out-File -Encoding utf8 log.txt` と文字コードを決めて書きます。

## 8.11 困ったとき

| 症状、メッセージ | 原因と対処 |
|---|---|
| `g850asm` が認識されない | PATH にない（[8.2](#82-どこからでも打てるようにする)） |
| `fc` で `Format-Custom` のような表示になる | PowerShell では `fc.exe` と書く |
| `Invalid address: -o`（`--org $100`） | PowerShell が `$100` を変数として空にした。`--org 100` と書く |
| `Missing value for --org` と `'H100' is not recognized …` | `&H100` の `&` を cmd が区切りと読んだ。`--org 100` と書く |
| `RAW input requires a start address (--org)` | BIN の逆アセンブルに `--org` がない |
| `... exists and was not written by g850dasm` | 出力が自分のファイルと同じ名前。`-o` で別の名前にする |
| `File not found: g850.inc` | `-I` で `Assembler\include` を教えていない |
| `Unable to translate bytes [..] at index ..` | ソースが UTF-8 でない。`--encoding shift_jis` か、UTF-8 で保存し直す |
| バッチファイルが途中で終わる | `.cmd` を `call` なしで呼んだ |
| `.ps1` が意味の分からないエラーで止まる | BOM なしで保存した日本語の `.ps1`。BOM 付きの UTF-8 で保存し直す |
| 「このシステムではスクリプトの実行が無効」 | `powershell -ExecutionPolicy Bypass -File make.ps1` で動かす |
| 変数の値がいつの間にか変わった | PowerShell の変数は大文字と小文字を区別しない。`$t` と `$T` を別に使っていないか |
| リストの日本語が化ける | `Get-Content -Encoding UTF8`、`chcp 65001`、メモ帳 |

ほかは [困ったとき](15_TROUBLESHOOTING.md) にあります。

## まとめ

- PATH には `Assembler` と `DisAssembler` を足し、`g850asm`、`g850dasm` で打つ。
- 逆アセンブルの出力にはいつも別の名前を `-o` で与え、`fc.exe /b` で元と比べる。
- まとめて行うときは、PowerShell では `$LASTEXITCODE`、cmd では `errorlevel` を使う。
- アドレスは `100`、`0x100`、`100h` と書くと、どのシェルでも通る。
- 日本語の `.ps1` は BOM 付きの UTF-8、リストを読むときは `-Encoding UTF8`。

## 根拠の印

| 印 | 意味 |
|---|---|
| （実験） | Windows 11、PowerShell 5.1、cmd で `g850asm` 0.1.0、`g850dasm` 0.1.0 を動かして確かめた。ROM は手元の PC-G850V 系の 22 頁のもの |
| ソースを読んだ | `Assembler/`、`DisAssembler/` の C# のソースで確かめた |

## 次に読むもの

- オプションの全部: [g850asm の使い方](01_ASSEMBLER.md)、[g850dasm の使い方](02_DISASSEMBLER.md)
- 作って動かす流れ: [作って動かす流れ](03_WORKFLOW.md)
- Linux、macOS: [9 章](09_COMMAND_LINE_LINUX.md)、[10 章](10_COMMAND_LINE_MACOS.md)
