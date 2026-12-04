# 2. g850dasm と G850Disassembler の使い方

この章は Z80 の機械語を、人が読めて `g850asm` でアセンブルし直せる ASM に戻すツールの使い方です。コマンドで使う `g850dasm` と、画面で使う `G850Disassembler`（Windows だけ）があります。ソースをなくした自分のプログラムを取り戻す、雑誌などの機械語のリストを読む、ROM の中の処理を調べる、といった場面で使います。

[目次へ戻る](README.md)

## この章で分かること

- 読める入力（BIN、Intel HEX、PC-G850 の ROM）と、形式の決まり方
- すべてのオプションと、出力のファイル名の決まり方、上書きの保護（`--force`）
- 出力の読み方（`ORG`、ラベル、コメントの番地と機械語、注記）
- `DB` になるもの（別の符号、効かないプレフィックス、決まっていない `ED`、末尾で切れた命令）
- アセンブルし直して、元と 1 バイトも違わないことを確かめる手順
- コードとデータを分けないことと、データの所を `DB` に直して読む方法
- ROM を逆アセンブルするときの手順と注意
- 画面版の操作、エラーメッセージ、できないこと

## 2.0 はじめに

機械語にはラベルの名前もコメントも残っていません。逆アセンブラはバイトの並びを先頭から順に Z80 の命令として読み、`LD A,$05` のような行に戻します。

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart LR
  B["prog.bin<br>prog.ihx<br>PC-G850.ROM"] --> D["g850dasm<br>G850Disassembler"]
  D --> A["prog_dis.asm"]
  A --> E["名前を付ける<br>データを DB に直す"]
  E --> G["g850asm"]
  G --> C{"元と同じ？<br>fc /b、cmp"}
  C -- 同じ --> E
```

| | `g850dasm` | `G850Disassembler` |
|---|---|---|
| 使い方 | コマンドライン | 画面 |
| OS | Windows、Linux、macOS | Windows |
| 向いている場面 | 続けて何本も、自動化 | 1 本ずつ、結果を見ながら |
| 中身 | 同じ（`G850Disassembler.Core`） | 同じ |

いちばん大事な性質は**出力をアセンブルし直すと、必ず元と同じバイト列に戻る**ことです。逆アセンブラは命令に戻した 1 行ごとに、その行を `g850asm` の中身で機械語にし直して比べ、同じにならない行は `DB` にします。そのため、読みやすく直していく途中でも、いつでも元と同じかを確かめられます。

この章の出力の例は `g850dasm` 0.1.0 を実際に動かして写したものです（実験）。入力はこの章のために自分で作った小さな BIN です。ROM を逆アセンブルした結果は載せていません。短い要約は [DisAssembler/README.md](../../DisAssembler/README.md) にあります。

## 2.1 準備

`g850dasm` と `G850Disassembler` は、`g850asm` と同じ配布物に入っています。手順は [インストール（Windows）](05_INSTALL_WINDOWS.md)、[インストール（Linux）](06_INSTALL_LINUX.md)、[インストール（macOS）](07_INSTALL_MACOS.md) にあります。この章の例は、その手順どおりに入れて、どのフォルダからでも `g850dasm` と打てる前提で書いています。

| もの | 使える OS |
|---|---|
| `g850dasm`（コマンド） | Windows、Linux、macOS |
| `G850Disassembler`（画面版） | Windows だけ。配布物の `G850Disassembler.exe`（[2.9](#29-画面版-g850disassembler)） |

ツールのソースを直す人がソースから作る手順は、[設計 5 章](../design/05_BUILD_TEST_RELEASE.md) にあります。

## 2.2 入力

| 入力 | `--format` | アドレス | 大きさの上限 |
|---|---|---|---|
| Z80 の機械語（BIN） | `raw`（`bin` も同じ） | `--org` で教える（必ず要る） | 64 KB。`--org` + 長さが `10000h` を超えないこと |
| Intel HEX | `hex`（`ihex` も同じ） | ファイルの中にある | アドレスが `FFFFh` まで |
| PC-G850 の ROM | `rom` | 頁 0 は `8000h`、ほかの頁は `C000h` | 64 頁 |

### 2.2.1 形式の決まり方

`--format` を省くと、次の順で決めます。

| 条件 | 形式 |
|---|---|
| `--page` を書いた | ROM |
| 名前が `.ihx` か `.hex` で終わる | Intel HEX |
| 名前が `.rom` で終わる | ROM |
| それ以外で、`--org` がなく、64 KB より大きく、16 KB の倍数（または 16 KB の倍数 + 64 バイト）の大きさ | ROM |
| それ以外 | BIN |

`.bin` の名前で保存した ROM も、大きさで ROM と分かります（実験。80 KB の 0 だけのファイルが 5 頁の ROM として読まれた）。

### 2.2.2 BIN

アドレスの情報がないので、`--org` で「このファイルの先頭のバイトは何番地に置かれていたか」を教えます。値は `g850asm` の `--org` と同じく**いつも 16 進**です（`100`、`0x100`、`100h`、`$100`、`&H100`）。間違ったアドレスを教えると、`JP` や `CALL` の行き先がずれて、ラベルが付かなくなります。

### 2.2.3 Intel HEX

アドレスはファイルの中から読みます。データが飛び飛びのときは、続いている所ごとに 1 つのブロックにして、ブロックごとに `ORG` を出します。

| 種類 | 扱い |
|---|---|
| 00（データ） | 読む。同じアドレスが 2 回あるとエラー |
| 01（終わり） | ここで終わり。後ろにデータの行があるとエラー |
| 02、04（上位のアドレス） | 足して使う。結果が `FFFFh` を超えるとエラー |
| 03、05（開始アドレス） | 読み飛ばす |
| そのほか | エラー |

空の行は読み飛ばします。行ごとに長さとチェックサムを調べます。`--org` は使えません（書くとエラー）。

### 2.2.4 ROM

ROM のファイルは 16 KB の頁を頁 0 から順に並べたものです。先頭に g800 の 64 バイトの RAM の初期値が付いていてもかまいません（大きさを 16 KB で割った余りが 64 なら、読み飛ばします）。エミュレータの `rom` のフォルダに置く ROM と同じ形です。

| 頁 | 置くアドレス | 理由 |
|---|---|---|
| 0 | `8000h`〜`BFFFh` | Z80 からいつも見えている場所 |
| 1 から後ろ | `C000h`〜`FFFFh` | ポート `69h` で選んだ頁が見える場所 |

頁と番地の関係は [メモリと ROM の頁の切り替え](../analysis/03_MEMORY.md) にあります。PC-G850 の ROM は 18 頁、PC-G850S は 19 頁、PC-G850V・G850VS は 22 頁です（[DisAssembler/README.md](../../DisAssembler/README.md)。手元の PC-G850V の ROM は 22 頁、PC-G850S の ROM は 19 頁）。

## 2.3 コマンドとオプション

```text
g850dasm 入力 [オプション]
```

`prog.bin` のあるフォルダで打つときの例です。Windows の PowerShell でも、Linux と macOS の端末でも同じに打ちます。

```sh
g850dasm prog.bin --org 100 -o prog_dis.asm
g850dasm prog.ihx -o prog_dis.asm
```

| 行 | 何をするか |
|---|---|
| 1 | 機械語だけのファイルを、`0100h` から置いたものとして ASM に戻す |
| 2 | Intel HEX を ASM に戻す。アドレスはファイルの中から読む |

うまくいくと、大きさ、先頭のアドレス、命令の数、`DB` にしたバイト数、出力先の 1 行が出ます（実験）。

```text
OK: 34 bytes, origin=0100h, 12 instructions, 12 DB bytes -> ...\odd_dis.asm
```

| オプション | 値 | 既定 | 内容 |
|---|---|---|---|
| `-f`、`--format` | `raw`（`bin`）/ `hex`（`ihex`）/ `rom` | 名前と大きさで決める（[2.2.1](#221-形式の決まり方)） | 入力の形式 |
| `--org` | アドレス（16 進） | なし | BIN の先頭のアドレス（BIN では必ず要る）。ROM の 1 頁のときは `8000h` / `C000h` の代わりに使う。HEX では使えない |
| `--page` | 頁の番号 / `all` | `all` | ROM の頁。`all` は全部の頁を頁ごとのファイルにする |
| `-o`、`--output` | パス | [2.3.1](#231-出力のファイル名) | 出力先。ROM の全頁のときは名前の元 |
| `--force` | − | − | 既定の名前の出力先に、逆アセンブラが作ったのではないファイルがあっても置き換える |
| `--no-labels` | − | − | 分岐先をラベルにせず、アドレスの数のままにする |
| `--no-addresses` | − | − | コメントの番地を出さない |
| `--no-bytes` | − | − | コメントの機械語を出さない |
| `-h`、`--help` | − | − | 使い方を出す |
| `--version` | − | − | `g850dasm 0.1.0 (Z80)` と出す |

- 入力は 1 つです。オプションは入力の前後どちらに書いてもかまいません。
- オプションの名前は大文字と小文字を区別しません（`g850asm` とは違います）。
- 何も付けずに打つと使い方を出します。終了コードは、成功が 0、エラーが 1 です。
- エラーのときは出力を変えません。出力は一時ファイルに書いてから入れ替えます。出力先のフォルダがなければ作ります。

### 2.3.1 出力のファイル名

| 入力と指定 | 出力 |
|---|---|
| BIN、HEX で `-o` なし | 入力の拡張子を `.asm` にしたもの（`prog.bin` → `prog.asm`） |
| BIN、HEX で `-o 名前` | その名前 |
| ROM の全頁で `-o` なし | 入力の隣に `入力の名前_p00.asm`、`_p01.asm` … |
| ROM の全頁で `-o out/g850.asm` | `out/g850_p00.asm`、`out/g850_p01.asm` …（`-o` の拡張子を取った名前の後ろに `_pNN.asm`） |
| ROM の 1 頁（`--page 3`）で `-o 名前` | その名前 |
| ROM の 1 頁で `-o` なし | `入力の名前_p03.asm`（画面版と同じ） |

ROM の 1 頁で `-o` を省くと、`PC-G850_p03.asm` のように、入力の名前に頁の番号を付けた名前になります。

### 2.3.2 上書きの保護と --force

`g850asm` の出力 `prog.bin` を逆アセンブルすると、既定の出力先は `prog.asm`、つまり**元のソースと同じ名前**になります。ソースを消してしまわないように、次の決まりがあります。

| 場合 | 既にあるファイル | 動き |
|---|---|---|
| 入力と同じパス | − | いつもエラー（`Output would overwrite the input file`） |
| 既定の名前（`-o` なし）、ROM の全頁 | 逆アセンブラが作ったもの | 置き換える |
| 既定の名前（`-o` なし）、ROM の全頁 | それ以外 | 止まる。`--force` を付けると置き換える |
| `-o` で名前を付けた（全頁でないとき） | なんでも | 確かめずに置き換える |

「逆アセンブラが作ったもの」かどうかは、ファイルの先頭が `; Generated by g850dasm` で始まるかで見分けます。

```text
> g850dasm odd.bin --org 100
...\odd.asm exists and was not written by g850dasm. Name the output with -o, or replace it with --force
```

> [!WARNING]
> 逆アセンブルした ASM を直して使うときは、名前を変えるか、1 行目の `; Generated by g850dasm …` を消してください。1 行目が残っていると、次に同じ入力を既定の名前で逆アセンブルしたとき、直した内容が知らないうちに置き換わります。また、`-o` で名前を付けたときは確かめずに置き換えるので、`_dis` を付けるなど、自分のソースと重ならない名前にします。

## 2.4 出力の読み方

わざと変なバイトを入れて作った 34 バイトの BIN（`odd.bin`）を逆アセンブルした結果です（実験）。

```asm
; Generated by g850dasm for SHARP PC-G850 series / Z80
; Input: RAW, 34 bytes

        ORG $0100

        LD     B,$03                    ; 0100 | 06 03
L0102:
        CALL   L0109                    ; 0102 | CD 09 01
        DJNZ   L0102                    ; 0105 | 10 FB
        JR     L010D                    ; 0107 | 18 04
L0109:
        LD     A,(IX+$05)               ; 0109 | DD 7E 05
        RET                             ; 010C | C9
L010D:
        RET                             ; 010D | C9
        LD     C,A                      ; 010E | 4F
        LD     C,E                      ; 010F | 4B
        NOP                             ; 0110 | 00
        DB     $ED,$4C                  ; 0111 | ED 4C | byte-preserving fallback; decoded: NEG
        DB     $ED,$63,$34,$12          ; 0113 | ED 63 34 12 | byte-preserving fallback; decoded: LD ($1234),HL
        DB     $ED,$00                  ; 0117 | ED 00 | undefined ED opcode
        DB     $DD                      ; 0119 | DD | index prefix without effect on the next instruction
        NOP                             ; 011A | 00
        DB     $DD                      ; 011B | DD | index prefix without effect
        LD     IX,$0000                 ; 011C | DD 21 00 00
        DB     $CD,$00                  ; 0120 | CD 00 | truncated instruction at end of input

        END
```

元のソースは次のとおりです。`010Eh` からの 3 バイトは文字列 `"OK",0` で、その後ろの `0111h` からは `DB` で並べたバイトです。

```asm
        ORG     0100H
START:  LD      B,3
LOOP:   CALL    SUB1
        DJNZ    LOOP
        JR      DONE
SUB1:   LD      A,(IX+5)
        RET
DONE:   RET
MSG:    DB      "OK",0
        DB      0EDH,4CH                ; NEG の別の符号
        DB      0EDH,63H,34H,12H        ; LD (1234H),HL の長い形
        DB      0EDH,00H                ; 決まっていない ED
        DB      0DDH,00H                ; 効かないプレフィックス
        DB      0DDH,0DDH,21H,00H,00H
        DB      0CDH,00H                ; 末尾で切れた CALL
```

### 2.4.1 全体の形

| 部分 | 内容 |
|---|---|
| 1 行目 | `; Generated by g850dasm for SHARP PC-G850 series / Z80`（上書きの保護の目印） |
| 2 行目 | `; Input:` と入力の説明。`RAW, 34 bytes`、`Intel HEX, 6 bytes in 2 blocks`、`ROM page 3 of 22 (file offset 0C040h, after the 64-byte RAM header), 16384 bytes` など |
| `ORG $xxxx` | ブロックの先頭のアドレス。HEX の飛び飛びのブロックでは、ブロックごとに出る |
| 命令の行 | 8 文字字下げした命令。命令の名前は 7 文字の幅にそろえる |
| 最後 | `END` |

### 2.4.2 数の書き方

| もの | 形 | 例 |
|---|---|---|
| 8 ビットの値、ポート | `$` + 16 進 2 桁 | `LD B,$03`、`OUT ($40),A` |
| 16 ビットの値、アドレス | `$` + 16 進 4 桁 | `LD HL,$010C`、`CALL $BE62` |
| `(IX+d)` | 符号 + `$` + 16 進 2 桁 | `(IX+$05)`、`(IY-$02)` |
| `RST` | `$` + 16 進 2 桁 | `RST $38` |
| ビット番号、`IM` | 10 進 | `BIT 7,A`、`IM 1` |

`$1234` の形は `g850asm` でそのまま読めます。

### 2.4.3 ラベル

| 決まり | 内容 |
|---|---|
| 付ける所 | `JP`、`JR`、`DJNZ`、`CALL`（条件付きも）の行き先 |
| 条件 | 行き先が、その入力の中の**命令の先頭**であること（HEX の別のブロックでもよい） |
| 名前 | `L` + アドレス 4 桁（`L0102`） |
| 付けないもの | 入力の外（`CALL $BE62` など ROM のルーチン）、データや命令の途中に当たる行き先、`RST`、`JP (HL)`、`LD HL,nn` などの値 |

`--no-labels` を付けると、ラベルを作らずに `CALL $0109` のように数のまま出します。

### 2.4.4 コメントの番地と機械語

右のコメントは `; 番地 | 機械語 | 注記` です。注記は `DB` にした行だけに付きます。コメントは 40 桁目からそろえます。

| オプション | コメント |
|---|---|
| なし | `; 0111 \| ED 4C \| byte-preserving fallback; decoded: NEG` |
| `--no-bytes` | `; 0111 \| byte-preserving fallback; decoded: NEG` |
| `--no-addresses --no-bytes` | `; byte-preserving fallback; decoded: NEG`（注記だけ。注記のない行はコメントなし） |

コメントの番地と機械語は、本体のモニタの `D` の表示や、`g850asm` のリスト（`-l`）と見比べるときに使います。

## 2.5 DB になるもの

1 行ごとに `g850asm` で機械語にし直し、同じバイト列にならないものは `DB` にします。デコードできた命令は注記の `decoded:` の後ろに残します。どれも実際に作ったバイトで確かめました（実験）。

![逆アセンブラが 1 命令ずつアセンブラで照合し、合わないものを DB にする流れ](../images/disassembler-verify.svg)

| バイトの例 | 出力 | 注記 | 理由 |
|---|---|---|---|
| `ED 4C`、`ED 54` | `DB $ED,$4C` | `byte-preserving fallback; decoded: NEG` | `NEG` の別の符号。`g850asm` は `ED 44` を作る |
| `ED 55` | `DB $ED,$55` | `… decoded: RETN` | `RETN` の別の符号 |
| `ED 4E` | `DB $ED,$4E` | `… decoded: IM 0` | `IM` の別の符号 |
| `ED 63 34 12` | `DB $ED,$63,$34,$12` | `… decoded: LD ($1234),HL` | 長い形。`g850asm` は短い `22 34 12` を作る |
| `ED 6B 34 12` | `DB …` | `… decoded: LD HL,($1234)` | 同上（`2A 34 12`） |
| `DD CB 01 40` | `DB $DD,$CB,$01,$40` | `… decoded: BIT 0,(IX+$01)` | `BIT n,(IX+d)` の別の符号。`g850asm` は `… 46` を作る |
| `ED 00`、`ED 77` | `DB $ED,$00` | `undefined ED opcode` | 決まっていない `ED` の命令。2 バイトを `DB` にする |
| `DD 00` | `DB $DD` の後ろに `NOP` | `index prefix without effect on the next instruction` | 後ろの命令が IX を使わない。`DD` だけを `DB` にして、後ろは命令として読み直す |
| `DD DD 21 …`、`FD ED A0` | `DB $DD` の後ろに `LD IX,…` | `index prefix without effect` | プレフィックスの後ろにまたプレフィックス。1 つ目だけを `DB` にする |
| 最後の `CD 00` | `DB $CD,$00` | `truncated instruction at end of input` | 命令の途中で入力が終わった。残りを全部 `DB` にする |

- `DD CB d op` の 4 バイトは 1 つのまとまりなので、照合が合わないときも 4 バイト全部を `DB` にします。
- 隠し命令のうち `g850asm` が書けるもの（`IXH` `IXL` `IYH` `IYL`、`SLL`、`IN F,(C)`、`OUT (C),0`、`DD CB` の結果を写す形）は、命令のまま出します（`INC IXL` = `DD 2C`、`RES 0,(IX+$01),A` = `DD CB 01 87`。実験）。
- `DB` になった所がプログラムの中にあるときは、データであることが多いです。本当に命令として実行される所に別の符号があることもまれにあります。どちらでも、アセンブルし直せば元と同じバイトになります。

## 2.6 アセンブルし直して確かめる

逆アセンブルした ASM をもう一度アセンブルし、元と 1 バイトも違わないかを比べます。同じなら、名前を付けたり、データを書き直したりしても、プログラムを変えていないことが確かめられます。直すたびに比べると、どこで間違えたかがすぐ分かります。

**Windows（PowerShell）**

```powershell
g850dasm prog.bin --org 100 -o prog_dis.asm
g850asm prog_dis.asm -o rebuilt.bin
fc.exe /b prog.bin rebuilt.bin
```

**Linux、macOS**

```sh
g850dasm prog.bin --org 100 -o prog_dis.asm
g850asm prog_dis.asm -o rebuilt.bin
cmp prog.bin rebuilt.bin
```

| 行 | 何をするか |
|---|---|
| 1 | `prog.bin` を ASM に戻す |
| 2 | その ASM を、別の名前の BIN にアセンブルする |
| 3 | 2 つを 1 バイトずつ比べる |

| 道具 | 同じとき | 違うとき |
|---|---|---|
| `fc.exe /b` | `FC: no differences encountered`（日本語の Windows では「相違点は検出されませんでした」）。終了コード 0 | `00000001: 03 04` のように、ファイルの中の位置（16 進）と 2 つの値を並べる。終了コード 1 |
| `cmp` | 何も出ない。終了コード 0 | 最初に違う位置を出す。終了コード 1 |

PowerShell の `fc` は別のコマンド（`Format-Custom`）の短い名前なので、`fc.exe` まで書きます。`fc.exe` の位置はファイルの先頭からの数なので、番地にするには `--org` の値を足します。上の `odd.bin` では、`fc.exe` も `cmp` も同じと答えました（実験）。

**Intel HEX のとき**: 逆アセンブルした ASM を `g850asm -f hex` でアセンブルすると、`g850asm` が作った HEX なら文字まで同じになります（実験）。ほかのツールが作った HEX は 1 行の長さなどが違うことがあるので、両方の HEX を `g850dasm` で ASM にして、その 2 つを `fc.exe`（`/b` なし）や `diff` で比べます。中身が同じなら、ASM は同じになります。

## 2.7 コードとデータ

### 2.7.1 分けない

CPU は命令とデータを区別しません。PC（次に実行する番地）が指しているバイトを命令として読むだけです。逆アセンブラも先頭から順に命令として読むので、**文字列や表の所でも、意味のない命令が並びます。** どこがデータかを自動で見分けることはしません。

次の 20 バイトのプログラム（`HI.BIN`）で見てみます。`PRINT`（`BFF1h`）で 3 行目に `HI, G850` と出して戻るものです。

```asm
        ; HI.BIN を逆アセンブルした結果（実験）
        LD     HL,$010C                 ; 0100 | 21 0C 01
        LD     B,$08                    ; 0103 | 06 08
        LD     DE,$0300                 ; 0105 | 11 00 03
        CALL   $BFF1                    ; 0108 | CD F1 BF
        RET                             ; 010B | C9
        LD     C,B                      ; 010C | 48
        LD     C,C                      ; 010D | 49
        INC    L                        ; 010E | 2C
        JR     NZ,$0158                 ; 010F | 20 47
        JR     C,$0148                  ; 0111 | 38 35
        DB     $30                      ; 0113 | 30 | truncated instruction at end of input
```

`010Ch` から後ろは文字列 `HI, G850`（`48 49 2C 20 47 38 35 30`）ですが、命令として読まれています。行き先がデータの途中なので、`JR` にはラベルも付きません。

### 2.7.2 データを見つけるこつ

| 手がかり | 例 |
|---|---|
| `RET`、`JP`、`JR` の後ろで、どこからも飛んでこない所 | `010Bh` の `RET` の後ろ |
| `LD HL,nn`、`LD DE,nn`、`LD IX,nn` の値が、入力の中を指している | `LD HL,$010C` は `010Ch` を指す |
| 文字数らしい値と一緒に使われている | `LD B,$08` と `CALL $BFF1`（`PRINT` は HL から B 文字を出す） |
| 機械語が `20h`〜`7Eh`（英数字と記号）ばかり | `48 49 2C 20 47 38 35 30` |
| ラベルの付かない、行き先の変な `JR` や `DJNZ` | `JR NZ,$0158` |
| `DB` の行や `truncated instruction` が続く | − |
| `RST $38`（`FFh`）や `NOP`（`00h`）が続く | 埋めた所や表 |

ROM のルーチンの番地（`BFF1h` など）は [ROM のエントリ](../analysis/09_ROM_ENTRIES.md) で引けます。

### 2.7.3 データの所を DB に直して読む

1. 逆アセンブルする（`-o` で `_dis` の付いた名前にする）。
2. 1 行目の `; Generated by g850dasm …` を消す（[2.3.2](#232-上書きの保護と---force) の注意）。
3. データだと分かった範囲を、コメントの機械語を見ながら `DB` や `DB "…"` に書き直す。
4. その範囲を指している値（`$010C`）をラベル（`MSG`）に、長さ（`$08`）を式（`MSGEND-MSG`）に直す。
5. ROM のルーチンの番地を `EQU` の名前に直す。
6. アセンブルして、元と比べる（[2.6](#26-アセンブルし直して確かめる)）。

`HI.BIN` を直したものです。コメントに逆アセンブルの結果の番地と機械語を残しておくと、元と見比べやすくなります。

```asm
; HI.BIN を読みやすく直したもの
PRINT   EQU     0BFF1H          ; HL からの B 文字を D 行 E 桁から出す

        ORG     0100H

START:  LD      HL,MSG          ; 0100 | 21 0C 01
        LD      B,MSGEND-MSG    ; 0103 | 06 08
        LD      DE,0300H        ; 0105 | 11 00 03
        CALL    PRINT           ; 0108 | CD F1 BF
        RET                     ; 010B | C9
MSG:    DB      "HI, G850"      ; 010C | 48 49 2C 20 47 38 35 30
MSGEND:
        END
```

これを `g850asm` で `REBUILT.BIN` にして `HI.BIN` と比べると、同じでした（実験）。ラベルを使ったので、この後で文字列を長くしても、`LD HL` と `LD B` の値は自動で合います。

データが長いとき（表、フォント、画面の絵）は、`DB` に写す代わりに、元の BIN からその範囲を切り出したファイルを作り、`INCBIN "data.bin"` で入れることもできます（[g850asm](01_ASSEMBLER.md) §1.5.6）。

## 2.8 ROM を逆アセンブルする

自分の機械から吸い出した ROM を逆アセンブルして、中の処理を調べられます。

**Windows（PowerShell）**

```powershell
g850dasm PC-G850.ROM -o C:\work\rom\g850.asm
g850dasm PC-G850.ROM --page 3 -o C:\work\rom\page3.asm
g850dasm PC-G850.ROM --page 3 --org 4000 -o C:\work\rom\page3_4000.asm
```

**Linux、macOS**

```sh
g850dasm PC-G850.ROM -o ~/work/rom/g850.asm
g850dasm PC-G850.ROM --page 3 -o ~/work/rom/page3.asm
```

| 行 | 何をするか |
|---|---|
| 1 | 全部の頁を、頁ごとのファイル（`g850_p00.asm` 〜 `g850_p21.asm`）にする。22 頁の ROM で 22 個できた（実験） |
| 2 | 頁 3 だけを、`ORG $C000` で 1 つのファイルにする |
| 3 | 頁 3 を、`C000h` ではなく `4000h` に置いたものとして読む |

- 全頁を一度に出しても、数秒で終わりました（実験）。
- 頁ごとのファイルはアセンブルし直すとその頁の 16 KB と同じになります。手元の ROM の頁 0 と頁 3 で確かめました（実験）。比べる相手の 1 頁分は次のように切り出せます。

```powershell
$rom = [IO.File]::ReadAllBytes((Resolve-Path PC-G850.ROM))
$page = 3; $head = $rom.Length % 16384; $off = $head + $page * 16384
[IO.File]::WriteAllBytes("$PWD\p03.bin", $rom[$off..($off + 16383)])
```

```sh
page=3; head=$(( $(wc -c < PC-G850.ROM) % 16384 ))
tail -c +$(( head + page * 16384 + 1 )) PC-G850.ROM | head -c 16384 > p03.bin
```

`$head` は先頭の 64 バイトの RAM の初期値の分です（ないときは 0）。

> [!IMPORTANT]
> - **出力はリポジトリの中に置かないでください。** `-o` を省くと、ROM と同じフォルダ（エミュレータの `rom` のフォルダなど）に出ます。リポジトリの外の作業用のフォルダを `-o` で指定します。
> - ROM と、その逆アセンブルの結果は、配ったり公開したりしないでください。調べたことを書くときは、番地、名前、働き、引数と戻り値を自分の言葉で書きます。

### 2.8.1 ROM を読むこつ

| こつ | 内容 |
|---|---|
| 入口から読む | `BC00h`〜`BFFFh` の呼び出し口の飛び先から読み始める（[ROM のエントリ](../analysis/09_ROM_ENTRIES.md)） |
| 頁の地図 | どの頁に何があるかは [ROM の頁ごとの中身](../analysis/08_ROM_MAP.md) |
| 頁をまたぐ呼び出し | `C000h`〜`FFFFh` への `CALL` は、そのとき選ばれている頁に行く。逆アセンブラは頁を区別しないので、ラベルは同じファイルの中だけに付く。頁 1〜21 のファイルから頁 0（`8000h`〜`BFFFh`）への `CALL` は、`$8xxx` の数のまま出る |
| ワークエリア | `LD A,($79xx)` などの番地は [ワークエリア](../analysis/10_WORK_AREA.md) で引く |
| 名前を付ける | 読み解いた番地は `EQU` にまとめ、逆アセンブルの結果ではなく自分のメモに残す |

## 2.9 画面版 G850Disassembler

Windows だけで使えます。エクスプローラーで `C:\PockeCom\pc-g850-tools\G850Disassembler.exe` をダブルクリックするか、PowerShell で次を打ちます（PATH に足してあるとき。[5.3](05_INSTALL_WINDOWS.md#53-どこからでも打てるようにする)）。ウィンドウ（題は「PC-G850 逆アセンブラ」）を開くだけのコマンドです。

```powershell
G850Disassembler
```

| 項目 | 働き |
|---|---|
| 入力ファイル | 「参照...」で選ぶか、ウィンドウにファイルをドロップする |
| 入力形式 | 「Z80 の機械語（BIN、RAW）」「Intel HEX」「PC-G850 の ROM」。入力を選ぶと、名前と大きさで自動で選ばれる（[2.2.1](#221-形式の決まり方) と同じ） |
| 開始アドレス | BIN のときだけ。16 進（既定 `0100`）。`--org` と同じ書き方が使える |
| ROM の頁 | ROM のときだけ。「すべての頁（頁ごとに 1 ファイル）」か「頁 N（8000h / C000h）」 |
| 出力ASM | 入力を選ぶと、入力の隣の `.asm`（1 頁なら `_pNN.asm`）が入る。「参照...」で変えられる |
| 分岐先ラベルを生成 | 外すと `--no-labels` と同じ |
| アドレスをコメント表示 | 外すと `--no-addresses` と同じ |
| 機械語をコメント表示 | 外すと `--no-bytes` と同じ |
| 逆アセンブル | 実行する。結果はファイルに保存し、下の欄にも表示する（全頁のときは頁 0 を表示） |

- 出力先に逆アセンブラが作ったのではないファイルがあると、「置き換えますか？」と聞かれます（既定の答えは「いいえ」）。`-o` を付けたコマンドと違って、名前を自分で入れたときも聞かれます。
- 出力先が入力と同じだとエラーになります。
- 1 頁を `8000h` / `C000h` 以外に置く（コマンドの `--page N --org`）ことは、画面版ではできません。
- 下のステータスに、バイト数、命令の数、`DB` のバイト数、出力先が出ます。

画面版の項目と動きはソース（`DisAssembler/src/G850Disassembler.Gui/MainForm.cs`）を読んで書きました。画面を実際に操作しては確かめていません。

## 2.10 エラーメッセージ

`g850dasm` はメッセージを標準エラーに出して終了コード 1 で終わります。画面版は同じ内容をダイアログ（「逆アセンブルできません」）で出します。下の表はどれも実際に出したものです（実験）。

### 2.10.1 オプション

| メッセージ | 出る例 | 直し方 |
|---|---|---|
| `Specify one input file` | 入力を 2 つ | 入力は 1 つ |
| `Unknown option: …` | `-q` | 綴り |
| `Missing value for …` | 最後に `-o` だけ | 値を書く |
| `Format must be raw, hex or rom` | `-f elf` | `raw`、`hex`、`rom` |
| `Address must be 0000h..FFFFh: …` | `--org 10000` | 4 桁までの 16 進 |
| `Invalid address: …` | `--org 12G` | 16 進の数字だけ |
| `--page takes a page number (0, 1, 2 ...) or all` | `--page x` | 番号か `all` |
| `--page is for ROM input only` | BIN に `--page` | `--page` を外すか `-f rom` |
| `Output would overwrite the input file` | `-o` に入力と同じ名前 | 別の名前 |
| `… exists and was not written by g850dasm. Name the output with -o, or replace it with --force` | `prog.bin` の隣に自分の `prog.asm` | `-o` で別の名前にする。置き換えてよいなら `--force` |

### 2.10.2 BIN と ROM

| メッセージ | 出る例 | 直し方 |
|---|---|---|
| `RAW input requires a start address (--org)` | BIN に `--org` がない | `--org 100` など |
| `Image must fit in addresses 0000h..FFFFh` | 34 バイトを `--org FFF0` | アドレスか長さを見直す |
| `RAW input exceeds the Z80 64 KiB address space` | 70000 バイトの BIN | 切り出してから読む。ROM なら `-f rom` |
| `Select a ROM page with --page (0..N)` | − | （コマンドでは全頁になるので、ふつうは出ない） |
| `ROM page N does not exist (this image has 0..M)` | 3 頁の ROM に `--page 5` | 頁の番号 |
| `--org with ROM input needs one page (--page N)` | 全頁に `--org` | `--page` で 1 頁にする |
| `A ROM image is 16 KiB pages (optionally after a 64-byte RAM header); … bytes is not` | 大きさが合わないファイルに `-f rom` | 正しい ROM か確かめる |
| `A ROM image has at most 64 pages; this one would have …` | 65 頁分（1040 KB）のファイル | 正しい ROM か確かめる |
| `Input file is too large` | 400 KB の HEX | HEX を分ける |
| `error: Could not find file '…'.` | ない入力 | パス |

### 2.10.3 Intel HEX

| メッセージ | 意味と直し方 |
|---|---|
| `Intel HEX input carries its addresses; --org is for RAW and ROM only` | HEX に `--org` を付けた。外す |
| `Intel HEX line N: not a record` | `:` で始まらない、短い、長さが奇数、16 進でない文字がある |
| `Intel HEX line N: length does not match` | 長さの欄と、行のデータの長さが合わない。途中で切れている |
| `Intel HEX line N: checksum error` | チェックサムが合わない。送るときに化けた |
| `Intel HEX line N: address …h is given twice` | 同じアドレスのデータが 2 回ある |
| `Intel HEX line N: address …h is beyond FFFFh` | 上位のアドレス（種類 02、04）を足すと 16 ビットを超える |
| `Intel HEX line N: bad address record` | 種類 02、04 のデータが 2 バイトでない |
| `Intel HEX line N: unknown record type …` | 種類が 00〜05 でない |
| `Intel HEX line N: data after the end record` | 終わりの行（種類 01）の後ろにデータがある |
| `Intel HEX file has no data` | データの行が 1 つもない |

## 2.11 できないこと

| できないこと | 代わりに |
|---|---|
| コードとデータを見分ける | 自分で `DB` に直す（[2.7](#27-コードとデータ)） |
| 名前の表（`EQU` のファイル）を読んで、番地を名前にする | 自分で置き換える |
| `JP` `JR` `DJNZ` `CALL` 以外の値（`LD HL,nn`、`RST`）にラベルを付ける | 自分で付ける |
| 入力の外の番地（ROM のルーチン、ほかの頁）にラベルを付ける | `EQU` を足す |
| ROM の頁をまたぐ呼び出しを追う | [メモリと ROM の頁の切り替え](../analysis/03_MEMORY.md) を見て自分で追う |
| `ED 4C` などの別の符号を命令の形で出す | `DB` と注記で読む（`g850asm` が同じバイトを作れないため） |
| 64 KB を超える BIN、`FFFFh` を超える HEX | 切り出してから読む |
| 画面版での 1 頁の `--org`、Linux と macOS の画面版 | コマンドを使う |

## まとめ

| 覚えること | 内容 |
|---|---|
| BIN | `g850dasm prog.bin --org 100 -o prog_dis.asm`。`--org` は必ず要る |
| HEX | `g850dasm prog.ihx -o prog_dis.asm`。ブロックごとに `ORG` |
| ROM | `g850dasm PC-G850.ROM -o 外のフォルダ/g850.asm`。頁 0 は `8000h`、ほかは `C000h` |
| 往復 | 出力をアセンブルし直すと、いつも元と同じバイトになる。`fc.exe /b`、`cmp` で確かめる |
| `DB` | 別の符号、効かないプレフィックス、決まっていない `ED`、末尾で切れた命令 |
| データ | 見分けない。自分で `DB` に直し、直すたびに比べる |
| 上書き | 既定の名前では自作のソースを守る（`--force` で置き換え）。`-o` の名前は確かめずに置き換える |
| ROM の結果 | リポジトリに入れない、配らない |

## 根拠の印

| 印 | 意味 |
|---|---|
| （実験） | `g850dasm` 0.1.0 を Windows で動かして確かめた。入力は自分で作った BIN、HEX、0 だけのファイル。ROM は手元の PC-G850V 系の ROM（22 頁）で動かしたが、結果は載せていない |

画面版の動きはソース（`DisAssembler/src/`）を読んで書きました。実際には動かしていません。Linux では、配布物の x64 の版を WSL の Ubuntu で展開し、`g850dasm --version` が動くことを確かめました（実験、2026-12-05）。ほかの Linux と macOS での動きは、ソースを読んで書きました。macOS では動かしていません。

## 次に読むもの

- [g850asm の使い方](01_ASSEMBLER.md): 直した ASM をアセンブルする
- [作って動かす流れ](03_WORKFLOW.md): エミュレータのメモリを BIN に書き出して読み戻す
- [オペコード表](../analysis/15_Z80_OPCODES.md): バイトから命令を引く
- [ROM の頁ごとの中身](../analysis/08_ROM_MAP.md)、[ROM のエントリ](../analysis/09_ROM_ENTRIES.md): ROM を読むときの地図
