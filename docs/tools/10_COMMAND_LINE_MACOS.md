# 10. コマンドで使う（macOS）

この章は macOS のターミナル（zsh）で `g850asm` と `g850dasm` を使う例を集めたものです。1 本を作って確かめる、まとめてアセンブルする、ROM の全頁を扱う、出力を比べる、スクリプトにする、の順に並べ、Linux との違い（zsh と、BSD 系のコマンド）を中心に書きました。

オプションの意味の全部は [g850asm の使い方](01_ASSEMBLER.md#12-コマンドとオプション) と [g850dasm の使い方](02_DISASSEMBLER.md#23-コマンドとオプション) にあり、ここでは繰り返しません。入れ方は [7 章](07_INSTALL_MACOS.md)、Windows は [8 章](08_COMMAND_LINE_WINDOWS.md)、Linux は [9 章](09_COMMAND_LINE_LINUX.md) にあります。スクリプトの 1 行ずつの説明は 9 章と同じなので、そちらにも目を通してください。

**この章は macOS の上では確かめていません。** シェルのスクリプトの部分は Windows の Git Bash（bash と GNU のコマンド）で試したもので、zsh や macOS の BSD 系のコマンドでの動きは、それぞれの決まりから書きました。ツールの表示は OS によらないので、Windows で出たものを載せています。

[目次へ戻る](README.md)

## この章で分かること

- zsh での打ち方の決まりと、PATH の通し方
- よく使う組み合わせと、1 本を作って `cmp` で確かめる手順
- BIN から `POKE` の行を作る方法（`od` と `awk`）
- フォルダの中の `.asm` をまとめてアセンブルする方法と、zsh の `no matches found`
- 自分の ROM の全頁を逆アセンブルし、全部の頁を照合する方法
- `cmp`、`diff`、`shasum`、`xxd` での比べ方
- スクリプトにするときの決まりと、zsh、BSD 系のコマンドの落とし穴、文字コード

| 節 | 内容 |
|---|---|
| [10.1](#101-始める前に) | 書き方、最初に覚えるコマンド |
| [10.2](#102-どこからでも打てるようにする) | PATH |
| [10.3](#103-よく使う組み合わせ) | 早見表 |
| [10.4](#104-1-本を作って確かめる) | アセンブル → 逆アセンブル → 比べる、`POKE` の行 |
| [10.5](#105-まとめてアセンブルする) | フォルダの全部 |
| [10.6](#106-rom-の全頁) | ROM |
| [10.7](#107-出力を比べる) | `cmp`、`diff`、ハッシュ、ダンプ |
| [10.8](#108-スクリプトにする) | `.sh` |
| [10.9](#109-zsh-と-macos-の注意) | 記号、コメント、大文字と小文字 |
| [10.10](#1010-文字コード) | UTF-8、Shift-JIS、改行 |
| [10.11](#1011-困ったとき) | メッセージと対処 |

## 10.1 始める前に

### この章の書き方

| 書き方 | 意味 |
|---|---|
| `~/pockecom/pc-g850-tools` | ツールを展開したフォルダ（[7.2](07_INSTALL_MACOS.md#72-取って展開する)） |
| `~/work` | 自分のプログラムを置くフォルダの例 |
| `g850asm`、`g850dasm` | PATH に足した短い形（[7.3](07_INSTALL_MACOS.md#73-どこからでも打てるようにする)） |
| `#` より右 | 説明。**打たない**（zsh の標準の設定では、打つと引数になってしまう。[10.9](#109-zsh-と-macos-の注意)） |

### 最初に覚えるコマンド

| したいこと | コマンド |
|---|---|
| フォルダを移る | `cd ~/work` |
| 今いるフォルダ | `pwd` |
| ファイルの一覧 | `ls -l` |
| フォルダを作る | `mkdir -p out` |
| 中身を見る | `cat a.lst`、`less a.lst`（`q` で終わる） |
| アプリで開く | `open a.lst`（テキストエディット）、`open -a "Visual Studio Code" a.asm` |
| Finder で今のフォルダを開く | `open .` |
| 終了コードを見る | `echo $?` |
| 止める | `control`+`C` |

## 10.2 どこからでも打てるようにする

PATH の足し方は [7.3](07_INSTALL_MACOS.md#73-どこからでも打てるようにする) にあります。どれが動くかは、次で調べられます。

```sh
command -v g850asm g850dasm
```

`command -v` は、その名前で動くものの場所を出します。`…/pockecom/pc-g850-tools/g850asm` と `…/g850dasm` が出れば使えます。

## 10.3 よく使う組み合わせ

| したいこと | コマンド |
|---|---|
| BIN を作る | `g850asm prog.asm` |
| BIN とリストとシンボル表 | `g850asm prog.asm -l prog.lst -s prog.sym` |
| Intel HEX（SIO で送る） | `g850asm prog.asm -f hex` |
| `g850.inc` を使う | `g850asm prog.asm -I ~/pockecom/pc-g850-tools/include` |
| 出力を別のフォルダへ | `g850asm src/prog.asm -o out/prog.bin` |
| 定数を変えて作り分ける | `for m in 1 2; do g850asm v.asm -D MODEL=$m -o v$m.bin; done` |
| Shift-JIS の古いソース | `g850asm old.asm --encoding shift_jis` |
| BIN を ASM に戻す | `g850dasm prog.bin --org 100 -o prog_dis.asm` |
| Intel HEX を ASM に戻す | `g850dasm prog.ihx -o prog_hex.asm` |
| ROM の全頁 | `g850dasm PC-G850.ROM -o ~/work/rom/g850.asm` |
| ROM の 1 頁 | `g850dasm PC-G850.ROM --page 3 -o ~/work/rom/p03.asm` |
| 2 つの BIN を比べる | `cmp a.bin b.bin` |
| BIN の中身を見る | `xxd prog.bin`、`od -An -tx1 prog.bin` |
| バージョン | `g850asm --version`、`g850dasm --version` |

## 10.4 1 本を作って確かめる

[8.4](08_COMMAND_LINE_WINDOWS.md#84-1-本を作って確かめる) の `hello.asm` を使います。ソースと各行の意味は 8.4 にあります。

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

各行の意味は [9.4](09_COMMAND_LINE_LINUX.md#94-1-本を作って確かめる) と同じです。`-o` を付けずに逆アセンブルすると、`hello.asm` と重なって止まるのも同じです。

macOS の標準のファイルシステム（APFS）は、ファイル名の大文字と小文字を区別しません。`-o HELLO.BIN` と書くと `hello.bin` と同じファイルになります。`g850asm` も、出力どうしや入力と出力が同じかを、大文字と小文字を区別せずに比べます（ソースを読んだ）。

### POKE の行を作る

```sh
od -An -v -tx1 hello.bin | awk -v a=256 '{for(i=1;i<=NF;i++)b[n++]=toupper($i)} END{for(i=0;i<n;i+=16){s=sprintf("POKE &H%X",a+i);for(j=i;j<i+16&&j<n;j++)s=s ",&H" b[j];print s}}'
```

1 行に 16 バイトずつ、`0100h`（`a=256`、10 進）から置く `POKE` の行が出ます。出る行は [9.4](09_COMMAND_LINE_LINUX.md#poke-の行を作る) と同じです。macOS の `od` と `awk` は BSD 系ですが、ここで使っている書き方（`-An -v -tx1`、`toupper`、`sprintf`）はどちらにもあります。`pbcopy` に渡すと、そのままクリップボードに入ります。

```sh
od -An -v -tx1 hello.bin | awk -v a=256 '…上と同じ…' | pbcopy
```

## 10.5 まとめてアセンブルする

```sh
mkdir -p out
failed=0
for f in src/*.asm; do
    name=$(basename "$f" .asm)
    g850asm "$f" -o "out/$name.bin" -l "out/$name.lst" || failed=$((failed + 1))
done
echo "失敗: $failed"
```

1 行ずつの意味は [9.5](09_COMMAND_LINE_LINUX.md#95-まとめてアセンブルする) と同じです。3 つのうち 1 つにわざと間違いを入れると、2 つが `OK:`、1 つが `error:` になり、`失敗: 1` と出ます（Git Bash で実験）。

zsh で打つときは、`src` に `.asm` が 1 つもないと、ループに入る前に `zsh: no matches found: src/*.asm` と出て止まります（zsh の標準の決まり）。`sh` で動かすスクリプトの中では、bash と同じく `src/*.asm` の文字そのものが 1 回渡ります。

## 10.6 ROM の全頁

自分の本体から吸い出した ROM を逆アセンブルします。**出力はリポジトリの外の作業用のフォルダに置き、配ったり公開したりしないでください**（[g850dasm の使い方](02_DISASSEMBLER.md#28-rom-を逆アセンブルする)）。

```sh
mkdir -p ~/work/rom
cd ~/work/rom
g850dasm PC-G850.ROM -o out/g850.asm
```

22 頁の ROM で、`out/g850_p00.asm`〜`out/g850_p21.asm` の 22 個ができます（Windows で実験）。`--page 3` で `-o` を省くと、ROM の隣に `PC-G850_p03.asm` ができます。

全部の頁を照合するには、[9.6](09_COMMAND_LINE_LINUX.md#96-rom-の全頁) の `rompages.sh` がそのまま使えます。

```sh
mkdir -p rom_out
sh rompages.sh PC-G850.ROM rom_out
```

macOS の `wc -c` は数の前に空白を付けて出しますが、`$(( ))` の計算は空白を読み飛ばすので、そのままで動きます。`tail -c +N` と `head -c N` は macOS にもあります。手元の ROM（22 頁）で `22 頁、違い 0` と出ました（Git Bash で実験）。

## 10.7 出力を比べる

| 道具 | 打ち方 | 同じとき | 違うとき |
|---|---|---|---|
| `cmp` | `cmp a.bin b.bin` | 何も出ない。終了コード 0 | 最初に違う位置を出す。終了コード 1 |
| `cmp -l` | `cmp -l a.bin b.bin` | 何も出ない | 違う所を全部。位置は 1 から数えた 10 進、値は **8 進** |
| `diff` | `diff a.asm b.asm` | 何も出ない | 違う行を `<`、`>` で出す |
| `shasum -a 256` | `shasum -a 256 a.bin b.bin` | 左の長い値が同じ | 値が違う |
| `xxd` | `xxd a.bin` | − | 16 進と文字を並べて見る |

`sha256sum` は macOS のバージョンによってはないので、`shasum -a 256` を使います。`xxd` は macOS に初めから入っています。

`a1.bin`（`3E 01 C9`）と `a2.bin`（`06 00 C9`）の `cmp -l` は、`1  76   6` と `2   1   0` の 2 行です（Git Bash で実験）。8 進の `76` は `3Eh` です。

Intel HEX の改行は OS のものなので、Mac で作った HEX（LF）と Windows で作った HEX（CR LF）は `cmp` では違うと出ます。中身を比べるときは、両方を `g850dasm` で ASM にしてから `diff` します。そのとき、先頭のコメント（`; Input: …`）の 1 行が入力の形で違うのは正常です。

## 10.8 スクリプトにする

[9.8](09_COMMAND_LINE_LINUX.md#98-スクリプトにする) の `make.sh` がそのまま使えます。先頭が `#!/bin/sh` なので、zsh からでも `sh` で動きます。

```sh
sh make.sh
echo $?
```

`chmod +x make.sh` の後で `./make.sh` と打っても動きます。zsh で書きたいときは、先頭を `#!/bin/zsh` にします。そのときは、当てはまるファイルがないと止まること（10.5）と、変数を `"…"` で囲まなくても空白で割れないことが、`sh` と違います。

| 決まり | 理由 |
|---|---|
| 改行は LF で保存する | CR LF だと `bad interpreter` などで動かない。テキストエディットで書くときは「標準テキスト」にする |
| ファイル名の大文字と小文字をそろえる | macOS では大文字と小文字が違っても動くが、同じスクリプトを Linux で動かすと見つからない |
| `sed -i` を使うなら `sed -i '' …` | macOS の `sed` は `-i` の後ろに、控えのファイルの拡張子（なければ `''`）が要る。Linux の `sed -i …` とは書き方が違う |

## 10.9 zsh と macOS の注意

### アドレスの書き方

`--org` には `100`、`0x100`、`100h` を使います。zsh でも bash と同じく、次の 2 つが危ないです（bash では Git Bash で実験。zsh も `$1` と `&` を同じように読む）。

| 書き方 | 結果 |
|---|---|
| `--org $100` | `$1`（空）と `00` に分かれ、**エラーにならずに `0000h` になる** |
| `--org &H100` | `&` で前のコマンドがバックグラウンドで動き、`Missing value for --org` |
| `--org '$100'`、`--org '&H100'` | `'…'` で囲めば通る |

`OK:` の行の `origin=` がいつも `0100h` になっているかを見る癖をつけます。

### そのほか

| 項目 | 注意 |
|---|---|
| `#` のコメント | zsh の標準の設定では、打ったコマンドの `#` から後ろはコメントにならず、引数として渡る。この文書の例の `#` から後ろは打たない。コメントを使いたいなら `setopt interactivecomments` を `~/.zshrc` に書く |
| `*` と `?` | 当てはまるものがないと `no matches found` で止まる。`?` を含む引数は `'…'` で囲む |
| 大文字と小文字 | ファイル名は区別しない（APFS の標準）。ただし `INCLUDE "G850.INC"` のように書くと、Linux では見つからないので、ファイルと同じに書く |
| `~` | `"~/work"` と `"…"` の中に書くと `~` のまま渡る。`~/work` か `"$HOME/work"` と書く |
| 隔離の属性 | ダウンロードしたファイル（ROM、もらった BIN）にも付くことがある。`g850dasm` で読むだけなら関係ない。実行ファイルについては [7.7](07_INSTALL_MACOS.md#77-困ったとき) |

## 10.10 文字コード

| もの | 文字コード | 注意 |
|---|---|---|
| ソース（`.asm`） | 既定は UTF-8 | Shift-JIS のものは `--encoding shift_jis`（[1.7](01_ASSEMBLER.md#17-文字コード)） |
| リスト、シンボル表、逆アセンブルの出力 | UTF-8 | ターミナルの標準は UTF-8 なので、`cat` でそのまま読める |
| Intel HEX | ASCII。改行は LF | − |
| ソースの改行 | LF でも CR LF でも読める（ソースを読んだ） | − |

Shift-JIS のソースを UTF-8 にするには `iconv` を使います。

```sh
iconv -f SHIFT_JIS -t UTF-8 old.asm > old_utf8.asm
```

テキストエディットでソースを書くときは、「フォーマット」→「標準テキストにする」にし、保存のときの文字コードを「Unicode（UTF-8）」にします。リッチテキスト（`.rtf`）のままだと、アセンブラは読めません。

## 10.11 困ったとき

| 症状、メッセージ | 原因と対処 |
|---|---|
| `zsh: command not found: g850asm` | PATH にない（[10.2](#102-どこからでも打てるようにする)） |
| `zsh: no matches found: src/*.asm` | 当てはまる `.asm` がない。フォルダの名前と今いる場所を見る |
| 引数に `#` や説明の文字が渡ってエラーになる | 例の `#` から後ろまで打った。zsh ではコメントにならない |
| `origin=0000h` になった | `--org $100` と書いた。`--org 100` と書く |
| `Missing value for --org` | `&H100` の `&` をシェルが読んだ。`--org 100` と書く |
| `RAW input requires a start address (--org)` | BIN の逆アセンブルに `--org` がない |
| `... exists and was not written by g850dasm` | 出力が自分のファイルと同じ名前（大文字と小文字だけが違う名前も同じ）。`-o` で別の名前にする |
| `Output would overwrite the input source` | 出力の名前が入力と同じ（大文字と小文字だけが違っても同じ） |
| `Unable to translate bytes [..] at index ..` | ソースが UTF-8 でない。`--encoding shift_jis` か `iconv` |
| `sed: 1: "…": invalid command code` | macOS の `sed -i` に `''` がない。`sed -i '' …` と書く |
| 実行ファイルが「開発元を確認できない」で止まる | [7.7](07_INSTALL_MACOS.md#77-困ったとき) |

ほかは [困ったとき](15_TROUBLESHOOTING.md) にあります。

## まとめ

- PATH には `~/pockecom/pc-g850-tools` を足し（7.3）、`g850asm`、`g850dasm` で打つ。
- 逆アセンブルの出力にはいつも別の名前を `-o` で与え、`cmp` で元と比べる。
- アドレスは `100`、`0x100`、`100h` と書く。`$100` は黙って `0000h` になる。
- zsh では `#` がコメントにならず、当てはまらない `*` は止まる。ファイル名の大文字と小文字は区別されない。
- この章は macOS の上では確かめていない。シェルの部分は Git Bash で試し、zsh と BSD 系のコマンドの違いは決まりから書いた。

## 根拠の印

| 印 | 意味 |
|---|---|
| （Git Bash で実験） | Windows の Git Bash（bash と GNU のコマンド）で、Windows 版の `g850asm` 0.1.0、`g850dasm` 0.1.0 を使って動かした |
| （Windows で実験） | Windows の PowerShell で動かした。ツールの表示は OS によらない |
| ソースを読んだ | `Assembler/`、`DisAssembler/` の C# のソースで確かめた |
| zsh、BSD 系のコマンドの決まり | 試していない。それぞれの標準の動きとして書いた |

## 次に読むもの

- オプションの全部: [g850asm の使い方](01_ASSEMBLER.md)、[g850dasm の使い方](02_DISASSEMBLER.md)
- 作って動かす流れ: [作って動かす流れ](03_WORKFLOW.md)
- Windows、Linux: [8 章](08_COMMAND_LINE_WINDOWS.md)、[9 章](09_COMMAND_LINE_LINUX.md)
