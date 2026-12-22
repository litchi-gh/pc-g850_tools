# 1. g850asm の使い方

この章は PC で動く Z80 のクロスアセンブラ `g850asm` の詳しい使い方です。準備、コマンドとオプション、出力するファイルの形、ソースの文法、疑似命令、エラーの一覧を順にまとめました。頭から読むより、書いていて迷ったときに引く辞書として使ってください。「クロス」とは、PC の上で、PC とは別の CPU（PC-G850 の Z80）の機械語を作るという意味です。

[目次へ戻る](README.md)

## この章で分かること

- `g850asm` の入れ方が書いてある場所と、試しに動かす方法
- すべてのオプション（`-o` `-f` `-l` `-s` `--org` `--fill` `--encoding` `--start-record` `-I` `-D` など）
- 出力するファイル（BIN、Intel HEX、リスト、シンボル表）の形と、`ORG` が飛び飛びのときの扱い
- ソースの書き方（行、ラベル、数、文字と文字列、式と演算子、命令の別の書き方、隠し命令）
- 疑似命令 `ORG` `EQU` `DB` `DW` `DS` `ALIGN` `INCLUDE` `INCBIN` `ASSERT` `END` とその別名
- パスの回り方と、後ろで定義した名前の使い方
- エラーメッセージの全部と、直し方
- 本体の内蔵アセンブラとの違い

## 1.0 はじめに

`g850asm` はテキストのソース（`.asm`）を読み、Z80 の機械語のファイルを作ります。

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart LR
  S["prog.asm<br>ソース"] --> A["g850asm"]
  I["INCLUDE のファイル<br>INCBIN のファイル"] --> A
  A --> B["prog.bin<br>機械語だけ（既定）"]
  A -->|"-f hex"| H["prog.ihx<br>Intel HEX"]
  A -->|"-l"| L["prog.lst<br>リスト"]
  A -->|"-s"| Y["prog.sym<br>シンボル表"]
```

| 項目 | 内容 |
|---|---|
| CPU | Z80。ザイログの書き方（`LD A,(HL)` など）の全命令と、よく使われる隠し命令 |
| アドレス | 16 ビット（`0000h`〜`FFFFh`） |
| 出力 | BIN（機械語だけ）、Intel HEX、リスト、シンボル表 |
| ソースの文字コード | UTF-8（既定）。Shift-JIS なども読める |
| 動く OS | Windows、Linux、macOS（.NET を中に持った 1 つの実行ファイル） |
| バージョン | 0.1.2（`--version` の表示） |

この章の出力の例はどれも `g850asm` 0.1.0 を実際に動かして写したものです（実験）。ファイルの場所は `...` で省いています。根拠の印は章末の「根拠の印」にあります。ソースの事実は `Assembler/src/` の C# のソースを読んで確かめました。

短い要約は [Assembler/README.md](../../Assembler/README.md) にあります。初めて機械語を書く人は [Z80 アセンブラ講座](../course/README.md) から、作ったものを動かすまでの流れは [作って動かす流れ](03_WORKFLOW.md) を読んでください。

## 1.1 準備

### 1.1.1 入れ方

`g850asm` は、配布物（Windows は zip、Linux と macOS は tar.gz）を展開して、どこからでも打てるようにすれば使えます。手順は [インストール（Windows）](05_INSTALL_WINDOWS.md)、[インストール（Linux）](06_INSTALL_LINUX.md)、[インストール（macOS）](07_INSTALL_MACOS.md) にあります。この章の例は、その手順どおりに入れて、どのフォルダからでも `g850asm` と打てる前提で書いています。

ツールのソースを直す人がソースから作る手順は、[設計 5 章](../design/05_BUILD_TEST_RELEASE.md) にあります。

### 1.1.2 試しに動かす

**Windows（PowerShell）**

```powershell
g850asm C:\PockeCom\pc-g850-tools\examples\sum.asm
g850asm prog.asm -o prog.bin -l prog.lst -s prog.sym
```

**Linux、macOS**

```sh
g850asm ~/pockecom/pc-g850-tools/examples/sum.asm
g850asm prog.asm -o prog.bin -l prog.lst -s prog.sym
```

| 行 | 何をするか |
|---|---|
| 1 | 配布物に入っている `sum.asm` をアセンブルする。出力先を書いていないので、ソースの隣に同じ名前の `sum.bin` を作る |
| 2 | 機械語（`-o`）に加えて、リスト（`-l`）とシンボル表（`-s`）も決めた名前で作る |

うまくいくと、大きさ、先頭のアドレス、出力先の 1 行が出ます（実験）。

```text
OK: 11 bytes, origin=0100h -> ...\examples\sum.bin
```

## 1.2 コマンドとオプション

```text
g850asm 入力.asm [オプション]
```

- 入力のソースは 1 つです。2 つ書くと `Specify one input assembly file` で止まります。
- オプションは入力の前に書いても後ろに書いてもかまいません。
- オプションの名前は大文字と小文字を区別します（`-o` はよいが `-O` は `Unknown option`）。
- 空白のあるパスは `"` で囲みます。
- 何も付けずに `g850asm` だけを打つと、使い方を出して終わります（終了コード 0）。

| オプション | 値 | 既定 | 内容 |
|---|---|---|---|
| `-o`、`--output` | パス | 入力の拡張子を `.bin`（`-f hex` なら `.ihx`）にしたもの | 機械語の出力先 |
| `-f`、`--format` | `bin` / `hex` | `bin` | `bin` は機械語だけ、`hex` は Intel HEX。大文字でもよい |
| `-l`、`--listing` | パス | 作らない | リスト（アドレス、機械語、ソース） |
| `-s`、`--symbols` | パス | 作らない | シンボル表（`名前 EQU $値`） |
| `--org` | アドレス（いつも 16 進） | `0` | `ORG` より前に置くアドレス。ソースの `ORG` があればそちらが効く |
| `--fill` | 0〜255 | `0` | `DS`、`ALIGN`（値を書かないとき）と、`ORG` の間の空きを埋める値 |
| `--encoding` | 名前 | `utf-8` | ソースの文字コード。Shift-JIS は `shift_jis` |
| `--start-record` | − | 書かない | `-f hex` のとき、`END 番地` の番地を開始番地のレコード（種類 05）として書く（[1.3.2](#132-intel-hex)） |
| `-I` | フォルダ | なし | `INCLUDE` と `INCBIN` を探す場所。何回でも書ける |
| `-D` | `名前=値` | なし | 定数を外から決める。`=値` を省くと 1。何回でも書ける |
| `--syntax` | `auto` / `builtin` / `g850asm` | `auto` | ソースの書式。`builtin` は本体の内蔵アセンブラの書式（行番号、左から順の式）で読み、本体と同じバイトを作る。`auto` は `; syntax: builtin` の注釈か、空でない全部の行が数字で始まるときに `builtin`、ほかは `g850asm`（[33 章](33_BUILTIN_ASM.md)）。この章の書き方は `g850asm` の書式のもの |
| `-h`、`--help` | − | − | 使い方を出す |
| `--version` | − | − | `g850asm 0.1.2 (Z80)` と出す |

### 1.2.1 値の書き方

| 対象 | 書き方 | 例 |
|---|---|---|
| `--org` | **いつも 16 進**。前後に付けてよいのは `$`、`&`、`&H`、`0x`、末尾の `h` | `100`、`0x100`、`100h`、`8000` は `8000h` |
| `--fill`、`-D` の値 | ソースの数と同じ（[1.4.2](#142-数)）。演算子も使えるが、名前は使えない | `255`、`0xFF`、`0FFh`、`0b1111`、`2*8` |
| `-D` の名前 | ソースの名前と同じ決まり（[1.4.1](#141-ラベルと名前)） | `MODEL`、`DEBUG` |

PowerShell では `$` で始まる語は変数、`&` は呼び出しの記号として読まれます。シェルを気にしなくてよい `100h` や `0x100`、`0xFF` の形が簡単です。

### 1.2.2 使う例

```text
g850asm prog.asm -f hex -o prog.ihx
g850asm prog.asm --org 100 --fill 0xFF
g850asm prog.asm -I inc -I ../common
g850asm prog.asm -D MODEL=0x50 -D DEBUG
g850asm old.asm --encoding shift_jis
```

| 行 | 何をするか |
|---|---|
| 1 | 機械語の代わりに、Intel HEX のファイルを作る |
| 2 | `ORG` のないソースを `0100h` から置く。`DS` などの空きは `FFh` で埋める |
| 3 | `INCLUDE` のファイルを、ソースの隣のほかに `inc` と `../common` からも探す |
| 4 | ソースの中で `MODEL` を `50h`、`DEBUG` を 1 として使えるようにする |
| 5 | Shift-JIS で書かれた古いソースを読む |

`-D` の例です。ソースの中の `MODEL`、`DEBUG`、`SIZE` を、コマンドで決めました（実験）。

```asm
        ORG     0100H
        DB      MODEL, DEBUG
        DS      SIZE
```

```text
> g850asm def.asm -D MODEL=0x50 -D DEBUG -D SIZE=2
OK: 4 bytes, origin=0100h -> ...\def.bin
```

できた 4 バイトは `50 01 00 00` です。`-D` で決めた名前をソースの中でもう一度定義すると `Duplicate symbol` になります。

### 1.2.3 終了コードと、失敗したときの出力

| 結果 | 終了コード | 画面 |
|---|---|---|
| 成功 | 0 | 標準出力に `OK: …` の 1 行 |
| `-h`、`--help`、`--version`、引数なし | 0 | 使い方かバージョン |
| エラー | 1 | 標準エラーにメッセージ（[1.8](#18-エラーメッセージ)） |

- **最初のエラーで止まります。** 1 回に出るエラーは 1 つです。
- エラーのときは出力ファイルを 1 つも変えません。前に作った `.bin` などはそのまま残ります（実験）。出力は全部いったん一時ファイルに書き、全部そろってから入れ替えます。
- 出力先のフォルダがなければ作ります。
- 出力、リスト、シンボル表が同じパスだったり、入力のソースや `INCLUDE` で読んだファイルと同じパスだったりするとエラーにして、何も書きません（Windows と macOS では大文字と小文字を区別せずに比べます）。

## 1.3 出力

| 出力 | 作るとき | 形 | 文字 |
|---|---|---|---|
| BIN | 既定（`-f bin`） | 機械語だけ。アドレスの情報はない | − |
| Intel HEX | `-f hex` | 1 行に 16 バイトまでのデータ（種類 00）と、終わりの行（種類 01） | ASCII。改行は OS のもの（Windows は CR LF） |
| リスト | `-l パス` | アドレス、機械語、`ファイル名(行番号): ソース` | UTF-8 |
| シンボル表 | `-s パス` | `名前 EQU $値` を名前の順に | UTF-8 |

成功したときの `origin=` は**バイトを出した一番小さいアドレス**です。`ORG` を書いていても、そこに何も置かなければ数えません。何も出力しないソースでは最後のアドレスになります。

### 1.3.1 BIN と、飛び飛びの ORG

BIN は出力したバイトの一番小さいアドレスから一番大きいアドレスまでを、隙間なく並べたものです。`ORG` で飛ばした間は `--fill` の値（既定 0）で埋めます。`ORG` を書く順番は関係ありません。先に大きいアドレスを書いても、BIN は小さいアドレスから始まります（実験）。

```asm
        ORG     0100H
        LD      A,1
        RET
        ORG     0108H
TABLE:  DB      1,2,3
```

| コマンド | できた BIN（11 バイト） |
|---|---|
| `g850asm gap.asm` | `3E 01 C9 00 00 00 00 00 01 02 03` |
| `g850asm gap.asm --fill 0xFF` | `3E 01 C9 FF FF FF FF FF 01 02 03` |

BIN にはアドレスが入っていません。本体やエミュレータに入れるときは、`OK:` の行の `origin=` のアドレスに置きます。

### 1.3.2 Intel HEX

`-f hex` の出力は、**`ORG` の間の空きを出しません**。上の `gap.asm` を `-f hex` にすると、ブロックが 2 つに分かれます（実験）。

```text
:030100003E01C9F4
:03010800010203EE
:00000001FF
```

| 部分 | 1 行目の例 | 意味 |
|---|---|---|
| `:` | `:` | 行の始まり |
| 長さ | `03` | データのバイト数（最大 16 = `10h`） |
| アドレス | `0100` | 置くアドレス |
| 種類 | `00` | `00` はデータ、`01` は終わり |
| データ | `3E01C9` | 機械語 |
| チェックサム | `F4` | 行の全バイトの和が 0 になるようにした値 |

- 空きを出さないので、本体のモニタの `R` で受けたとき、空きのメモリは前の中身のまま残ります（`R` で受けるのは確かめていません。[作って動かす流れ](03_WORKFLOW.md)）。
- `DS` と `ALIGN` で取った場所は空きではなく**バイトを出した場所**です。HEX にも埋める値のまま入ります（`DS 2,0EEH` は `EE EE` の 2 バイトになる。実験）。
- アドレスは 16 ビットなので、上位のアドレスの行（種類 02、04）は出しません。

#### 開始番地のレコード（--start-record）

`--start-record` を付けると、ソースの `END 番地`（`END START` など）の番地を、終わりの行の前に**開始番地のレコード**（種類 05。4 バイトの番地）として書きます（2026-12-02 から）。

```asm
        ORG     0100H
MSG:    DB      "HI THERE"
START:  LD      HL,MSG
        ...
        END     START
```

```text
> g850asm st.asm -f hex --start-record
:100100004849205448455245210001060811000382
:04011000CDF1BFC9A5
:0400000500000108EE      ← 開始番地 0108h
:00000001FF
```

| 読むもの | 開始番地のレコードの扱い（実験） |
|---|---|
| PC-G850 エミュレータ（プログラム読込、`pokecom-g850 run`） | その番地を `CALL` する（上の例は `CALL &H0108`）。レコードがないときは、中身から番地を推定するだけで、自分では実行しない |
| 本体のモニタの `R` | **受け付けない。** データの行は書き込んだあと、レコードの所で `I/O DEVICE ERROR` で止まる（種類 03 も同じ） |
| `g850dasm` | 読み飛ばす |

本体の `R` が受け付けないので、既定では書きません。実機へ送る HEX には付けないでください。種類 05 にしたのは、エミュレータが 03（CS:IP）と 05（32 ビットの番地）のどちらも読み、16 ビットの番地をそのまま書けるのが 05 だからです。

| 場合 | 結果 |
|---|---|
| `END` に番地がない、`END` がない | `--start-record needs END with an address (END START)` で止まる |
| `END` の番地が名前の間違いなど | `END address: Undefined symbol: …` で止まる |
| `-f bin` と一緒 | `--start-record is for -f hex` で止まる |
| `--start-record` なし | `END` の番地は使わず、間違いがあっても止まらない（これまでどおり） |

### 1.3.3 リスト

`row.asm`（[作って動かす流れ](03_WORKFLOW.md) の例）のリストです（実験）。

```text
Address  Machine code              Source
0000                               row.asm(1): ; 3 行目に A から X までの 24 文字を並べる（PC-G850 / Z80、g850asm）
0000                               row.asm(2): PUTCHR  EQU     0BE62H          ; A の文字を D 行 E 桁に出す。AF、BC、HL を壊す
0000                               row.asm(3): 
0100                               row.asm(4):         ORG     0100H
0100                               row.asm(5): 
0100     11 00 03                  row.asm(6): START:  LD      DE,0300H        ; D = 3 行目、E = 0 桁目
0103     0E 41                     row.asm(7):         LD      C,'A'           ; 最初の文字
0105     06 18                     row.asm(8):         LD      B,24            ; 24 文字
0107     79                        row.asm(9): LOOP:   LD      A,C
0108     C5                        row.asm(10):         PUSH    BC              ; PUTCHR が壊すので預ける
0109     CD 62 BE                  row.asm(11):         CALL    PUTCHR
010C     C1                        row.asm(12):         POP     BC
010D     0C                        row.asm(13):         INC     C               ; 次の文字
010E     1C                        row.asm(14):         INC     E               ; 次の桁
010F     10 F6                     row.asm(15):         DJNZ    LOOP
0111     C9                        row.asm(16):         RET
0112                               row.asm(17):         END
```

| 列 | 内容 |
|---|---|
| Address | その行のアドレス。バイトを出さない行（コメント、`EQU`、ラベルだけ）は、そのときのアドレス |
| Machine code | 出したバイト。8 バイトを超えると、次の行に続きのアドレスを付けて出す |
| Source | `ファイル名(行番号): ソースの行` |

- `INCLUDE` で読んだファイルの行はそのファイルの名前と行番号で出ます。`INCLUDE` の行そのものは出ません。
- `END` の後ろの行は出ません。
- 本体のモニタで打ち込むときは、このリストの機械語の列を写します（[作って動かす流れ](03_WORKFLOW.md)）。

### 1.3.4 シンボル表

上の `row.asm` のシンボル表です（実験）。

```text
LOOP EQU $0107
PUTCHR EQU $BE62
START EQU $0100
```

- ラベル、`EQU` の定数、`-D` の定数をすべて、名前の順（大文字と小文字を区別しない）に出します。
- 値が `0`〜`FFFFh` なら `$` の付いた 4 桁の 16 進、それ以外（負の数や大きな数）は 10 進で出します（`X EQU -5`、`Y EQU 70000`。実験）。
- そのまま `INCLUDE` できる形です。あるプログラムのラベルのアドレスを、別のプログラムから使うときに便利です。ただし同じ名前を両方で定義すると `Duplicate symbol` になります。

## 1.4 ソースの書き方

```text
ラベル: 命令 オペランド,オペランド ; コメント
```

```asm
START:  LD      A,(IX+5)        ; 全部そろった行
LOOP:                           ; ラベルだけ
        DJNZ    LOOP            ; ラベルなし
; コメントだけ
COUNT   EQU     10              ; 定数
```

- 1 行に書ける命令は 1 つです。
- 命令、レジスタ、疑似命令、名前の大文字と小文字は区別しません（`start` と `START` は同じ名前）。
- 字下げは自由です。ラベルを字下げしても、命令を行の先頭から書いてもかまいません。
- `;` から行の終わりまではコメントです。文字列や文字の中の `;` はコメントになりません（`DB ';'` は `3Bh`）。
- オペランドは `,` で区切ります。`,` の前後や括弧の中の空白は自由です（`LD A,(IX + 3)` も通る）。
- 行番号は書きません。`10 ORG 100H` のように内蔵アセンブラの形で書くと `Unknown instruction: 10` です。
- 改行は LF でも CR LF でもかまいません。

### 1.4.1 ラベルと名前

| 種類 | 書き方 | 例 |
|---|---|---|
| ラベル | `名前:`（`:` が要る） | `START:` |
| 定数 | `名前 EQU 式`、`名前 = 式`、`名前: EQU 式` | `COUNT EQU 10` |

- 使える文字は英字（`A`〜`Z`、`a`〜`z`）、数字、`_`、`.` です。数字では始められません。長さの制限はありません。日本語の名前は使えません。
- ラベルに `:` を付け忘れると、名前が命令として読まれて `Unknown instruction: START` になります。
- 同じ名前は 2 回定義できません（`Duplicate symbol`）。
- **ファイルやブロックの中だけで使える名前（ローカルラベル）はありません。** `.loop` のように `.` で始めても、ふつうの名前と同じでソース全体で 1 つです。`DRAW_LOOP`、`PRINT.1` のように名前を変えて付けます。
- 後ろで定義した名前も使えます（[1.6](#16-パスと前方参照)）。
- レジスタの名前（`A` `B` `C` `D` `E` `H` `L` `I` `R` `BC` `DE` `HL` `SP` `IX` `IY` `AF` `IXH` `IXL` `IYH` `IYL`）は、ラベル、`EQU`、`-D` の名前にできません（`The name of a register is not a symbol: C`）。オペランドではいつもレジスタとして読まれ、`C EQU 5` のあとの `LD A,C` も `LD A,C`（レジスタ）になって、名前が使われないためです（実験）。
- 条件の名前（`NZ` `Z` `NC` `PO` `PE` `P` `M`）もラベルに使わないでください。`P:` と書いた後ろの `JP P` は名前 `P` への `JP` になり、条件の `P` と見分けにくくなります（実験）。
- `ORG` と同じ行に書いたラベルは `ORG` で移る**前**のアドレスになります（実験）。`ORG` の後ろの場所に名前を付けるときは、次の行に書きます。

### 1.4.2 数

| 書き方 | 種類 | 例 |
|---|---|---|
| `123` | 10 進 | `24` |
| `0FFH`、`0FFh` | 16 進（末尾の `H`）。数字で始める | `0BE62H` |
| `$FF`、`&FF`、`&HFF`、`0xFF` | 16 進（前に付ける形） | `$1234`、`&H5678`、`0x9ABC` |
| `0b1010` | 2 進 | `0b10000000` |
| `1_000` | `_` は読み飛ばす（桁の区切り） | `0b1111_0000` |

- 末尾の `h` の判定は `0b` より先です。`0B8h` は 2 進ではなく 16 進の `B8h` です（実験）。
- 2 進の `1010B` の形は使えません（`Invalid number: 1010B`）。
- 16 進の `FFH` のように英字で始めると、名前として読まれます。`0FFH` と書きます。
- 値は 64 ビットの符号付きの整数として計算し、置くときに幅（1 バイト、2 バイト）を調べます（[1.4.6](#146-値の範囲)）。

### 1.4.3 文字と文字列

**文字**（`'A'`）はその文字コードの数として、式のどこにでも書けます。中身は 1 バイトでなければなりません（`'AB'` は `Character literal must contain one byte`）。

**文字列**（`"ABC"`）は `DB`（と別名の `DEFB` `DEFM` `BYTE`）の中だけで使えます。`DW` の中では `Strings are only valid in DB`、`LD A,"A"` は `Unexpected character in expression: "` です。文字列と数は `,` で並べられますが、文字列に演算子を付けることはできません（`"AB"+1` は `Quoted string expected`）。

| 書き方 | 意味 |
|---|---|
| 英数字と記号（`20h`〜`7Eh`） | その文字コード |
| `\n` `\r` `\t` `\0` | `0Ah`、`0Dh`、`09h`、`00h` |
| `\\` `\'` `\"` | `\`、`'`、`"` |
| `\xNN` | 16 進 2 桁の文字コード（`\x7F`） |
| 半角カナ（`｡`〜`ﾟ`） | 本体の `A1h`〜`DFh`（`"ｱｲｳ"` は `B1 B2 B3`、`"ｱﾟ"` は `B1 DF`。実験） |

- 上のどれでもない文字（ひらがな、全角カナ、漢字、全角の記号など）はエラーです（`'あ' is not a character of the PC-G850 as it is; …`）。本体の文字コードが PC と違うので、黙って別の文字にしないためです。グラフィック文字などは `\xNN` か数で書きます。
- ほかの `\` の後ろの文字は `Unknown string escape`、`\x` の後ろが 16 進 2 桁でないと `\x needs two hex digits` です。
- 文字コードの表は [キー操作、文字コード、エラー](../manual/15_CODES_ERRORS.md) にあります。

```asm
MSG:    DB      "HI",0,'!',"\n\x7F",-1     ; 48 49 00 21 0A 7F FF
KANA:   DB      "ｱｲｳ"                     ; B1 B2 B3
```

### 1.4.4 式と演算子

式は数、文字、名前、その行のアドレス、関数を、演算子と括弧でつないだものです。演算子を強い順に並べます。同じ強さのものは左から計算します。

| 順 | 演算子 | 意味 |
|---|---|---|
| 1 | `( )` | 括弧 |
| 1 | `+x` `-x` `~x` | 符号、ビットの反転（単項） |
| 2 | `*` `/` `%` | 掛け算、割り算、余り |
| 3 | `+` `-` | 足し算、引き算 |
| 4 | `<<` `>>` | 左シフト、右シフト（0〜63。`>>` は符号を保つ） |
| 5 | `&` | ビットごとの AND |
| 6 | `^` | ビットごとの XOR |
| 7 | `\|` | ビットごとの OR |

計算の例です（実験）。

| 式 | 値 |
|---|---|
| `2+3*4` | 14（内蔵アセンブラは左から計算して 20） |
| `(1+2)*3` | 9 |
| `7/2`、`-7/2` | 3、-3（0 の方へ切り捨て） |
| `-7%2` | -1（符号は割られる数と同じ） |
| `-16>>2` | -4 |
| `1\|6`、`6&3`、`5^1` | 7、2、4 |
| `~0&0FFH` | 255 |

- 比較の演算子（`<` `>` `==` など）と、論理の演算子（`&&` `||` `!`）はありません。`1<2` は `Unexpected expression text: <2` です。
- 0 で割ると `Division by zero`、64 ビットを超えると `The result does not fit in 64 bits`、シフトの数が 0〜63 の外だと `Shift count must be 0..63` です。
- 括弧の深さは 200 までです（`Expression is nested too deeply`）。

### 1.4.5 その行のアドレスと関数

| 書き方 | 意味 | 例 |
|---|---|---|
| `$` | その行の先頭のアドレス | `JR $` は自分へ飛ぶ（`18 FE`）、`JR $+2` は次へ（`18 00`） |
| `*` | 同じ。数や名前の置ける場所で、掛け算とは区別する | `JP *`、`DW *+2` |
| `LOW(x)` | `x` の下位 8 ビット | `LOW(0BE62H)` = `62h` |
| `HIGH(x)` | `x` の 8〜15 ビット | `HIGH(0BE62H)` = `BEh` |

- `$` の後ろに 16 進の数字が続くと、16 進の数になります。`$A` はアドレスではなく 10 です。
- 関数の名前は大文字でも小文字でもよく、`LOW (x)` のように空白をあけてもかまいません。括弧は省けません（`LOW 1` は `Unexpected expression text: 1`）。ほかの名前に括弧を付けると `Unknown function` です。

### 1.4.6 値の範囲

置く幅に合わない値はエラーです。内蔵アセンブラのように黙って下位を取ることはしません。負の数もその幅の符号付きの範囲なら書けます。

| 置く所 | 書ける範囲 | 例 |
|---|---|---|
| 8 ビットの即値（`LD A,n` など）、`DB`、ポート番号 | -128〜255 | `LD A,-1` は `3E FF` |
| 16 ビットの即値、アドレス、`DW` | -32768〜65535 | `DW -1` は `FF FF` |
| `(IX+d)`、`(IY+d)` の d | -128〜127 | `(IX+200)` はエラー |
| `JR`、`DJNZ` の行き先 | 次の命令から -128〜+127 バイト。書くのは行き先のアドレス（`JR LOOP`、`JR $+2`）で、変位の数ではない | 届かないとエラー |
| `BIT`、`SET`、`RES` のビット番号 | 0〜7 | − |
| `IM` | 0、1、2 | − |
| `RST` | `00h`、`08h`、…、`38h` | `RST 38H` は `FF` |
| `ORG` | `0000h`〜`FFFFh` | − |
| `DS` の個数、`ALIGN` の境界 | 0〜65536、1〜65536 | − |
| `DS`、`ALIGN` の埋める値 | 0〜255 | − |

上位のバイトを捨てたいときは、`LOW()` や `&0FFH` で自分で切ります。

### 1.4.7 オペランドの書き方

| 種類 | 書き方 |
|---|---|
| 8 ビットのレジスタ | `A` `B` `C` `D` `E` `H` `L`、`I` `R`、隠しの `IXH` `IXL` `IYH` `IYL` |
| 16 ビットのレジスタ | `BC` `DE` `HL` `SP` `IX` `IY` `AF`、裏の `AF'` |
| メモリ | `(HL)`、`(IX+d)`、`(IX-d)`、`(IX)`、`(IY+d)`、`(BC)`、`(DE)`、`(SP)`、`(nn)` |
| ポート | `(n)`、`(C)` |
| 条件 | `NZ` `Z` `NC` `C` `PO` `PE` `P` `M`（`JR` は `NZ` `Z` `NC` `C` だけ） |
| 即値 | 式。前に `#` を付けてもよい（`LD A,#5`） |

**括弧の決まり**: オペランド**全体**が 1 組の括弧で囲まれているときはメモリ（またはポート）、そうでなければ値です。

| 書き方 | 意味 | 機械語（実験） |
|---|---|---|
| `LD A,(5)` | メモリの `0005h` を読む | `3A 05 00` |
| `LD A,(1+2)*3` | 値 9 | `3E 09` |
| `LD A,(IX)` | `(IX+0)` と同じ | `DD 7E 00` |
| `LD A,(A)` | 使えないレジスタ | `Invalid indirect register: (A)` |

### 1.4.8 命令の別の書き方

同じ命令に書き方がいくつかあるものです。どれで書いても同じバイトになります（実験）。

| 書き方 | 同じもの | 機械語 |
|---|---|---|
| `SUB A,B` | `SUB B` | `90` |
| `ADD B` | `ADD A,B` | `80` |
| `CP A,5`、`AND A,B` など | `CP 5`、`AND B` | `FE 05`、`A0` |
| `EX AF,AF` | `EX AF,AF'` | `08` |
| `SL1 C` | `SLL C`（隠し命令） | `CB 31` |
| `IN (C)` | `IN F,(C)`（隠し命令） | `ED 70` |
| `JP (IX)` | − | `DD E9` |
| `LD A,#5` | `LD A,5` | `3E 05` |

`ADD`、`ADC`、`SUB`、`SBC`、`AND`、`XOR`、`OR`、`CP` は、`A` を書いても書かなくてもかまいません。2 つ書くときの左は `A` だけです。16 ビットの `ADD HL,rr`、`ADC HL,rr`、`SBC HL,rr`、`ADD IX,rr`、`ADD IY,rr` は左を省けません。

Z80 には同じ動きの符号が 2 つある命令があります（`ED 4C` も `NEG` など）。`g850asm` が作るのは、そのうちの決まった 1 つ（ふつうの符号）だけです。ほかの符号は `DB` で書きます。

### 1.4.9 隠し命令

公表されていない Z80 の命令のうち、よく使われるものが書けます。意味は [CPU（Z80）](../analysis/02_CPU.md) §2.5 と [Z80 の命令](../analysis/14_Z80_INSTRUCTIONS.md) §14.12 にあります。

| 書き方 | 機械語の例（実験） | 内容 |
|---|---|---|
| `LD IXH,A`、`INC IXL`、`ADD A,IYH` など | `DD 67`、`DD 2C`、`FD 84` | IX、IY の上下 8 ビットを、`H` `L` の代わりに使う |
| `SLL r`、`SL1 r` | `CB 30` | 左シフトして bit 0 に 1 を入れる |
| `IN F,(C)`、`IN (C)` | `ED 70` | ポートを読み、フラグだけ変える |
| `OUT (C),0` | `ED 71` | ポートに 0 を書く。`0` 以外の値は `OUT (C) takes a register or 0` |
| `RES 0,(IX+1),A` など | `DD CB 01 87` | `(IX+d)` を操作し、結果を 3 つ目のレジスタにも写す。`RLC` などの回転とシフト、`SET`、`RES` で使える（`BIT` は使えない） |

`IXH` などは同じ命令の中で `H`、`L`、`(HL)`、`(IX+d)` と一緒に使えません（Z80 にその符号がないため）。`LD IXH,IYL` も使えません。エラーは [1.8.3](#183-命令とオペランド) にあります。

## 1.5 疑似命令

先頭に `.` を付けても同じです（`.ORG`、`.DB`、`.EQU`）。

| 疑似命令 | 別名 | 働き |
|---|---|---|
| `ORG 式` | − | 次から置くアドレスを決める |
| `名前 EQU 式` | `名前 = 式` | 名前に値を付ける |
| `DB 式,"文字列",…` | `DEFB`、`DEFM`、`BYTE` | 1 バイトずつ置く |
| `DW 式,…` | `DEFW`、`WORD` | 2 バイトずつ置く（下位が先） |
| `DS 個数[,値]` | `DEFS`、`SPACE` | 個数バイトの場所を取り、値で埋める |
| `ALIGN 境界[,値]` | − | アドレスが境界の倍数になるまで埋める |
| `INCLUDE "ファイル"` | − | ほかのソースをその場所に読み込む |
| `INCBIN "ファイル"[,位置[,長さ]]` | − | バイナリのファイルをその場所に置く |
| `ASSERT 式` | − | 式が 0 ならエラーにする |
| `END [式]` | − | ソースの終わり。後ろは読まない |

本体の内蔵アセンブラにある `DM` はありません（`DEFM` を使います）。マクロと条件付きアセンブル（`IF`）もありません。

### 1.5.1 ORG

```asm
        ORG     0100H
```

- 何回でも書けます。前より小さいアドレスへ戻ってもかまいません。
- 同じアドレスに 2 回バイトを置くとエラーです（`Overlapping output at 0101h`）。
- `ORG` がないと、`--org` のアドレス（既定は `0000h`）から始まります。本体の機械語エリアは `0100h` からなので、**先頭に `ORG 0100H` を書くのを忘れないでください**。
- 置いたバイトが `FFFFh` を超えるとエラーです（`Output exceeds the 16-bit address space (FFFFh)`）。

### 1.5.2 EQU

```asm
PUTCHR  EQU     0BE62H
WIDTH   =       24
AREA:   EQU     WIDTH*COUNT     ; COUNT は後ろで決めてもよい
COUNT   EQU     3
```

- 名前を付けずに `EQU` を書くと `EQU requires a label` です。
- 後ろで定義した名前も使えます。お互いを参照し合うと `Cyclic EQU definition` です。
- 1 つの名前に値は 1 つです。途中で値を変えることはできません。
- 本体の ROM のルーチンの番地は [ROM のエントリ](../analysis/09_ROM_ENTRIES.md) と同じ名前で `EQU` を書いておくと、ほかの資料と読み合わせやすくなります。

### 1.5.3 DB、DW

```asm
TABLE:  DB      1,2,0FFH,'A',"TEXT",0
WORDS:  DW      1234H,-1,TABLE      ; 34 12 FF FF とラベルのアドレス
```

- 値を 1 つも書かないと `DB requires data` です。
- 値の範囲は [1.4.6](#146-値の範囲) のとおりです。`DB 300` は `Value 300 outside -128..255` です。

### 1.5.4 DS、ALIGN

```asm
BUF:    DS      16              ; 16 バイト（--fill の値、既定 0 で埋める）
        DS      3,0FFH          ; FFh で 3 バイト
        ALIGN   8               ; アドレスを 8 の倍数にそろえる
        ALIGN   256,0           ; 256 の倍数まで 0 で埋める
```

- 埋めたバイトも出力に入ります。BIN でも HEX でも、そのバイトが出ます。
- `ALIGN` は、今のアドレスがもう境界の倍数なら何も置きません。
- 個数や境界が後ろで決まる名前でもかまいません（[1.6](#16-パスと前方参照)）。

### 1.5.5 INCLUDE

```asm
        INCLUDE "defs.inc"
        INCLUDE "lib/print.asm"
```

- 探す順は (1) `INCLUDE` を書いたファイルと同じフォルダ、(2) `-I` のフォルダを書いた順です。見つからないと `File not found: defs.inc` です。
- `-I` の相対パスはコマンドを打ったフォルダから数えます（ソースの場所からではありません）。
- ファイル名は `"` で囲みます。囲まないと `Quoted string expected` です。
- ファイル名の中の `\` は文字列のエスケープとして読まれます。`"inc\defs.inc"` は `Unknown string escape` になるので、`"inc/defs.inc"` か `"inc\\defs.inc"` と書きます（実験）。`/` で書けば、どの OS でも通ります。Linux と macOS では `\` も `/` に直してから探します。
- `INCLUDE` の行にラベルは付けられません（`INCLUDE cannot have a label`）。
- 読み込んだファイルの中の `INCLUDE` も使えます（深さ 64 まで）。自分を読み込むと `Recursive INCLUDE` です。
- 読み込んだファイルの中に `END` があると、**ソース全体がそこで終わります**（その後ろの元のファイルも読みません。実験）。読み込まれるファイルには `END` を書きません。
- 文字コードは `--encoding` がすべてのファイルに効きます。

### 1.5.6 INCBIN

```asm
FONT:   INCBIN  "font.bin"          ; 全部
        INCBIN  "data.bin",2        ; 3 バイト目から最後まで
        INCBIN  "data.bin",2,3      ; 3 バイト目から 3 バイト
```

- 探す場所は `INCLUDE` と同じです。
- 位置と長さはファイルの中に収まらなければなりません（`Value 100 outside 0..53` のように出ます）。
- 64 KB より大きいファイルは読めません（`INCBIN file is larger than 64 KiB`）。

### 1.5.7 ASSERT

式が 0 のときに `ASSERT failed` で止めます。0 以外なら何もしません。最後のパスだけで調べるので、後ろで決まる名前も使えます。

比較の演算子がないので、「`x` が 0 以上か」は `1+(x>>63)` で調べます。`x` が負なら `x>>63` が -1 になって全体が 0 になります。

```asm
        ORG     0100H
        ; …プログラム…
LAST:                                   ; 終わりの次のアドレス
        ASSERT  1+((01FFH-(LAST-1))>>63) ; USER01FF の範囲に収まらなければ止める
```

`DS 300H` を入れて大きくしたソースでは、この行で `ASSERT failed` になりました（実験）。

### 1.5.8 END

`END` から後ろの行は読みません（日本語のメモを書いてもエラーになりません）。`END` は省いてもかまいません。オペランドは 1 つまで書け（2 つ以上は `END requires 0..1 operand(s)`）、実行を始める番地を書きます（`END START`）。`g850asm` がこの番地を使うのは `-f hex --start-record` のときだけで、開始番地のレコードにします（[1.3.2](#132-intel-hex)）。VS Code 拡張とコマンド `g850` は、エミュレータで動かすときにこの番地から始めます。

## 1.6 パスと前方参照

`g850asm` はソースを何回も頭から読み直して（パス）、ラベルの値を決めます。

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  R["全部の行を読む<br>INCLUDE を展開、END まで"] --> D["同じ名前の 2 回目の定義を調べる"]
  D --> P["仮のパス<br>分からない名前は 0、範囲の外も止めない"]
  P --> Q{"アドレスと名前の値が<br>前のパスと同じ？"}
  Q -- "違う（64 回まで）" --> P
  Q -- 同じ --> F["最後のパス<br>範囲、未定義の名前、ASSERT を調べる"]
  F --> O["出力"]
```

- **後ろで定義した名前はどこでも使えます。** `JP NEXT`、`LD B,MSGEND-MSG`、`DS SIZE`、`ORG` の式にも書けます。
- 命令の長さはオペランドの種類（レジスタか、メモリか、値か）だけで決まり、値の大きさでは変わりません。そのため、ふつうのソースは 2〜3 回のパスで決まります。
- 綴りを間違えた名前は最後のパスで `Undefined symbol` になります。
- 64 回くり返しても決まらないとき（`ORG` と名前がお互いを参照し合うなど）は `Assembly layout did not converge (cyclic EQU/ORG)` です。たとえば `ORG B` の後ろに `A: DB 1`、`B EQU A+1` と書くとこうなります（実験）。

## 1.7 文字コード

| ソースの文字コード | 付けるもの |
|---|---|
| UTF-8（BOM はあってもなくてもよい） | なし |
| Shift-JIS | `--encoding shift_jis` |
| そのほか（`euc-jp` など） | `--encoding 名前`（.NET の名前） |

- コメントには日本語を書けます。リストにはそのまま出ます（リストとシンボル表は UTF-8 で書きます）。
- Shift-JIS のファイルを `--encoding` なしで読むと、`error: Unable to translate bytes [83] at index 2 from specified code page to Unicode.` のように止まります（実験）。行番号は出ません。
- 半角カナは Shift-JIS で書いても UTF-8 で書いても、本体の `A1h`〜`DFh` になります（実験）。
- 知らない名前を書くと `error: 'foo' is not a supported encoding name. …` です。

## 1.8 エラーメッセージ

ソースのエラーは次の形で標準エラーに出ます。ファイル名はフルパスです。

```text
...\prog.asm(12): error: Undefined symbol: LOOP2
```

下の表のメッセージはどれも小さなソースを作って実際に出したものです（実験）。`…` の所には、そのとき書いた値や名前が入ります。**警告はありません。** 問題はすべてエラーとして止まります。

### 1.8.1 オプションとファイル

位置（ファイル名と行番号）は付きません。

| メッセージ | 出る例 | 直し方 |
|---|---|---|
| `Specify one input assembly file` | `g850asm a.asm b.asm` | 入力は 1 つ |
| `Unknown option: …` | `-x`、`-O` | 綴り。大文字と小文字も |
| `Missing value for …` | 最後に `-o` だけ | 値を書く |
| `Format must be bin or hex` | `-f ihex` | `bin` か `hex` |
| `--start-record is for -f hex` | `--start-record` だけ | `-f hex` も付ける |
| `--start-record needs END with an address (END START)` | `END` に番地がない | `END START` のように書く |
| `END address: …` | `END nowhere` に `--start-record` | `END` の番地の名前や値を直す |
| `Origin must be 0000h..FFFFh` | `--org 10000` | `--org` は 16 進で 4 桁まで |
| `Invalid address: …` | `--org 12G` | 16 進の数字だけ |
| `Fill must be 0..255` | `--fill 256` | 0〜255 |
| `Duplicate -D symbol: …` | `-D A=1 -D a=2` | 同じ名前は 1 回 |
| `Invalid symbol: …` | `-D 1X=3` | 名前の決まり（[1.4.1](#141-ラベルと名前)） |
| `Unknown symbol: …` | `-D X=FOO`、`--fill FF` | `-D` と `--fill` の値に名前は使えない。16 進は `0xFF` |
| `Output is a folder: …` | `-o .` | ファイルの名前を書く |
| `Output, listing and symbols must have different paths` | `-o x.bin -l x.bin` | 別の名前にする |
| `Output would overwrite the input source` | `-o prog.asm` | ソースを上書きしない |
| `Output would overwrite an included source` | `-o defs.inc` | `INCLUDE` したファイルを上書きしない |
| `error: Could not find file '…'.` | ない入力ファイル | パス。Linux では大文字と小文字も合わせる |
| `error: '…' is not a supported encoding name. …` | `--encoding foo` | `utf-8`、`shift_jis` など |
| `error: Unable to translate bytes […] …` | Shift-JIS のソース | `--encoding shift_jis` |

### 1.8.2 行、名前、数、式

| メッセージ | 出る例 | 直し方 |
|---|---|---|
| `Unknown instruction: …` | `LDX A,1`、`START LD A,1`、`10 ORG 100H` | 綴り。ラベルなら `:` を付ける。行番号は書かない |
| `Duplicate symbol: …` | 同じラベルが 2 つ、`-D` と同じ名前 | 別の名前にする |
| `Undefined symbol: …` | `LD A,FOO` | 綴り。`FFH` は `0FFH` |
| `EQU requires a label` | 行の先頭から `EQU 5` | 名前を書く |
| `Cyclic EQU definition: …` | `P EQU Q` と `Q EQU P` | 参照をたどって輪を切る |
| `Assembly layout did not converge (cyclic EQU/ORG)` | `ORG B`、`B EQU A+1`（`A` は `ORG` の後ろのラベル） | `ORG` の値を、後ろのラベルに頼らずに決める。位置は出ない |
| `Invalid number: …` | `0b102`、`0FFG`、`1010B`、`0x`、20 桁の数 | 基数に合う数字にする |
| `Expression expected` | `DB 1+` | 式を最後まで書く |
| `Unexpected expression text: …` | `LD A,1<2`、`LOW 1` | 比較の演算子はない。関数は括弧で |
| `Unexpected character in expression: …` | `DB 1+@`、`LD A,%101`、`LD A,"A"` | 使えない記号。文字は `'A'` |
| `Missing ')' in expression` | `DB (1 2)` | 演算子が抜けている |
| `Missing ')' after function` | 関数の括弧の中が途中で終わる | 括弧を閉じる |
| `Unknown function: …` | `DB FOO(1)` | 関数は `LOW` と `HIGH` だけ |
| `Expression is nested too deeply` | 括弧を 200 段より深く | 式を分ける |
| `Division by zero` | `DB 1/0`、`%` で 0 | 割る数を見直す |
| `Shift count must be 0..63` | `DB 1<<64` | シフトの数 |
| `The result does not fit in 64 bits` | `4000000000*4000000000` | 計算を見直す |
| `Unterminated string` | `DB "ABC`、`DB 'A''` | `"` や `'` を閉じる |
| `Unterminated string or bracket` | `LD A,(1+2` | `)` を閉じる |
| `Unexpected quote in string` | `DB "A" "B"` | 文字列の間に `,` を入れる |
| `Unbalanced brackets` | `DB 1)`、`DB (1]` | 括弧の組を合わせる |
| `Empty operand` | `DB 1,,2` | 余分な `,` を取る |
| `Quoted string expected` | `INCLUDE defs.inc`、`DB "AB"+1` | ファイル名は `"` で囲む。文字列に演算子は付けられない |
| `Character literal must contain one byte` | `LD A,'AB'`、`DB 'AB'` | 1 文字にする。続けるなら `DB "AB"` |
| `Strings are only valid in DB` | `DW "AB"` | `DB` で書く |
| `Unknown string escape` | `DB "\q"`、`INCLUDE "inc\defs.inc"` | `\n` などだけ。パスの区切りは `/` |
| `\x needs two hex digits` | `DB "\xZ1"` | 16 進 2 桁 |
| `'…' is not a character of the PC-G850 as it is; write its code as a number or \xNN` | `DB "あ"`、`LD A,'ア'`（全角） | 半角カナにするか、文字コードを数か `\xNN` で書く |

### 1.8.3 命令とオペランド

| メッセージ | 出る例 | 直し方 |
|---|---|---|
| `Expected N operand(s)`、`Expected N..M operand(s)` | `LD A`、`NOP 1`、`BIT 1,(IX+2),A` | オペランドの数。`BIT` は写す形がない |
| `Invalid operands for …: …` | `LD (BC),B`、`EX DE,IX`、`PUSH SP`、`ADC IX,BC`、`IN B,(5)`、`JP (IX+1)`、`JP C`（`C` というラベル） | その形は Z80 にない。[Z80 の命令](../analysis/14_Z80_INSTRUCTIONS.md) で形を確かめる。レジスタの名前のラベルは変える |
| `Invalid condition: …` | `JR PO,0`、`JP Q,0` | `JR` の条件は `NZ` `Z` `NC` `C` だけ |
| `Invalid indirect register: …` | `LD A,(A)` | 括弧に入れられるのは `HL` `BC` `DE` `SP` `C` `IX` `IY` と式 |
| `Two memory operands` | `LD (HL),(IX+1)` | レジスタを通す |
| `IXH/IXL/IYH/IYL cannot be used with (HL), (IX+d) or (IY+d)` | `LD IXH,(HL)` | 別の命令に分ける |
| `Cannot mix halves of IX and IY` | `LD IXH,IYL` | 別の命令に分ける |
| `Cannot mix H/L with halves of IX or IY` | `LD IXH,H` | 別の命令に分ける |
| `Value … outside -128..255` | `LD A,256`、`DB 300` | 値か命令の幅を見直す。`LOW()` で切る |
| `Value … outside -32768..65535` | `LD BC,65536`、`DW 70000` | 同上 |
| `Value … outside 0..65535` | `ORG 10000H`、`ORG -1` | `ORG` は 16 ビット |
| `Value … outside 0..65536`、`Value … outside 1..65536` | `DS 70000`、`DS -1`、`ALIGN 0` | 個数、境界 |
| `Value … outside 0..…` | `INCBIN "a.bin",100`（短いファイル） | 位置と長さ |
| `Index displacement … outside -128..127` | `LD A,(IX+200)` | IX を動かしてから使う |
| `Relative jump out of range (…)` | 200 バイト先への `JR`、`DJNZ $+200` | `JP` にする。`DJNZ` は `DEC B` と `JP NZ` にする |
| `Jump target … outside 0..65535` | `JR -5` | `JR` と `DJNZ` には変位ではなく行き先のアドレスを書く（`JR $-3`） |
| `Bit number … outside 0..7` | `BIT 8,A` | 0〜7 |
| `Interrupt mode … outside 0..2` | `IM 3` | 0、1、2 |
| `RST address must be 00h, 08h .. 38h: …` | `RST 9`、`RST 7` | `RST 38H` のようにアドレスで書く |
| `OUT (C) takes a register or 0` | `OUT (C),1` | レジスタか 0 |

### 1.8.4 配置とファイル

| メッセージ | 出る例 | 直し方 |
|---|---|---|
| `Overlapping output at …h` | 同じアドレスに 2 回置く `ORG` | `ORG` と `DS` を見直す |
| `Output exceeds the 16-bit address space (FFFFh)` | `ORG 0FFFEH` の後ろに 3 バイト | `ORG` を下げる |
| `File not found: …` | ない `INCLUDE`、`INCBIN` | 場所と `-I`。Linux では大文字と小文字も |
| `Recursive INCLUDE: …` | 自分を `INCLUDE` する | 読み込みの輪を切る |
| `INCLUDE cannot have a label` | `X: INCLUDE "a.inc"` | ラベルを前の行に |
| `INCBIN file is larger than 64 KiB: …` | 70000 バイトのファイル | 位置と長さで切るのではなく、ファイルを分ける |
| `ASSERT failed` | `ASSERT 0` | 条件を見直す。プログラムを小さくするか範囲を広げる |
| `… requires N operand(s)` | `END 1,2`、`ORG` だけ | 疑似命令のオペランドの数 |
| `… requires data` | `DB` だけ | 値を書く |

ほかに、ソースからはふつう出ないメッセージとして `Assembly layout changed during final pass`、`Incomplete escape`、`Invalid operator` があります（`g850asm` のプログラム（`Assembler/src/`）の中にある念のための検査です。出し方は見つけられませんでした）。

## 1.9 内蔵アセンブラとの違い

本体の内蔵アセンブラ（TEXT モードで書いて `ASMBL` でアセンブルするもの）とは、同じ Z80 でも書き方がかなり違います。全部の違いの表は [内蔵アセンブラ](../manual/10_ASSEMBLER.md) §10.9 にあります。要点だけを挙げます。

| 項目 | 内蔵アセンブラ | `g850asm` |
|---|---|---|
| 行番号 | 要る | 書かない |
| `ORG` がないとき | `0100h` から | `0000h` から |
| 計算の順序 | 左から順（`2+3*4` = 20） | ふつうの優先順位（14） |
| 文字列 | `'ABC'` | `"ABC"`。`'A'` は 1 文字 |
| 範囲を超える値 | 黙って下位を取る | エラー |
| ラベル | 6 文字まで | 長さの制限なし。`.` も使える |
| 2 進 | `1010B` | `0b1010` |
| 隠し命令、`INCLUDE` など | ない | ある |

両方で通るソースを書く決まりも同じ節（§10.9.2）にあります。

## 1.10 困ったとき

| 起きたこと | 原因 | 直し方 |
|---|---|---|
| 本体で動かすと暴走する。`origin=0000h` と出ていた | `ORG` を書いていない | 先頭に `ORG 0100H` |
| `Unknown instruction` が行の先頭の名前で出る | ラベルの `:` を忘れた | `START:` と書く |
| `Undefined symbol: FFH` | 英字で始まる 16 進 | `0FFH` |
| `Invalid operands for JP: C` | `C`、`M`、`P` などをラベルにした | 名前を変える |
| BIN の大きさが思ったより大きい | `ORG` が飛んでいて、間を埋めている | `-f hex` にするか、`ORG` を近づける |
| HEX で入れたら、空けたはずの所に前のゴミが残る | HEX は `ORG` の間を出さない | `DS` で場所を取る（`DS` は出力に入る） |
| `INCLUDE` のファイルが見つからない | `-I` はコマンドを打った場所からの相対パス | 絶対パスにするか、打つ場所を合わせる |
| `INCLUDE` の後ろが全部なくなった | 読み込んだファイルに `END` がある | 読み込まれるファイルから `END` を消す |
| 日本語の文字列が `is not a character of the PC-G850` | 全角の文字 | 半角カナにするか、数で書く |
| PowerShell で `--fill $FF` が通らない | `$FF` が変数として消える | `0xFF` と書く |
| 前の `.bin` が変わらない | エラーで止まった（エラーのときは書かない） | 画面の最後のメッセージを見る |

アセンブルできたものが思ったとおりに動かないときは、[g850dasm](02_DISASSEMBLER.md) で戻して確かめるか、[作って動かす流れ](03_WORKFLOW.md) の「直す」を見てください。

## まとめ

| 覚えること | 内容 |
|---|---|
| 基本のコマンド | `g850asm prog.asm -l prog.lst`（BIN とリスト） |
| HEX | `-f hex`。`ORG` の間の空きは出さない |
| 最初の行 | `ORG 0100H`（`g850asm` の既定は `0000h`） |
| ラベル | `名前:`。ローカルラベルはない |
| 16 進 | `0FFH`、`$FF`、`0xFF`。`--org` はいつも 16 進 |
| 文字列 | `DB "ABC"`。半角カナは `A1h`〜`DFh`、全角はエラー |
| 式 | ふつうの優先順位。比較はない。`$` はその行のアドレス |
| 範囲 | 合わない値はエラー（黙って切らない） |
| エラー | 最初の 1 つで止まる。出力は変えない。警告はない |

## 根拠の印

| 印 | 意味 |
|---|---|
| （実験） | `g850asm` 0.1.0 を Windows で動かして確かめた。ソース（`Assembler/src/`）も読んで合わせた |
| （ユーザーガイド p.N） | PC-G850V(S) Users Guide 第 3.0 版の印刷のページ（この章では内蔵アセンブラとの比較だけ） |

Linux では、配布物の x64 の版を WSL の Ubuntu で展開し、`--version` と `sum.asm` のアセンブルが Windows と同じに動くことを確かめました（実験、2026-12-05）。ほかの Linux と macOS での動きは、ソースを読んで書きました。macOS では動かしていません。

## 次に読むもの

- [g850dasm と G850Disassembler の使い方](02_DISASSEMBLER.md): 機械語を ASM に戻す
- [作って動かす流れ](03_WORKFLOW.md): 書いてからエミュレータと実機で動かすまで
- [Z80 の命令](../analysis/14_Z80_INSTRUCTIONS.md)、[オペコード表](../analysis/15_Z80_OPCODES.md): 命令の意味と機械語
- [ROM のエントリ](../analysis/09_ROM_ENTRIES.md): `EQU` で書く ROM のルーチンの番地
- [内蔵アセンブラ](../manual/10_ASSEMBLER.md): 本体だけで作るとき
