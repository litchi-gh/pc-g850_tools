# 4. クイックスタート（Linux）

この章は、ツールを初めて使う人が、Linux でキャラクタの動くゲームを自分の手で動かすまでの道のりです。プログラムを書いた経験も、機械語の知識も要りません。順に進めると、30 分ほどで、エミュレータの中で顔が動き、星を取ると点が増えるところまで行けます。最後に、同じプログラムを実機へ送る手順も見ます。

くわしい説明はあとの章に回し、ここでは「動いた」を先に味わいます。Windows の人は[こちら](04_QUICKSTART_WINDOWS.md)、macOS の人は[こちら](04_QUICKSTART_MACOS.md)を読んでください。

この章の画面と結果は、2026-12-05 に Ubuntu 26.04（x86-64 の仮想マシン）で、拡張機能 0.1.0 と PC-G850 エミュレータ 0.1.0、PC-G850VS の ROM を使って確かめたものです（実験）。

[目次へ戻る](README.md)

Linux ではプログラムと絵を VS Code で作り、動かすのはエミュレータのコマンド `pokecom-g850` で行います。VS Code の `F5`（実行、デバッグ）は Windows 専用です。

## 4.1 用意するもの

| もの | 用途 |
|---|---|
| Ubuntu 24.04 以降（x86-64）の PC | エミュレータが動く Linux。この章の手順は Ubuntu 26.04 で確かめたもの |
| [VS Code](https://code.visualstudio.com/) | エディタ |
| 拡張機能「PC-G850 開発ツール」 | VS Code の Marketplace から入れる（発行者 `litchi-gh`） |
| PC-G850 エミュレータ | Linux 版。端末のコマンド `pokecom-g850` が付いている |
| 自分の ROM | 自分の本体から吸い出したもの。ツールにもエミュレータにも入っていない |

実機で動かすには、11 ピンの端子につなぐケーブルも使います（[実機へ送る](11_TRANSFER.md)）。

## 4.2 VS Code と拡張機能を入れる

1. [VS Code](https://code.visualstudio.com/) のページから `.deb` を取り、端末（Ubuntu なら `Ctrl+Alt+T`）でダウンロードのフォルダに移って入れます。

   ```sh
   cd ~/ダウンロード
   sudo apt install ./code_*.deb
   ```

   `sudo apt install ./ファイル` は、手元の `.deb` を入れるコマンドです。管理者のパスワードを聞かれます。英語の Ubuntu ではフォルダの名前が `~/Downloads` です。

2. 同じ端末で次を打ちます。

   ```sh
   code --install-extension litchi-gh.pc-g850-devtools
   ```

   `code --install-extension 名前` は、Marketplace からその名前の拡張機能を取って VS Code に入れるコマンドです。`successfully installed` と出れば入りました。

拡張機能は Visual Studio Marketplace から入ります。VS Code の画面で入れるときは、拡張機能の画面（`Ctrl+Shift+X`）の検索欄に「PC-G850」と打ち、「PC-G850 開発ツール」（発行者 `litchi-gh`）の「インストール」を押します。

インターネットにつながらない PC や、前の版を使うときは、[Releases](https://github.com/litchi-gh/pc-g850_tools/releases) から `pc-g850-devtools-<版>.vsix` を取り、`code --install-extension pc-g850-devtools-<版>.vsix` と打つか、拡張機能の画面の「…」→「VSIX からのインストール…」でそのファイルを選びます。`<版>` は `0.1.0` のような版の番号です。Cursor、VSCodium など、VS Code から作られたエディタの多くは Open VSX から拡張機能を取ります。拡張機能の画面で「PC-G850」を探して入れます。

VS Code を開いて、言語を変えるか聞かれたら「変更して再起動」を選びます。聞かれないときは、拡張機能の画面（`Ctrl+Shift+X`）で `Japanese` を探し、「Japanese Language Pack」を入れます。既に日本語なら、何もしません。

## 4.3 エミュレータを入れる

エミュレータのマニュアルの 1 章（Linux）の「入れかた」のとおりに、端末に 1 行を貼り付けて入れます。自分の ROM も、そのとき一緒に `rom` フォルダへ置けます（2 章）。入れ終わったら、**新しい端末を開いて**次を打ちます。

```sh
pokecom-g850 version
pokecom-g850 roms
```

| 出たもの | 意味 |
|---|---|
| `0.1.0` | エミュレータのコマンドの版。打てることが分かる |
| `/home/…/pockecom/Emulator-G850/rom/PC-G850VS.ROM` | 見つかった ROM。ROM の名前は自分のものになる |

`pokecom-g850: コマンドが見つかりません` と出たときは、新しい端末を開いたかを見ます。

## 4.4 プログラムを作る

1. 空のフォルダを作って、VS Code で開きます。

   ```sh
   mkdir ~/mygame
   code ~/mygame
   ```

   1 行目でフォルダを作り、2 行目でそのフォルダを VS Code で開きます。「このフォルダーの作成者を信頼しますか」と聞かれたら「はい」を押します。

2. エクスプローラーの空いた所を右クリックし、「PC-G850」→「新しいプログラムを作成」を選びます。

   ![右クリックのメニュー](../images/quickstart/lq_menu.png)

3. テンプレートの一覧から「キャラクタを動かすゲーム」を選びます。

   ![テンプレートの一覧](../images/quickstart/lq_template.png)

4. 名前に `mygame` と入れて `Enter` を押します。

   ![名前の入力](../images/quickstart/lq_name.png)

次の 4 つのファイルができ、`mygame.asm` が開きます。

| ファイル | 内容 |
|---|---|
| `mygame.asm` | プログラム |
| `mygame.lcd` | 背景の絵 |
| `mygamep.spr` | 顔のキャラクタ（2 コマ） |
| `mygames.spr` | 星のキャラクタ（4 コマ） |

![できたプログラム](../images/quickstart/lq_made.png)

## 4.5 動かす

1. 右上の実行ボタンの「∨」から「BIN を作成」を選びます。アセンブル（ソースを機械語に変える）して、`mygame.bin` と `mygame.ihx`（Intel HEX）を作ります。

   ![BIN を作成](../images/quickstart/lq_bin.png)

   「∨」の中の「エミュレータでデバッグ」と「エミュレータで実行」は Windows 専用です。

2. VS Code のメニューの「ターミナル」→「新しいターミナル」を選びます（メニューが隠れているときは「…」の中）。下に開いたターミナルに次を打ちます。

   ```sh
   pokecom-g850 run mygame.ihx --call 100 --seconds 2 --png screen.png
   ```

   | 部分 | 意味 |
   |---|---|
   | `run mygame.ihx` | 機械語のための場所を取って、`mygame.ihx` をエミュレータに書き込む |
   | `--call 100` | `0100h` を `CALL` して動かす（16 進） |
   | `--seconds 2` | 2 秒待つ |
   | `--png screen.png` | 終わったときの画面を `screen.png` という画像にする |

   ![pokecom-g850 run の結果](../images/quickstart/lq_run.png)

   枠の中は液晶を文字にしたもので、絵は `□` になります。右上の `000` が点数です。「時間内に終わりませんでした（実行中か入力待ち）。」は、2 秒たってもゲームが続いていたという意味で、ゲームなら正常です。

### キーを押して動かす

キーを押す順番は、1 行に 1 つのコマンドを書いたファイルで渡します。エクスプローラーで `play.txt` というファイルを作り、次のとおりに書いて保存します。

```text
load mygame.ihx
type "CALL &H100\n"
wait 1
key-down RIGHT
wait 1
key-up RIGHT
screen --png screen.png
```

| 行 | 意味 |
|---|---|
| `load mygame.ihx` | 機械語のための場所を取って、`mygame.ihx` を書き込む |
| `type "CALL &H100\n"` | BASIC で `CALL &H100` と打って `Enter`（`\n`）を押す |
| `wait 1` | 1 秒待つ |
| `key-down RIGHT`、`key-up RIGHT` | 右の矢印キーを押したままにし、1 秒後に離す |
| `screen --png screen.png` | そのときの画面を `screen.png` にする |

ターミナルで次を打ちます。

```sh
pokecom-g850 script play.txt
```

![pokecom-g850 script の結果](../images/quickstart/lq_play.png)

顔が右へ動いて星に触れ、点数が `001` になりました。左のエクスプローラーで `screen.png` をクリックすると、そのときの画面が絵で見られます。

![画面の画像](../images/quickstart/lq_png.png)

`RIGHT` を `LEFT`、`UP`、`DOWN` に替えたり、`wait` の秒数を変えたりすると、ほかの動きも試せます。コマンドの全部はエミュレータのマニュアルの 11 章と 12 章にあります。

## 4.6 絵を描き直す

1. エクスプローラーで `mygamep.spr` をクリックします。
2. マウスで点を打って、好きな絵にします。

   ![キャラクタを描く](../images/quickstart/lq_edit.png)

3. `Ctrl+S` で保存し、`mygame.asm` に戻って「BIN を作成」を選び、ターミナルで `pokecom-g850 script play.txt` をもう一度打ちます（`↑` キーで呼び出せます）。`screen.png` が新しい絵になります。

描き方は[ドットエディタ](22_DOT_EDITOR.md)にあります。

## 4.7 プログラムを直してみる

`mygame.asm` の次の行を探して、`2` を `4` に変え、`Ctrl+S` で保存します。

```asm
STEP    EQU     2               ; 1 コマに動くドット数
```

「BIN を作成」を選び、`pokecom-g850 script play.txt` をもう一度打つと、顔が前より右まで動き、画面の右端で止まります。1 コマに動く量が 2 倍になったからです。

書き間違えると、赤い波線が付きます。何が違うかは「問題」（`Ctrl+Shift+M`）に出ます。

## 4.8 実機で動かす

4.5 で作った `mygame.ihx` を、ケーブルで本体に送ります。本体では次のように打ちます。

| 順 | 本体で打つもの | 意味 |
|---|---|---|
| 1 | `MON` | RUN モードから機械語モニタに入る |
| 2 | `USER0BCA` | `0100h`〜`0BCAh` を機械語のために取る。最初の 1 回だけ |
| 3 | `R` | Intel HEX を受ける。ここで PC から `mygame.ihx` を送る |
| 4 | `BASIC` キー、`CALL &H100` | RUN モードに戻って動かす |

打つものは「BIN を作成」の「出力」にも出ます。送り受けのアプリ `G850Transfer` は Windows 専用なので、Linux からは通信のソフトで送ります。ケーブル、通信の設定、送り方は[実機へ送る](11_TRANSFER.md#114-intel-hex-をモニタの-r-で受ける)にあります。この送り方は実機では確かめていません。

ゲームは矢印キーで動かします。`ON`（BREAK）で BASIC に戻ります。

## 4.9 画面の見方

VS Code の画面です。

![画面](../images/quickstart/lq_run.png)

| 場所 | 名前 | 使いみち |
|---|---|---|
| 左端 | アクティビティ バー | 上から、ファイル、検索、Git、デバッグ、拡張機能、テスト |
| 左 | サイド バー | ファイルの一覧など |
| 中央 | エディタ | プログラムを書く、絵を描く |
| 下 | パネル | 問題、出力、ターミナル |
| 一番下 | ステータス バー | 行番号、文字コード、言語（PC-G850 Assembly） |

## 4.10 BASIC から始める

機械語ではなく BASIC で作るときは、もっと簡単です。

1. フォルダに `hello.bas` というファイルを作り、次のプログラムを書いて保存します。

   ```basic
   10 CLS
   20 FOR I=1 TO 5
   30 PRINT "SUM";I,I*(I+1)/2
   40 NEXT I
   50 END
   ```

2. ターミナルで動かします。エミュレータにプログラムを入れて `RUN` し、終わったときの画面を表示するコマンドです。

   ```sh
   pokecom-g850 run hello.bas
   ```

![BASIC を動かしたところ](../images/quickstart/lq_basic.png)

最後の `>` は、プログラムが終わって BASIC に戻ったという意味です。くわしくは [BASIC](23_BASIC.md) にあります。

## 4.11 コマンドだけで作る

VS Code を使わずに、端末のコマンドだけでも作れます。アセンブラ `g850asm` と逆アセンブラ `g850dasm` を [6 章](06_INSTALL_LINUX.md) のとおりに入れ、[9.4 1 本を作って確かめる](09_COMMAND_LINE_LINUX.md#94-1-本を作って確かめる)へ進みます。作った `.bin` は `pokecom-g850 run プログラム.bin --address 100 --call 100` で動かせます（`--address` は BIN を書く番地）。

## 4.12 うまくいかないとき

| 症状 | 見るところ |
|---|---|
| 「新しいプログラムを作成」が出ない | 拡張機能が入っているか（`code --list-extensions` に `litchi-gh.pc-g850-devtools` があるか）。フォルダを開いているか |
| `F5` を押しても動かない | `F5` は Windows 専用。「BIN を作成」と `pokecom-g850` を使う |
| `pokecom-g850` が見つからない | 新しい端末を開いたか（[4.3](#43-エミュレータを入れる)） |
| メッセージが英語 | コマンドの後ろに `--lang ja` を付ける |
| `mygame.ihx` がない | 「BIN を作成」を選んだか |
| 赤い波線が出て動かない | 「問題」（`Ctrl+Shift+M`）を読む |
| 「CALL する番地は 0100h のようです」と出て、ゲームが始まらない | `run` に `--call 100` を付けたか。`play.txt` の 2 行目が `type "CALL &H100\n"` か |

ほかは [VS Code 拡張の困ったとき](17_VSCODE_EXTENSION.md#1710-困ったとき)と[困ったとき](15_TROUBLESHOOTING.md)にあります。

## 次に読むもの

- 機械語を覚える: [Z80 アセンブラ講座](../course/README.md)
- このゲームを自分のものにする: [ゲームを作る](28_GAME.md)
- コマンドをもっと使う: [Linux のコマンド](09_COMMAND_LINE_LINUX.md)
