# 4. クイックスタート（macOS）

この章は、ツールを初めて使う人が、macOS でキャラクタの動くゲームを自分の手で動かすまでの道のりです。プログラムを書いた経験も、機械語の知識も要りません。最後に、同じプログラムを実機へ送る手順も見ます。

Windows の人は[こちら](04_QUICKSTART_WINDOWS.md)、Linux の人は[こちら](04_QUICKSTART_LINUX.md)を読んでください。

> [!IMPORTANT]
> **この章の手順は、Mac ではまだ確かめていません。** VS Code の拡張機能と PC-G850 エミュレータの手順は、Linux（Ubuntu 26.04）で確かめたもの（[Linux 版](04_QUICKSTART_LINUX.md)）を、macOS の操作に置き換えて書きました。エミュレータの macOS 版も、Mac では確かめていません（エミュレータのマニュアルの 1 章）。

[目次へ戻る](README.md)

macOS ではプログラムと絵を VS Code で作り、動かすのはエミュレータのコマンド `pokecom-g850` で行います。VS Code の `F5`（実行、デバッグ）は Windows 専用です。

## 4.1 用意するもの

| もの | 用途 |
|---|---|
| Mac | Apple シリコンか Intel |
| [VS Code](https://code.visualstudio.com/) | エディタ |
| 拡張機能「PC-G850 開発ツール」 | VS Code の Marketplace から入れる（発行者 `litchi-gh`） |
| PC-G850 エミュレータ | macOS 版。端末のコマンド `pokecom-g850` が付いている |
| 自分の ROM | 自分の本体から吸い出したもの。ツールにもエミュレータにも入っていない |

実機で動かすには、11 ピンの端子につなぐケーブルも使います（[実機へ送る](11_TRANSFER.md)）。

## 4.2 VS Code と拡張機能を入れる

1. [VS Code](https://code.visualstudio.com/) のページから macOS 版を取り、「アプリケーション」フォルダへ移します。
2. VS Code を開き、`Cmd+Shift+P` で「シェル コマンド: PATH 内に 'code' コマンドをインストールします」を実行します。「ターミナル」で `code` と打てるようになります。
3. 「ターミナル」（「アプリケーション」→「ユーティリティ」）で次を打ちます。

   ```sh
   code --install-extension litchi-gh.pc-g850-devtools
   ```

   `code --install-extension 名前` は、Marketplace からその名前の拡張機能を取って VS Code に入れるコマンドです。`successfully installed` と出れば入りました。

拡張機能は Visual Studio Marketplace から入ります。VS Code の画面で入れるときは、拡張機能の画面（`Cmd+Shift+X`）の検索欄に「PC-G850」と打ち、「PC-G850 開発ツール」（発行者 `litchi-gh`）の「インストール」を押します。

インターネットにつながらない PC や、前の版を使うときは、[Releases](https://github.com/litchi-gh/pc-g850_tools/releases) から `pc-g850-devtools-<版>.vsix` を取り、`code --install-extension pc-g850-devtools-<版>.vsix` と打つか、拡張機能の画面の「…」→「VSIX からのインストール…」でそのファイルを選びます。`<版>` は `0.1.0` のような版の番号です。Cursor、VSCodium など、VS Code から作られたエディタの多くは Open VSX から拡張機能を取ります。拡張機能の画面で「PC-G850」を探して入れます。

VS Code の表示言語が英語のときは、拡張機能の画面（`Cmd+Shift+X`）で `Japanese` を探し、「Japanese Language Pack」を入れます。

## 4.3 エミュレータを入れる

エミュレータのマニュアルの 1 章（macOS）の「入れかた」のとおりに入れ、自分の ROM を `rom` フォルダに置きます（2 章）。入れ終わったら、新しいターミナルを開いて次を打ちます。

```sh
pokecom-g850 version
pokecom-g850 roms
```

1 行目でエミュレータのコマンドの版が、2 行目で見つかった ROM の場所が出れば準備完了です。

## 4.4 プログラムを作る

1. 空のフォルダを作って、VS Code で開きます。

   ```sh
   mkdir ~/mygame
   code ~/mygame
   ```

   1 行目でフォルダを作り、2 行目でそのフォルダを VS Code で開きます。「このフォルダーの作成者を信頼しますか」と聞かれたら「はい」を押します。

2. エクスプローラーの空いた所を右クリック（`control` を押しながらクリック）し、「PC-G850」→「新しいプログラムを作成」を選びます。
3. テンプレートの一覧から「キャラクタを動かすゲーム」を選びます。
4. 名前に `mygame` と入れて `return` を押します。

`mygame.asm`（プログラム）、`mygame.lcd`（背景の絵）、`mygamep.spr`（顔）、`mygames.spr`（星）の 4 つのファイルができ、`mygame.asm` が開きます。画面は [Linux 版の 4.4](04_QUICKSTART_LINUX.md#44-プログラムを作る) と同じ並びです。

## 4.5 動かす

1. 右上の実行ボタンの「∨」から「BIN を作成」を選びます。`mygame.bin` と `mygame.ihx`（Intel HEX）ができます。
2. VS Code のメニューの「ターミナル」→「新しいターミナル」を選び、次を打ちます。

   ```sh
   pokecom-g850 run mygame.ihx --call 100 --seconds 2 --png screen.png
   ```

   機械語をエミュレータに書き込み、`0100h` を `CALL` して 2 秒動かし、終わったときの画面を `screen.png` にします。各部分の意味、出力の読み方、キーを押して動かす `play.txt` は [Linux 版の 4.5](04_QUICKSTART_LINUX.md#45-動かす) と同じです。

`screen.png` はエクスプローラーでクリックすると絵で見られます。

## 4.6 絵を描き直す、プログラムを直す

1. `mygamep.spr` をクリックし、マウスで点を打って好きな絵にして、`Cmd+S` で保存します。
2. `mygame.asm` の `STEP    EQU     2` の `2` を `4` に変えて保存すると、1 コマに動く量が 2 倍になります。
3. どちらも、「BIN を作成」を選んでから 4.5 のコマンドを打ち直すと、結果に出ます。

描き方は[ドットエディタ](22_DOT_EDITOR.md)にあります。

## 4.7 実機で動かす

本体で `MON`、`USER0BCA`、`R` と打って `mygame.ihx` をケーブルで受け、`BASIC` キーで戻って `CALL &H100` と打ちます。表と説明は [Linux 版の 4.8](04_QUICKSTART_LINUX.md#48-実機で動かす) にあります。送り受けのアプリ `G850Transfer` は Windows 専用なので、Mac からは通信のソフトで送ります（[実機へ送る](11_TRANSFER.md#114-intel-hex-をモニタの-r-で受ける)）。

## 4.8 BASIC から始める

フォルダに `hello.bas` というファイルを作り、次のプログラムを書いて保存します。

```basic
10 CLS
20 FOR I=1 TO 5
30 PRINT "SUM";I,I*(I+1)/2
40 NEXT I
50 END
```

ターミナルで次を打つと、エミュレータにプログラムを入れて `RUN` し、終わったときの画面を表示します。

```sh
pokecom-g850 run hello.bas
```

くわしくは [BASIC](23_BASIC.md) にあります。

## 4.9 コマンドだけで作る

VS Code を使わずに、ターミナルのコマンドだけでも作れます。アセンブラ `g850asm` と逆アセンブラ `g850dasm` を [7 章](07_INSTALL_MACOS.md) のとおりに入れ、[10.4 1 本を作って確かめる](10_COMMAND_LINE_MACOS.md#104-1-本を作って確かめる)へ進みます。

## 4.10 うまくいかないとき

| 症状 | 見るところ |
|---|---|
| `code` が見つからない | 4.2 の 2 の「シェル コマンド」を実行したか。ターミナルを開き直したか |
| 「新しいプログラムを作成」が出ない | 拡張機能が入っているか（`code --list-extensions` に `litchi-gh.pc-g850-devtools` があるか）。フォルダを開いているか |
| `F5` を押しても動かない | `F5` は Windows 専用。「BIN を作成」と `pokecom-g850` を使う |
| `pokecom-g850` が見つからない、開けない | エミュレータのマニュアルの 1 章（macOS）を見る |
| メッセージが英語 | コマンドの後ろに `--lang ja` を付ける |
| `mygame.ihx` がない | 「BIN を作成」を選んだか |

ほかは [VS Code 拡張の困ったとき](17_VSCODE_EXTENSION.md#1710-困ったとき)と[困ったとき](15_TROUBLESHOOTING.md)にあります。

## 次に読むもの

- 機械語を覚える: [Z80 アセンブラ講座](../course/README.md)
- このゲームを自分のものにする: [ゲームを作る](28_GAME.md)
- コマンドをもっと使う: [macOS のコマンド](10_COMMAND_LINE_MACOS.md)
