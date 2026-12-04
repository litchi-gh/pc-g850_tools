# 9. コマンドで使う（Linux）

この章は Linux の端末（bash など）で `g850asm` と `g850dasm` を使う例を集めたものです。1 本を作って確かめる、まとめてアセンブルする、ROM の全頁を扱う、出力を比べる、スクリプトにする、の順に、打つとおりに並べました。

オプションの意味の全部は [g850asm の使い方](01_ASSEMBLER.md#12-コマンドとオプション) と [g850dasm の使い方](02_DISASSEMBLER.md#23-コマンドとオプション) にあり、ここでは繰り返しません。入れ方は [6 章](06_INSTALL_LINUX.md)、Windows は [8 章](08_COMMAND_LINE_WINDOWS.md)、macOS は [10 章](10_COMMAND_LINE_MACOS.md) にあります。

**この章は Linux の上では確かめていません。** シェルのスクリプトの部分（ループ、`cmp`、`od`、`awk`、`tail`、`head`）は、Windows の Git Bash で、Windows 版の `g850asm`、`g850dasm` を使って試しました（以下「Git Bash で実験」）。ツールの表示は OS によらないので、Windows で出たものを載せています。Linux で違ったときは知らせてください。

[目次へ戻る](README.md)

## この章で分かること

- 端末での打ち方の決まりと、PATH の通し方
- よく使う組み合わせ（リスト付き、Intel HEX、`INCLUDE`、`-D` で作り分け）
- 作った BIN を逆アセンブルし、アセンブルし直して `cmp` で元と比べる方法
- BIN から `POKE` の行を作る方法（`od` と `awk`）
- フォルダの中の `.asm` をまとめてアセンブルする方法
- 自分の ROM の全頁を逆アセンブルし、全部の頁を照合する方法
- `cmp`、`diff`、`sha256sum`、`od`、`xxd` での比べ方と見方
- スクリプトにするときの決まりと、シェルの記号の落とし穴、文字コード

| 節 | 内容 |
|---|---|
| [9.1](#91-始める前に) | 書き方、最初に覚えるコマンド |
| [9.2](#92-どこからでも打てるようにする) | PATH |
| [9.3](#93-よく使う組み合わせ) | 早見表 |
| [9.4](#94-1-本を作って確かめる) | アセンブル → 逆アセンブル → 比べる、`POKE` の行 |
| [9.5](#95-まとめてアセンブルする) | フォルダの全部 |
| [9.6](#96-rom-の全頁) | ROM |
| [9.7](#97-出力を比べる) | `cmp`、`diff`、ハッシュ、ダンプ |
| [9.8](#98-スクリプトにする) | `.sh` |
| [9.9](#99-シェルの注意) | 記号、大文字と小文字 |
| [9.10](#910-文字コード) | UTF-8、Shift-JIS、改行 |
| [9.11](#911-困ったとき) | メッセージと対処 |

## 9.1 始める前に

### この章の書き方

| 書き方 | 意味 |
|---|---|
| `~/pockecom/pc-g850-tools` | ツールを展開したフォルダ（[6.2](06_INSTALL_LINUX.md#62-取って展開する)） |
| `~/work` | 自分のプログラムを置くフォルダの例 |
| `g850asm`、`g850dasm` | どこからでも打てるようにした短い形（[6.3](06_INSTALL_LINUX.md#63-どこからでも打てるようにする)） |
| `#` より右 | 説明。打たなくてよい |

### 最初に覚えるコマンド

| したいこと | コマンド |
|---|---|
| フォルダを移る | `cd ~/work` |
| 今いるフォルダ | `pwd` |
| ファイルの一覧 | `ls -l` |
| フォルダを作る | `mkdir -p out`（`-p` は、あってもエラーにしない） |
| ファイルを消す | `rm a.bin` |
| 中身を見る | `cat a.lst`、長いときは `less a.lst`（`q` で終わる） |
| 前のコマンド | `↑` キー |
| 名前を補う | `Tab` キー |
| 止める | `Ctrl`+`C` |
| 終了コードを見る | `echo $?` |

空白のある名前は `"…"` で囲みます（例 `g850asm "my prog/a.asm"`）。

## 9.2 どこからでも打てるようにする

リンクの置き方は [6.3](06_INSTALL_LINUX.md#63-どこからでも打てるようにする) にあります。どれが動くかは、次で調べられます。

```sh
command -v g850asm g850dasm
```

`command -v` は、その名前で動くものの場所を出します。`~/.local/bin/g850asm` と `~/.local/bin/g850dasm` が出れば使えます。

## 9.3 よく使う組み合わせ

| したいこと | コマンド |
|---|---|
| BIN を作る | `g850asm prog.asm` |
| BIN とリストとシンボル表 | `g850asm prog.asm -l prog.lst -s prog.sym` |
| Intel HEX（SIO で送る） | `g850asm prog.asm -f hex` |
| `g850.inc` を使う | `g850asm prog.asm -I ~/pockecom/pc-g850-tools/include` |
| 出力を別のフォルダへ | `g850asm src/prog.asm -o out/prog.bin`（`out` がなければ作る） |
| 定数を変えて作り分ける | `g850asm prog.asm -D MODEL=2 -o prog2.bin` |
| Shift-JIS の古いソース | `g850asm old.asm --encoding shift_jis` |
| BIN を ASM に戻す | `g850dasm prog.bin --org 100 -o prog_dis.asm` |
| Intel HEX を ASM に戻す | `g850dasm prog.ihx -o prog_hex.asm` |
| ROM の全頁 | `g850dasm PC-G850.ROM -o ~/work/rom/g850.asm` |
| ROM の 1 頁 | `g850dasm PC-G850.ROM --page 3 -o ~/work/rom/p03.asm` |
| 2 つの BIN を比べる | `cmp a.bin b.bin` |
| BIN の中身を見る | `od -An -tx1 prog.bin`、`xxd prog.bin` |
| バージョン | `g850asm --version`、`g850dasm --version` |

`-D` で作り分けるときは、シェルのループが使えます。

```sh
for m in 1 2; do g850asm v.asm -D MODEL=$m -o v$m.bin; done
```

`LD A,MODEL` と `RET` だけのソースで、`v1.bin` は `3E 01 C9`、`v2.bin` は `3E 02 C9` になりました（Windows で実験）。

## 9.4 1 本を作って確かめる

[8.4](08_COMMAND_LINE_WINDOWS.md#84-1-本を作って確かめる) の `hello.asm`（画面に 2 行出すプログラム）を使います。ソースと各行の意味は 8.4 にあります。

```sh
cd ~/work/hello
inc=~/pockecom/pc-g850-tools/include
g850asm hello.asm -I "$inc" -l hello.lst -s hello.sym
g850asm hello.asm -I "$inc" -f hex
g850dasm hello.bin --org 100 -o hello_dis.asm
g850asm hello_dis.asm -o rebuilt.bin
cmp hello.bin rebuilt.bin && echo 同じ
```

```text
OK: 54 bytes, origin=0100h -> .../hello.bin
OK: 54 bytes, origin=0100h -> .../hello.ihx
OK: 54 bytes, origin=0100h, 32 instructions, 1 DB bytes -> .../hello_dis.asm
OK: 54 bytes, origin=0100h -> .../rebuilt.bin
同じ
```

| 行 | 何をするか |
|---|---|
| 2 | `g850.inc` のフォルダを変数 `inc` に入れる。`=` の前後に空白を入れない |
| 3 | BIN、リスト、シンボル表を作る |
| 4 | Intel HEX を作る |
| 5 | BIN を ASM に戻す。`--org 100` は 16 進で `0100h` |
| 6 | 戻した ASM を、別の名前でアセンブルする |
| 7 | `cmp` で比べる。同じなら何も出さずに終了コード 0 を返すので、`&&` の右の `echo` が動く |

`-o` を付けずに `g850dasm hello.bin --org 100` と打つと、出力の名前が `hello.asm` になり、自分のソースと重なります。そのため `... exists and was not written by g850dasm. Name the output with -o, or replace it with --force` と出て止まります（Windows で実験）。

### POKE の行を作る

本体やエミュレータに `POKE` で入れるときの行を、BIN から作ります。

```sh
od -An -v -tx1 hello.bin | awk -v a=256 '{for(i=1;i<=NF;i++)b[n++]=toupper($i)} END{for(i=0;i<n;i+=16){s=sprintf("POKE &H%X",a+i);for(j=i;j<i+16&&j<n;j++)s=s ",&H" b[j];print s}}'
```

```text
POKE &H100,&H21,&H17,&H01,&H06,&H11,&H11,&H00,&H03,&HCD,&HF1,&HBF,&H21,&H28,&H01,&H06,&H0E
POKE &H110,&H11,&H00,&H04,&HCD,&HF1,&HBF,&HC9,&H4D,&H41,&H44,&H45,&H20,&H57,&H49,&H54,&H48
POKE &H120,&H20,&H67,&H38,&H35,&H30,&H61,&H73,&H6D,&H4F,&H4E,&H20,&H54,&H48,&H45,&H20,&H50
POKE &H130,&H43,&H2E,&H20,&H4F,&H4B,&H21
```

| 部分 | 意味 |
|---|---|
| `od -An -v -tx1 hello.bin` | BIN を 1 バイトずつ 16 進の文字にする。`-An` は位置を出さない、`-v` は同じ行を省かない |
| `awk -v a=256 '…'` | 文字を集めて、16 バイトずつ `POKE` の行にする。`a` は置く番地を **10 進** で（`0100h` は 256） |

Git Bash で試すと、Windows の PowerShell で同じ BIN から作った行と同じ値になりました（`&H01` と `&H1` の書き方だけが違う）。

## 9.5 まとめてアセンブルする

`src` の中の `.asm` を全部アセンブルし、BIN とリストを `out` に作ります。

```sh
mkdir -p out
failed=0
for f in src/*.asm; do
    name=$(basename "$f" .asm)
    g850asm "$f" -o "out/$name.bin" -l "out/$name.lst" || failed=$((failed + 1))
done
echo "失敗: $failed"
```

| 部分 | 意味 |
|---|---|
| `for f in src/*.asm; do … done` | 当てはまるファイルの 1 つずつに `do` と `done` の間を行う。`$f` がそのファイル |
| `$(basename "$f" .asm)` | `src/a1.asm` から `a1` を取り出す |
| `"$f"` | 空白のある名前でも 1 つの引数として渡すため、`"…"` で囲む |
| `\|\| failed=$((failed + 1))` | 失敗したら（終了コードが 0 でなければ）数を 1 足す |

3 つのうち 1 つにわざと間違いを入れたときの出力です（Git Bash で実験）。

```text
OK: 3 bytes, origin=0100h -> .../out/a1.bin
OK: 3 bytes, origin=0100h -> .../out/a2.bin
.../src/bad.asm(3): error: Value 300 outside -128..255
失敗: 1
```

`src` に `.asm` が 1 つもないと、`src/*.asm` という文字そのものが 1 回渡され、`g850asm` がそのファイルはないと言って失敗します（ループの動きは Git Bash で実験）。気になるときは、ループの最初に `[ -e "$f" ] || continue` を足します。

## 9.6 ROM の全頁

自分の本体から吸い出した ROM を逆アセンブルします。**出力はリポジトリの外の作業用のフォルダに置き、配ったり公開したりしないでください**（[g850dasm の使い方](02_DISASSEMBLER.md#28-rom-を逆アセンブルする)）。

```sh
mkdir -p ~/work/rom
cd ~/work/rom
g850dasm PC-G850.ROM -o out/g850.asm
```

22 頁の ROM で、`out/g850_p00.asm`〜`out/g850_p21.asm` の 22 個ができます（Windows で実験）。

| 打ち方 | できるもの |
|---|---|
| `g850dasm PC-G850.ROM -o out/g850.asm` | `out/g850_p00.asm` 〜 |
| `g850dasm PC-G850.ROM --page 3 -o out/p03.asm` | `out/p03.asm` だけ |
| `g850dasm PC-G850.ROM --page 3` | ROM の隣に `PC-G850_p03.asm`（入力の名前に `_pNN`） |

Linux はファイル名の大文字と小文字を区別します。`pc-g850.rom` という名前なら、そのとおりに打ちます。拡張子が `.rom` でも `.ROM` でも、`g850dasm` はどちらも ROM として読みます（ソースを読んだ）。

### 全部の頁を照合する

頁ごとのファイルをアセンブルし直し、ROM のその頁の 16 KB と比べます。`rompages.sh` という名前で保存します。

```sh
#!/bin/sh
# rompages.sh ROM 出力フォルダ: ROM の全頁を逆アセンブルし、頁ごとにアセンブルし直して元と比べる
rom=$1; out=${2:-rom_out}
size=$(wc -c < "$rom"); head=$((size % 16384)); pages=$((size / 16384))
g850dasm "$rom" -o "$out/g850.asm" > /dev/null || exit 1
ng=0; p=0
while [ $p -lt $pages ]; do
    nn=$(printf '%02d' $p)
    tail -c +$((head + p * 16384 + 1)) "$rom" | head -c 16384 > "$out/p$nn.bin"
    g850asm "$out/g850_p$nn.asm" -o "$out/re_p$nn.bin" > /dev/null
    cmp -s "$out/p$nn.bin" "$out/re_p$nn.bin" || { echo "NG: $nn"; ng=$((ng + 1)); }
    p=$((p + 1))
done
echo "$pages 頁、違い $ng"
```

```sh
mkdir -p rom_out
sh rompages.sh PC-G850.ROM rom_out
```

| 行 | 何をするか |
|---|---|
| `rom=$1; out=${2:-rom_out}` | 1 つ目の引数が ROM、2 つ目が出力のフォルダ（省くと `rom_out`） |
| `size=…; head=…; pages=…` | 大きさを 16 KB で割った余りが先頭の付け足し（64 バイトか 0）、商が頁の数 |
| `tail -c +N … \| head -c 16384` | N バイト目（1 から数える）から 16 KB を切り出す |
| `cmp -s` | 何も出さずに比べ、終了コードだけを返す |

手元の ROM（22 頁）で `22 頁、違い 0` と出ました（Git Bash で実験、14 秒ほど）。

## 9.7 出力を比べる

| 道具 | 打ち方 | 同じとき | 違うとき |
|---|---|---|---|
| `cmp` | `cmp a.bin b.bin` | 何も出ない。終了コード 0 | `a.bin b.bin differ: char 1, line 1`（最初に違う位置）。終了コード 1 |
| `cmp -l` | `cmp -l a.bin b.bin` | 何も出ない | 違う所を全部、1 行に 1 つ。位置は 1 から数えた 10 進、値は **8 進** |
| `diff` | `diff a.asm b.asm` | 何も出ない | 違う行を `<`、`>` で出す |
| `sha256sum` | `sha256sum a.bin b.bin` | 左の長い値が同じ | 値が違う |

`a1.bin`（`3E 01 C9`）と `a2.bin`（`06 00 C9`）の例です（Git Bash で実験）。

```text
$ cmp a1.bin a2.bin
a1.bin a2.bin differ: char 1, line 1
$ cmp -l a1.bin a2.bin
1  76   6
2   1   0
```

`cmp -l` の `76` は 8 進なので `3Eh`、`6` は `06h` です。16 進で見たいときは、両方を `od -An -tx1` や `xxd` で並べます。

```sh
xxd a1.bin
```

```text
00000000: 3e01 c9                                  >..
```

`xxd` が入っていないディストリビューションでは、`xxd` のパッケージ（Ubuntu では `xxd`）を入れるか、`od -An -tx1` を使います。

逆アセンブルした ASM どうしを `diff` で比べるときは、先頭のコメントが入力の形で違うことに気を付けます。BIN からと Intel HEX からの ASM では、`; Input: RAW, 54 bytes` と `; Input: Intel HEX, 54 bytes in 1 block` の 1 行だけが違いました（Git Bash で実験）。

Intel HEX の改行は OS のものです（[1.3](01_ASSEMBLER.md#13-出力)）。Linux で作った HEX と Windows で作った HEX は、中身が同じでも改行（LF と CR LF）が違うので、`cmp` では違うと出ます。中身を比べるときは、両方を `g850dasm` で ASM にしてから `diff` します。

## 9.8 スクリプトにする

`src` の `.asm` を全部アセンブルし、逆アセンブルし直して元と比べるスクリプトです。`make.sh` という名前で保存します。

```sh
#!/bin/sh
# make.sh: src の *.asm を全部アセンブルし、逆アセンブルし直して元と同じかを確かめる
src=${1:-src}
out=${2:-out}
mkdir -p "$out"
bad=0
for f in "$src"/*.asm; do
    name=$(basename "$f" .asm)
    if ! g850asm "$f" -o "$out/$name.bin" -l "$out/$name.lst"; then
        bad=$((bad + 1)); continue
    fi
    g850dasm "$out/$name.bin" --org 100 -o "$out/${name}_dis.asm" > /dev/null
    g850asm "$out/${name}_dis.asm" -o "$out/${name}_re.bin" > /dev/null
    if ! cmp -s "$out/$name.bin" "$out/${name}_re.bin"; then
        echo "DIFF: $name"; bad=$((bad + 1))
    fi
done
echo "失敗: $bad"
exit $bad
```

| 行 | 何をするか |
|---|---|
| `#!/bin/sh` | このファイルを `sh` で動かす、という印。`chmod +x` した後に `./make.sh` で動かすときに使われる |
| `src=${1:-src}` | 1 つ目の引数。省くと `src` |
| `if ! g850asm …; then` | `g850asm` が失敗したら |
| `"${name}_dis.asm"` | `$name_dis` と書くと、別の変数 `name_dis` と読まれる。`${name}` で名前の終わりを示す |
| `> /dev/null` | 画面に出さない |
| `exit $bad` | 失敗の数を終了コードにする。0 なら全部よい |

```sh
sh make.sh              # または chmod +x make.sh の後で ./make.sh
echo $?                 # 終了コード
```

3 つのうち 1 つに間違いを入れたフォルダで `失敗: 1`、終了コード 1 になりました（Git Bash で実験）。

| 決まり | 理由 |
|---|---|
| 改行は LF で保存する | CR LF だと `/bin/sh^M: bad interpreter` などで動かない。Windows で書いたものを持ってきたときは注意 |
| `set -e` は使わないか、気を付けて使う | `set -e` は失敗したコマンドでスクリプトを止める。上の例のように「失敗を数えて続ける」ときは、`if` や `\|\|` の中のコマンドは止めないが、それ以外の所で止まる |
| 変数は `"$f"` と囲む | 空白のある名前で、引数が 2 つに割れるのを防ぐ |

## 9.9 シェルの注意

### アドレスの書き方

`--org` には `100`、`0x100`、`100h`、`$100`、`&H100` が使えます（[1.2.1](01_ASSEMBLER.md#121-値の書き方)）。シェルの記号と重なる書き方があるので、**`100`、`0x100`、`100h` を使うのが安全です**。bash で試した結果は次のとおりです（Git Bash で実験）。

| 書き方 | 結果 |
|---|---|
| `--org 100`、`0x100`、`100h` | 通る |
| `--org $100` | **エラーにならずに `0000h` になる。** `$1`（スクリプトの 1 つ目の引数、端末では空）と `00` に分かれて、`00` が渡るため。気づきにくいので特に注意 |
| `--org '$100'` | 通る（`'…'` の中では `$` は変数にならない） |
| `--org &H100` | `&` で前のコマンドがバックグラウンドで動き、`Missing value for --org` と `H100: command not found` |
| `--org '&H100'` | 通る |

`$100` で `ORG $0000` の ASM ができてしまうと、ラベルの番地が全部ずれます。`OK:` の行の `origin=` がいつも `0100h` になっているかを見る癖をつけます。

### そのほか

| 項目 | 注意 |
|---|---|
| 大文字と小文字 | ファイル名を区別する。`INCLUDE "G850.INC"` は `g850.inc` を見つけない。`g850asm` も出力の名前を区別して比べる（ソースを読んだ） |
| `~` | `"~/work"` と `"…"` の中に書くと `~` のまま渡り、ホームにならない。`~/work` か `"$HOME/work"` と書く |
| `*` | 当てはまるものがないと、`*` の付いた文字そのものが渡る（9.5） |
| `;`、`#` | `;` はコマンドの区切り、`#` は空白の後ならコメント。引数に入れるときは `'…'` で囲む |
| 終了コード | `$?` はすぐ前のコマンドのもの。`echo` などを挟むと変わる |

## 9.10 文字コード

| もの | 文字コード | 注意 |
|---|---|---|
| ソース（`.asm`） | 既定は UTF-8 | Shift-JIS のものは `--encoding shift_jis`（[1.7](01_ASSEMBLER.md#17-文字コード)） |
| リスト、シンボル表、逆アセンブルの出力 | UTF-8 | 端末が UTF-8 なら `cat` でそのまま読める |
| Intel HEX | ASCII。改行は LF | Windows で作ったものは CR LF |
| ソースの改行 | LF でも CR LF でも読める | 行は .NET の `File.ReadLines` で読み、どちらの改行も行の終わりとして扱う（ソースを読んだ）。Windows で書いた CR LF のソースもそのまま使える |

Shift-JIS で保存したソースを何も付けずにアセンブルすると、次のように出て止まります（Windows で実験）。

```text
error: Unable to translate bytes [83] at index 2 from specified code page to Unicode.
```

`--encoding shift_jis` を付けるか、UTF-8 に変えて保存し直します。

```sh
iconv -f SHIFT_JIS -t UTF-8 old.asm > old_utf8.asm
```

`iconv -f 元 -t 先` は文字コードを変えるコマンドです。元のファイルは変わりません。文字コードが分からないときは `file old.asm` で見当を付けられます（UTF-8 なら `UTF-8 text` と出る）。

端末の表示が UTF-8 でないと、リストの日本語のコメントが化けます。`echo $LANG` で `ja_JP.UTF-8` や `C.UTF-8` のように `UTF-8` が付いているかを見ます。

## 9.11 困ったとき

| 症状、メッセージ | 原因と対処 |
|---|---|
| `g850asm: command not found` | PATH にない（[9.2](#92-どこからでも打てるようにする)） |
| `Permission denied` | 実行の印がない。`sh make.sh` で動かすか `chmod +x` |
| `/bin/sh^M: bad interpreter`、`$'\r': command not found` | スクリプトの改行が CR LF。LF で保存し直す（`sed -i 's/\r$//' make.sh`） |
| `origin=0000h` になった、ラベルが全部ずれた | `--org $100` と書いた。`--org 100` と書く |
| `Missing value for --org` と `H100: command not found` | `&H100` の `&` をシェルが読んだ。`--org 100` と書く |
| `RAW input requires a start address (--org)` | BIN の逆アセンブルに `--org` がない |
| `... exists and was not written by g850dasm` | 出力が自分のファイルと同じ名前。`-o` で別の名前にする |
| `File not found: g850.inc` | `-I` で `include` のフォルダを教えていない。または大文字と小文字が違う |
| `Unable to translate bytes [..] at index ..` | ソースが UTF-8 でない。`--encoding shift_jis` か `iconv` |
| `cmp` が違うと言うが中身は同じはず | Intel HEX の改行が違う。ASM にしてから `diff` |

ほかは [困ったとき](15_TROUBLESHOOTING.md) にあります。

## まとめ

- `~/.local/bin` にリンクを置き（6.3）、`g850asm`、`g850dasm` で打つ。
- 逆アセンブルの出力にはいつも別の名前を `-o` で与え、`cmp` で元と比べる。
- アドレスは `100`、`0x100`、`100h` と書く。`$100` は黙って `0000h` になる。
- ファイル名の大文字と小文字は区別される。スクリプトは LF で保存し、変数は `"…"` で囲む。
- この章は Linux の上では確かめていない。シェルの部分は Git Bash で試した。

## 根拠の印

| 印 | 意味 |
|---|---|
| （Git Bash で実験） | Windows の Git Bash（bash）で、Windows 版の `g850asm` 0.1.0、`g850dasm` 0.1.0 を使って動かした。シェルと `cmp`、`od`、`awk`、`tail`、`head`、`xxd` は GNU のもの |
| （Windows で実験） | Windows の PowerShell で動かした。ツールの表示は OS によらない |
| ソースを読んだ | `Assembler/`、`DisAssembler/` の C# のソースで確かめた |

## 次に読むもの

- オプションの全部: [g850asm の使い方](01_ASSEMBLER.md)、[g850dasm の使い方](02_DISASSEMBLER.md)
- 作って動かす流れ: [作って動かす流れ](03_WORKFLOW.md)
- Windows、macOS: [8 章](08_COMMAND_LINE_WINDOWS.md)、[10 章](10_COMMAND_LINE_MACOS.md)
