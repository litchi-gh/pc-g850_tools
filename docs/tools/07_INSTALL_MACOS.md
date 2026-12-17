# 7. インストール（macOS）

この章は、macOS で `g850asm` と `g850dasm` を使えるようにする手順です。tar.gz を 1 つ取って展開し、どこからでも打てるようにするだけです。.NET も Git も要りません。上から順に進めてください。

**この章の手順は、Mac では確かめていません。** 配布物は Windows で macOS 向けに作ったもので、同じ作り方の Linux の版が動くことから、こうなるはずだと考えて書きました。うまくいかなかったときは、その旨を知らせてもらえると助かります。

Windows の人は [5 章](05_INSTALL_WINDOWS.md)、Linux の人は [6 章](06_INSTALL_LINUX.md) を読んでください。ツールのソースを直す人がソースから作る手順は、[設計 5 章](../design/05_BUILD_TEST_RELEASE.md) にあります。

アセンブラと逆アセンブラは、VS Code の拡張機能に入っています。拡張機能を入れれば、ターミナルでも `g850 asm`、`g850 dis` で使えます（Node.js が要ります。[19.2](19_COMMAND_LINE_G850.md#192-打つ準備)）。この章の `g850asm`、`g850dasm` は、VS Code を使わない人だけが入れます。

[目次へ戻る](README.md)

## この章で分かること

- 配布物（tar.gz）の選び方と展開のしかた
- 署名していないプログラムを動かすための 2 行
- どのフォルダからでも `g850asm`、`g850dasm` と打てるようにする方法（`~/.zshrc`）
- 新しくする方法と、消す方法

| 節 | 内容 |
|---|---|
| [7.1](#71-始める前に) | 動作環境、使えるもの |
| [7.2](#72-取って展開する) | tar.gz を取って `~/pockecom/pc-g850-tools` に展開し、動かせるようにする |
| [7.3](#73-どこからでも打てるようにする) | PATH に足す |
| [7.4](#74-確かめる) | 動くかを確かめる |
| [7.5](#75-エミュレータ) | エミュレータについて |
| [7.6](#76-新しくする消す) | 新しくする、消す |
| [7.7](#77-困ったとき) | メッセージと対処 |

## 7.1 始める前に

| 項目 | 必要なもの |
|---|---|
| CPU | Apple シリコン（`uname -m` が `arm64`）か Intel（`uname -m` が `x86_64`） |
| macOS | .NET 10 が動く版。.NET そのものは入れなくてよい |
| ディスク | 約 150 MB（`g850asm` と `g850dasm` が約 74 MB ずつ） |

| もの | macOS |
|---|---|
| `g850asm`、`g850dasm`（コマンド） | 使える |
| `G850Disassembler`（画面版の逆アセンブラ） | ない。Windows Forms で作っているので Windows だけ |
| PC-G850 エミュレータ | Mac ではまだ確かめていない（[7.5](#75-エミュレータ)） |

コマンドはターミナル（「アプリケーション」→「ユーティリティ」→「ターミナル」）に打ちます。枠の中の `<種類>` は下の表の `osx-arm64` か `osx-x64` に読み替えます。

## 7.2 取って展開する

自分の Mac に合う種類を選びます。

| Mac | 種類 |
|---|---|
| Apple シリコン（`uname -m` が `arm64`） | `osx-arm64` |
| Intel（`uname -m` が `x86_64`） | `osx-x64` |

次を打ちます。

```sh
mkdir -p ~/pockecom
cd ~/pockecom
curl -LO https://github.com/litchi-gh/pc-g850_tools/releases/latest/download/pc-g850-tools-<種類>.tar.gz
tar -xzf pc-g850-tools-<種類>.tar.gz
cd pc-g850-tools
xattr -dr com.apple.quarantine .
codesign --force --sign - g850asm g850dasm
```

| コマンド | 何をするか |
|---|---|
| `mkdir -p ~/pockecom` | 置き場所のフォルダを作る。`-p` は、既にあってもエラーにしない |
| `cd ~/pockecom` | そのフォルダへ移る |
| `curl -LO アドレス` | 最新のリリースの tar.gz を、今のフォルダに取る |
| `tar -xzf ファイル` | tar.gz を今のフォルダに展開する。`~/pockecom/pc-g850-tools` ができる |
| `cd pc-g850-tools` | できたフォルダに入る |
| `xattr -dr com.apple.quarantine .` | インターネットから取った印を、フォルダの中のファイル全部から消す。消さないと、開発元を確かめられないと言って止められる |
| `codesign --force --sign - g850asm g850dasm` | この Mac の中だけで通る署名を付ける。Apple シリコンの Mac は、署名のないプログラムを動かさない |

ブラウザで取るときは、[Releases](https://github.com/litchi-gh/pc-g850_tools/releases) の最新のリリースから `pc-g850-tools-<種類>.tar.gz` を取り、`~/pockecom` に移してから `tar` の行から打ちます。

中には `g850asm`、`g850dasm`、`include/`（INCLUDE ファイル 18 個。[INCLUDE ファイル](26_INCLUDE_FILES.md)）、`examples/sum.asm`、`README.txt`、ライセンス（`LICENSE`、`third_party/dotnet/`）が入ります。

## 7.3 どこからでも打てるようにする

`~/pockecom/pc-g850-tools` を PATH（コマンドを探すフォルダの一覧）に足します。この文書のほかの章のコマンドも、この設定をしてある前提で書いています。

```sh
echo 'export PATH="$PATH:$HOME/pockecom/pc-g850-tools"' >> ~/.zshrc
source ~/.zshrc
```

| コマンド | 何をするか |
|---|---|
| `echo '…' >> ~/.zshrc` | ターミナルを開いたときに読まれる `~/.zshrc` の最後に 1 行足す。**何度も打つと、その数だけ行が増える** |
| `source ~/.zshrc` | 今のターミナルで読み直す |

## 7.4 確かめる

```sh
g850asm --version
g850dasm --version
g850asm ~/pockecom/pc-g850-tools/examples/sum.asm
```

| コマンド | 正しいとき（Windows と Linux での結果。Mac でも同じになるはず） |
|---|---|
| 1 行目 | `g850asm 0.1.1 (Z80)` |
| 2 行目 | `g850dasm 0.1.1 (Z80)` |
| 3 行目 | `OK: 11 bytes, origin=0100h -> /Users/…/pockecom/pc-g850-tools/examples/sum.bin` |

3 つとも出れば、入れ終わりです。

## 7.5 エミュレータ

PC-G850 エミュレータの macOS 版は、0.2.0 ではコマンドラインの `pokecom-g850` だけです（ウィンドウのあるものはありません）。GitHub の Mac で作って起動を確かめたもので、Mac の実機ではまだ確かめていません（エミュレータの README）。入れ方はエミュレータのマニュアルの 1 章（macOS）にあります。作った BIN は、`pokecom-g850` で動かすか、Windows か Ubuntu の PC に持っていってウィンドウのあるエミュレータで動かすか、実機に送ります（[実機へ送る](11_TRANSFER.md)）。ROM を逆アセンブルするだけなら、エミュレータは要りません（[10.6](10_COMMAND_LINE_MACOS.md#106-rom-の全頁)）。

## 7.6 新しくする、消す

新しくするときは、古いフォルダを消してから、7.2 と同じように取って展開し、2 行を打ちます（`curl -LO` は前に取った tar.gz に上書きします）。PATH は同じフォルダなので、そのままで新しいものが動きます。

```sh
cd ~/pockecom
rm -rf pc-g850-tools
curl -LO https://github.com/litchi-gh/pc-g850_tools/releases/latest/download/pc-g850-tools-<種類>.tar.gz
tar -xzf pc-g850-tools-<種類>.tar.gz
cd pc-g850-tools
xattr -dr com.apple.quarantine .
codesign --force --sign - g850asm g850dasm
```

消すときは、`~/pockecom/pc-g850-tools` を消し、`~/.zshrc` に足した行を消します。

## 7.7 困ったとき

| 症状、メッセージ | 原因と対処 |
|---|---|
| 「開発元を確認できない」「壊れている」と出て動かない | インターネットから取った印が残っている。7.2 の `xattr` の行を打つ |
| `zsh: killed` で止まる | Apple シリコンで、署名のないまま動かした。7.2 の `codesign` の行を打つ |
| `g850asm: command not found` | PATH にない（[7.3](#73-どこからでも打てるようにする)） |
| `File not found: g850.inc` | `-I` で `include` のフォルダを教えていない。`-I ~/pockecom/pc-g850-tools/include` を付ける |
| `Output would overwrite the input source`、`Output, listing and symbols must have different paths` | 出力が入力やほかの出力と同じ名前。macOS の標準のファイルシステムは大文字と小文字を区別しないので、`g850asm` も `a.lst` と `A.LST` を同じファイルとして比べる（ソースを読んだ） |

ほかは [困ったとき](15_TROUBLESHOOTING.md) にあります。

## まとめ

- `uname -m` に合う tar.gz を取り、`~/pockecom` に展開して、`xattr` と `codesign` の 2 行を打つ。
- `~/.zshrc` に PATH の行を足す。
- 画面版の逆アセンブラはない。エミュレータの macOS 版は Mac では確かめていない。
- この章の手順は Mac では確かめていない。

## 根拠の印

| 印 | 意味 |
|---|---|
| Windows と Linux での結果 | 同じ作り方の配布物を Windows と WSL の Ubuntu で動かした結果。OS によらない部分だけを載せた |
| ソースを読んだ | `Program.cs` などを読んで確かめた |
| （エミュレータの README） | `Emulator/README.md` に書いてある |

## 次に読むもの

- VS Code で作って動かす: [クイックスタート](04_QUICKSTART.md)
- コマンドの例: [macOS のコマンド](10_COMMAND_LINE_MACOS.md)
- オプションの全部: [g850asm の使い方](01_ASSEMBLER.md)、[g850dasm の使い方](02_DISASSEMBLER.md)
