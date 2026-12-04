# 5. インストール（Windows）

この章は、Windows で `g850asm`、`g850dasm`、`G850Disassembler` を使えるようにする手順です。zip を 1 つ取って展開し、PATH に足すだけです。.NET も Git も要りません。上から順に進めてください。

Linux の人は [6 章](06_INSTALL_LINUX.md)、macOS の人は [7 章](07_INSTALL_MACOS.md) を読んでください。ツールのソースを直す人がソースから作る手順は、[設計 5 章](../design/05_BUILD_TEST_RELEASE.md) にあります。

アセンブラと逆アセンブラは、VS Code の拡張機能に入っています。拡張機能を入れれば、ターミナルでも `g850 asm`、`g850 dis` で使えます（[19.2](19_COMMAND_LINE_G850.md#192-打つ準備)）。この章の `g850asm`、`g850dasm` は、VS Code を使わない人だけが入れます。画面版の逆アセンブラ `G850Disassembler` は、この章の zip にだけ入っています。

[目次へ戻る](README.md)

## この章で分かること

- 配布物（zip）の取り方と展開のしかた
- どのフォルダからでも `g850asm`、`g850dasm` と打てるようにする方法（PATH）
- エミュレータの入れ方がどこに書いてあるか
- 新しくする方法と、消す方法

| 節 | 内容 |
|---|---|
| [5.1](#51-始める前に) | 動作環境、PowerShell の開き方 |
| [5.2](#52-取って展開する) | zip を取って `C:\PockeCom\pc-g850-tools` に展開する |
| [5.3](#53-どこからでも打てるようにする) | PATH に足す |
| [5.4](#54-確かめる) | 動くかを確かめる |
| [5.5](#55-エミュレータ) | エミュレータと ROM |
| [5.6](#56-新しくする消す) | 新しくする、消す |
| [5.7](#57-困ったとき) | メッセージと対処 |

## 5.1 始める前に

| 項目 | 必要なもの |
|---|---|
| OS | Windows 10 / 11（64 ビット、x64）。この章は Windows 11 で確かめた |
| ディスク | 約 270 MB（`g850asm.exe` 約 74 MB、`g850dasm.exe` 約 74 MB、`G850Disassembler.exe` 約 116 MB）。どれも .NET を中に持った 1 つのファイルなので大きい |

コマンドは PowerShell に打ちます。スタートボタンを右クリックして「ターミナル」を選び、`PS C:\…>` のような表示（プロンプト）の右に打って `Enter` を押します。プロンプトは打ちません。

## 5.2 取って展開する

PowerShell で次を打ちます。

```powershell
cd $HOME\Downloads
curl.exe -LO https://github.com/litchi-gh/pc-g850_tools/releases/latest/download/pc-g850-tools-win-x64.zip
Unblock-File pc-g850-tools-win-x64.zip
Expand-Archive pc-g850-tools-win-x64.zip -DestinationPath C:\PockeCom
```

| コマンド | 何をするか |
|---|---|
| `cd $HOME\Downloads` | 「ダウンロード」のフォルダへ移る |
| `curl.exe -LO アドレス` | 最新のリリースの zip を、今のフォルダに取る |
| `Unblock-File …zip` | インターネットから取った印を消す。消さないと、動かすときに「Windows によって PC が保護されました」と止められる |
| `Expand-Archive …zip -DestinationPath C:\PockeCom` | zip を `C:\PockeCom` に展開する。`C:\PockeCom` がなければ作る |

ブラウザで取るときは、[Releases](https://github.com/litchi-gh/pc-g850_tools/releases) の最新のリリースから `pc-g850-tools-win-x64.zip` を「ダウンロード」のフォルダに取り、`Unblock-File` から打ちます。

`C:\PockeCom\pc-g850-tools` ができ、中に次のものが入ります（実験、2026-12-05）。

| 中身 | 内容 |
|---|---|
| `g850asm.exe` | アセンブラ（[1 章](01_ASSEMBLER.md)） |
| `g850dasm.exe` | 逆アセンブラ（[2 章](02_DISASSEMBLER.md)） |
| `G850Disassembler.exe` | 画面で使う逆アセンブラ。ダブルクリックで開く（[2.9](02_DISASSEMBLER.md#29-画面版-g850disassembler)） |
| `include\` | INCLUDE ファイル 18 個（ROM の番地の名前の `g850.inc`、ゲーム用のルーチンの `game.inc` など。[INCLUDE ファイル](26_INCLUDE_FILES.md)）。`-I C:\PockeCom\pc-g850-tools\include` で使う |
| `examples\sum.asm` | 試しのソース |
| `README.txt` | 使い方の要点 |
| `LICENSE`、`third_party\dotnet\` | このツールのライセンス（MIT）と、中に含む .NET のライセンス |

## 5.3 どこからでも打てるようにする

`C:\PockeCom\pc-g850-tools` を **PATH**（Windows がコマンドを探すフォルダの一覧）に足します。足すと、どのフォルダにいても `g850asm` だけで動きます。この文書のほかの章のコマンドも、この設定をしてある前提で書いています。

1. スタートメニューで「環境変数」と打ち、「環境変数を編集」を開きます。
2. 上の段（ユーザー環境変数）の `Path` を選び、「編集」を押します。
3. 「新規」を押して `C:\PockeCom\pc-g850-tools` と打ちます。
4. 「OK」で閉じ、**ターミナルを開き直します**。開いていたターミナルには、新しい PATH が届きません。

## 5.4 確かめる

開き直したターミナルで、どのフォルダからでもよいので次を打ちます。

```powershell
g850asm --version
g850dasm --version
g850asm C:\PockeCom\pc-g850-tools\examples\sum.asm
```

| コマンド | 正しいとき（実験、2026-12-05） |
|---|---|
| 1 行目 | `g850asm 0.1.0 (Z80)` |
| 2 行目 | `g850dasm 0.1.0 (Z80)` |
| 3 行目 | `OK: 11 bytes, origin=0100h -> C:\PockeCom\pc-g850-tools\examples\sum.bin` |

3 つとも出れば、入れ終わりです。次は [8.4](08_COMMAND_LINE_WINDOWS.md#84-1-本を作って確かめる) で、プログラムを書いてアセンブルします。

## 5.5 エミュレータ

PC-G850 エミュレータは別に配っています。入れ方はエミュレータのマニュアルの 1 章（Windows）に、ROM の置き場所は 2 章（ROM）にあります。インストーラーと zip があり、どちらも .NET を中に持っているので、ほかに入れるものはありません。**ROM はツールにもエミュレータにも入っていません。** 自分の本体から吸い出したものを使います。

エミュレータで動かさず、実機で動かすだけなら、入れなくてかまいません（[実機へ送る](11_TRANSFER.md)）。

## 5.6 新しくする、消す

新しくするときは、古いフォルダを消してから、5.2 と同じように取って展開します（`curl.exe -LO` は前に取った zip に上書きします）。PATH は同じフォルダなので、そのままで新しいものが動きます。

```powershell
cd $HOME\Downloads
Remove-Item -Recurse -Force C:\PockeCom\pc-g850-tools
curl.exe -LO https://github.com/litchi-gh/pc-g850_tools/releases/latest/download/pc-g850-tools-win-x64.zip
Unblock-File pc-g850-tools-win-x64.zip
Expand-Archive pc-g850-tools-win-x64.zip -DestinationPath C:\PockeCom
```

`Remove-Item -Recurse -Force フォルダ` は、フォルダを中身ごと消すコマンドです。画面版の逆アセンブラを開いたままだと消せないので、閉じてから打ちます。

消すときは、`C:\PockeCom\pc-g850-tools` を消し、5.3 で足した PATH の行を消します。

## 5.7 困ったとき

| 症状、メッセージ | 原因と対処 |
|---|---|
| `g850asm` が認識されない | PATH に入っていないか、ターミナルを開き直していない（[5.3](#53-どこからでも打てるようにする)） |
| 「Windows によって PC が保護されました」 | `Unblock-File` をせずに展開した。「詳細情報」→「実行」で動く。展開し直すときは、先に `Unblock-File` を打つ |
| `Expand-Archive` で「既に存在します」 | 前の版が残っている。5.6 のように、古いフォルダを消してから展開する |
| `File not found: g850.inc` | `-I` で `include` のフォルダを教えていない。`-I C:\PockeCom\pc-g850-tools\include` を付ける |

ほかは [困ったとき](15_TROUBLESHOOTING.md) にあります。

## まとめ

- `pc-g850-tools-win-x64.zip` を取り、`Unblock-File` してから `C:\PockeCom` に展開する。
- `C:\PockeCom\pc-g850-tools` を PATH に足し、ターミナルを開き直す。
- エミュレータは別に入れる（エミュレータのマニュアルの 1 章と 2 章）。ROM は自分の本体のものを使う。

## 根拠の印

| 印 | 意味 |
|---|---|
| （実験） | この章を書いた Windows 11 の PC で、配布物を展開して打って確かめた |

## 次に読むもの

- VS Code で作って動かす: [クイックスタート](04_QUICKSTART.md)
- コマンドの例: [Windows のコマンド](08_COMMAND_LINE_WINDOWS.md)
- オプションの全部: [g850asm の使い方](01_ASSEMBLER.md)、[g850dasm の使い方](02_DISASSEMBLER.md)
