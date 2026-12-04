# 6. インストール（Linux）

この章は、Linux で `g850asm` と `g850dasm` を使えるようにする手順です。tar.gz を 1 つ取って展開し、どこからでも打てるようにするだけです。.NET も Git も要りません。上から順に進めてください。

Windows の人は [5 章](05_INSTALL_WINDOWS.md)、macOS の人は [7 章](07_INSTALL_MACOS.md) を読んでください。ツールのソースを直す人がソースから作る手順は、[設計 5 章](../design/05_BUILD_TEST_RELEASE.md) にあります。

アセンブラと逆アセンブラは、VS Code の拡張機能に入っています。拡張機能を入れれば、ターミナルでも `g850 asm`、`g850 dis` で使えます（Node.js が要ります。[19.2](19_COMMAND_LINE_G850.md#192-打つ準備)）。この章の `g850asm`、`g850dasm` は、VS Code を使わない人だけが入れます。

[目次へ戻る](README.md)

## この章で分かること

- 配布物（tar.gz）の選び方と展開のしかた
- どのフォルダからでも `g850asm`、`g850dasm` と打てるようにする方法
- エミュレータの入れ方がどこに書いてあるか
- 新しくする方法と、消す方法

| 節 | 内容 |
|---|---|
| [6.1](#61-始める前に) | 動作環境、使えるもの |
| [6.2](#62-取って展開する) | tar.gz を取って `~/pockecom/pc-g850-tools` に展開する |
| [6.3](#63-どこからでも打てるようにする) | `~/.local/bin` にリンクを置く |
| [6.4](#64-確かめる) | 動くかを確かめる |
| [6.5](#65-エミュレータ) | エミュレータと ROM |
| [6.6](#66-新しくする消す) | 新しくする、消す |
| [6.7](#67-困ったとき) | メッセージと対処 |

## 6.1 始める前に

| 項目 | 必要なもの |
|---|---|
| CPU | x64（`uname -m` が `x86_64`）か arm64（`uname -m` が `aarch64`） |
| ディストリビューション | .NET 10 が動くもの（Ubuntu、Debian、Fedora など）。.NET そのものは入れなくてよい |
| ディスク | 約 150 MB（`g850asm` と `g850dasm` が約 74 MB ずつ） |

`g850asm` と `g850dasm` は、国際化の部品（ICU）に頼らない設定（`InvariantGlobalization`）で作ってあります（ソースを読んだ）。ICU のライブラリを入れなくても動きます。Shift-JIS のソースを読む `--encoding shift_jis` も使えます。

| もの | Linux |
|---|---|
| `g850asm`、`g850dasm`（コマンド） | 使える |
| `G850Disassembler`（画面版の逆アセンブラ） | ない。Windows Forms で作っているので Windows だけ |
| PC-G850 エミュレータ | Ubuntu 24.04 以降（x86-64）の版がある（[6.5](#65-エミュレータ)） |

コマンドは端末に打ちます。枠の中の `<種類>` は下の表の `linux-x64` か `linux-arm64` に読み替えます。

## 6.2 取って展開する

自分の PC に合う種類を選びます。

| PC | 種類 |
|---|---|
| x64（`uname -m` が `x86_64`） | `linux-x64` |
| arm64（`uname -m` が `aarch64`） | `linux-arm64` |

次を打ちます。

```sh
mkdir -p ~/pockecom
cd ~/pockecom
wget https://github.com/litchi-gh/pc-g850_tools/releases/latest/download/pc-g850-tools-<種類>.tar.gz
tar -xzf pc-g850-tools-<種類>.tar.gz
```

| コマンド | 何をするか |
|---|---|
| `mkdir -p ~/pockecom` | 置き場所のフォルダを作る。`-p` は、既にあってもエラーにしない |
| `cd ~/pockecom` | そのフォルダへ移る |
| `wget アドレス` | 最新のリリースの tar.gz を、今のフォルダに取る |
| `tar -xzf ファイル` | tar.gz を今のフォルダに展開する |

ブラウザで取るときは、[Releases](https://github.com/litchi-gh/pc-g850_tools/releases) の最新のリリースから `pc-g850-tools-<種類>.tar.gz` を取り、`~/pockecom` に移してから `tar` の行を打ちます。

`~/pockecom/pc-g850-tools` ができ、中に `g850asm`、`g850dasm`、`include/`（INCLUDE ファイル 18 個。[INCLUDE ファイル](26_INCLUDE_FILES.md)）、`examples/sum.asm`、`README.txt`、ライセンス（`LICENSE`、`third_party/dotnet/`）が入ります。`g850asm` と `g850dasm` には、実行してよい印が付いたまま展開されます（実験、2026-12-05）。

## 6.3 どこからでも打てるようにする

`~/.local/bin` に、2 つのコマンドを指すリンクを置きます。この文書のほかの章のコマンドも、この設定をしてある前提で書いています。

```sh
mkdir -p ~/.local/bin
ln -sf ~/pockecom/pc-g850-tools/g850asm ~/.local/bin/g850asm
ln -sf ~/pockecom/pc-g850-tools/g850dasm ~/.local/bin/g850dasm
```

| コマンド | 何をするか |
|---|---|
| `mkdir -p ~/.local/bin` | 自分用のコマンドを置くフォルダを作る。Ubuntu などでは、ログインし直すと PATH（コマンドを探すフォルダの一覧）に入る |
| `ln -sf 元 先` | 元のファイルを指すリンクを置く。`-f` は前のリンクを置き換える |

ログインし直します（新しい端末を開くだけでは、PATH に入らないことがあります）。

## 6.4 確かめる

```sh
g850asm --version
g850dasm --version
g850asm ~/pockecom/pc-g850-tools/examples/sum.asm
```

| コマンド | 正しいとき（x64 の版を WSL の Ubuntu で確かめた。実験、2026-12-05） |
|---|---|
| 1 行目 | `g850asm 0.1.0 (Z80)` |
| 2 行目 | `g850dasm 0.1.0 (Z80)` |
| 3 行目 | `OK: 11 bytes, origin=0100h -> /home/…/pockecom/pc-g850-tools/examples/sum.bin` |

3 つとも出れば、入れ終わりです。arm64 の版は試していません。

`g850asm: command not found` と出たときは、`~/.local/bin` が PATH にありません。`echo 'export PATH="$PATH:$HOME/.local/bin"' >> ~/.bashrc` を 1 回だけ打って、端末を開き直します（何度も打つと、その数だけ行が増えます）。

## 6.5 エミュレータ

PC-G850 エミュレータは別に配っています。Ubuntu 24.04 以降（x86-64）の版があり、入れ方はエミュレータのマニュアルの 1 章（Linux）に、ROM の置き場所は 2 章（ROM）にあります（エミュレータの README）。**ROM はツールにもエミュレータにも入っていません。** 自分の本体から吸い出したものを使います。

ほかの Linux や arm64 では、作った BIN を、エミュレータのある Windows か Ubuntu の PC に持っていって動かすか、実機に送ります（[実機へ送る](11_TRANSFER.md)）。ROM を逆アセンブルするだけなら、エミュレータは要りません（[9.6](09_COMMAND_LINE_LINUX.md#96-rom-の全頁)）。

## 6.6 新しくする、消す

新しくするときは、古いフォルダと前に取った tar.gz を消してから、6.2 と同じように取って展開します。リンク（6.3）は同じ場所を指すので、そのままで新しいものが動きます。

```sh
cd ~/pockecom
rm -rf pc-g850-tools pc-g850-tools-<種類>.tar.gz
wget https://github.com/litchi-gh/pc-g850_tools/releases/latest/download/pc-g850-tools-<種類>.tar.gz
tar -xzf pc-g850-tools-<種類>.tar.gz
```

`wget` は同じ名前のファイルがあると別の名前（`.1` を付けたもの）で取るので、前の tar.gz も消します。

消すときは、`~/pockecom/pc-g850-tools` と、`~/.local/bin/g850asm`、`~/.local/bin/g850dasm` を消します。6.4 で `~/.bashrc` に行を足したときは、その行も消します。

## 6.7 困ったとき

| 症状、メッセージ | 原因と対処 |
|---|---|
| `g850asm: command not found` | `~/.local/bin` が PATH にない。またはログインし直していない（[6.4](#64-確かめる)） |
| `cannot execute binary file: Exec format error` | CPU に合わない種類を取った。`uname -m` を見て取り直す |
| `File not found: G850.INC` | Linux はファイル名の大文字と小文字を区別する。`INCLUDE "g850.inc"` と、ファイルと同じに書く |
| `File not found: g850.inc` | `-I` で `include` のフォルダを教えていない。`-I ~/pockecom/pc-g850-tools/include` を付ける |
| 前の版が動く | 別の場所のものが先に見つかっている。`command -v g850asm` で場所を見る |

ほかは [困ったとき](15_TROUBLESHOOTING.md) にあります。

## まとめ

- `uname -m` に合う tar.gz を取り、`~/pockecom` に展開する。
- `~/.local/bin` にリンクを置き、ログインし直す。
- エミュレータは Ubuntu（x86-64）の版を別に入れる（エミュレータのマニュアルの 1 章と 2 章）。画面版の逆アセンブラはない。

## 根拠の印

| 印 | 意味 |
|---|---|
| （実験） | x64 の配布物を WSL の Ubuntu で展開して打って確かめた |
| ソースを読んだ | `.csproj` を読んで確かめた |
| （エミュレータの README） | `Emulator/README.md` に書いてある |

## 次に読むもの

- VS Code で作って動かす: [クイックスタート](04_QUICKSTART.md)
- コマンドの例: [Linux のコマンド](09_COMMAND_LINE_LINUX.md)
- オプションの全部: [g850asm の使い方](01_ASSEMBLER.md)、[g850dasm の使い方](02_DISASSEMBLER.md)
