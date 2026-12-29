---
name: pc-g850
description: SHARP PC-G850 シリーズ（PC-G850、PC-G850S、PC-G850V、PC-G850VS、CPU は Z80）のプログラムを書く、直す、確かめるときに使います。Z80 アセンブリ（.asm、.inc、g850asm）、PC-G850 BASIC（.bas）、C（.c。本体内蔵の C と、z88dk の zcc +g800）、*.g850test.json、液晶の絵（.lcd）、キャラクタ（.spr）を扱う作業、ポケットコンピュータ（ポケコン）のアプリ、ツール、計算プログラム、ゲームの作成が対象です。
---

# PC-G850 シリーズのプログラム

<!-- Copied from pc-e500_tools/skills/pc-e500/SKILL.md (2026-12-01, updated 2026-12-02) and made over for the PC-G850 (Z80). -->

珍しい機種なので、ほかの機種の BASIC や、ふつうの Z80 のパソコンの知識で推測しないでください。**調べてから書き、書いたら必ず動かして確かめます。** そのためのコマンドが `g850` です。

## 最初に決める: BASIC か機械語か

**新しいプログラムを頼まれたら、書き始める前に、BASIC と機械語のどちらで作るかを利用者に聞き、答えを待ちます。** 質問の道具（Claude Code の AskUserQuestion など）があればそれで、なければ文で聞きます。

1. 頼まれた内容を下の表に当てはめ、**BASIC で実現できるなら BASIC、難しいなら機械語**をすすめます。
2. すすめるほうを 1 番目の選択肢にして「（おすすめ）」を付け、理由と、もう一方を選んだときの違いを 1 行ずつ書きます。
3. 答えのほうで作ります。重い所だけを機械語にして BASIC から `CALL` で呼ぶ形（BASIC + 機械語）も選択肢にしてよいです。

質問の例:

> 「単位の換算」は BASIC と機械語のどちらで作りますか？
> 1. BASIC（おすすめ）— 入力、計算、表示が中心で、速さは要らない。後から読んで直しやすい
> 2. 機械語 — 表示は速いが、作る量が増え、直しにくい

C で書くように頼まれたときは、本体内蔵の C か z88dk（利用者が入れたもの）で作ります（[references/c.md](references/c.md)。どちらにするかもそこに）。聞かないで進めるのは、利用者が言語を決めているとき（「機械語で」「BASIC で」「C で」）、既にある `.asm` / `.bas` を直すとき、返事を受けられない実行（自動実行、`claude -p` など）のときです。そのときは、すすめるほうで作り、選んだ理由を報告に書きます。

| 内容 | BASIC で足りるか |
|---|---|
| **アプリ、ツール**: 計算、単位の換算、表、メモ、タイマ、クイズ、学習 | 足りる |
| 数十件までの一覧、検索、合計、RAM ディスクのデータファイルへの保存 | 足りる |
| 文字で遊ぶゲーム（動くものが 2〜3 つ、1 秒に数コマ） | 足りる |
| 静止画、グラフ、ゆっくりした動き（`GPRINT`、`LINE`、`PSET`） | 足りる |
| 絵のキャラクタを背景の上で滑らかに動かす、1 秒に 10 コマを超える | 難しい → 機械語 |
| 画面全体を毎回描き直す、横スクロール | 難しい → 機械語 |
| キーを同時に押す、押し続けを見る | 難しい → 機械語 |
| 大量の並べ替えや検索を待たせずに行う | 難しい → 重い所だけ機械語 |
| 割り込み、I/O ポートを直接さわる | 難しい → 機械語 |

BASIC の速さの目安（PC-G850V の ROM、エミュレータ。1 回あたり）: 空の `FOR` 1.0 ms、`A=A+1` 2.6 ms、`INKEY$` と `IF` 5.0 ms、`LOCATE` と 1 文字の `PRINT` 3.9 ms、24 文字の `PRINT` 7.5 ms、8 バイトの `GPRINT`（`GCURSOR` 込み）5.0 ms、`PSET` 2.5 ms、`CLS` 23 ms、`SIN` 30 ms、画面全体の `LINE …,X,BF` 2.7 秒。1 コマに要る文の時間を足して判断します。エミュレータは実機（PC-G850VS で測った約 8 MHz）と同じ 8 MHz で動きます（この目安は 9 MHz で測った値を 9/8 倍したもの。8 MHz で `FOR`、`A=A+1`、`CLS`、`SIN`、`LINE …,X,BF` を測り直して合うことを確かめた）。

## コマンド `g850`

**まず `g850 check` をそのまま実行します。動いたら、場所を探さず、以後も `g850 …` とだけ書きます**（フルパスや変数に入れない。1 回に 1 つのコマンドを実行する）。見つからないときだけ、次を順に探します。

1. PATH にある `g850`（VS Code のターミナルなら、拡張機能が PATH に足している）
2. このリポジトリの `VSCodeExtensions/pc-g850-devtools/bin/g850`（Windows は `g850.cmd`）
3. VS Code に入れた拡張機能のフォルダ（`~/.vscode/extensions/` の中の、名前が `pc-g850-devtools-` を含むもの）の `bin/g850`（Windows は `bin\g850.cmd`）

Node.js で動きます（Windows の `g850.cmd` は、Node.js がなければ VS Code の中の Node.js を使う）。どれも見つからなければ、アセンブルは `g850asm`、逆アセンブルは `g850dasm` を使い、動かす確認は利用者に頼みます。

| コマンド | すること |
|---|---|
| `g850 check` | エミュレータと ROM が使えるかを調べる。最初に 1 回 |
| `g850 new 名前 --kind 種類` | テンプレートから作る。白紙から書かない。種類は `g850 new --help` で確かめる（`basic` `game` `screen` `routine` `text` `minimal` など） |
| `g850 help LDIR WRPSTR INKEY$` | 命令、`g850.inc` の名前、BASIC の命令の書き方。**使う命令と ROM のルーチンは先にこれで確かめる**。引数なしで一覧 |
| `g850 lint .` | 文法チェック（`.asm`、`.s`、`.bas`） |
| `g850 asm prog.asm -l prog.lst -s prog.sym` | アセンブル（`-f hex` で Intel HEX）。`g850asm` と同じ出力。行番号の付いた本体の内蔵アセンブラの書式も読む（[references/assembly.md](references/assembly.md)） |
| `g850 dis prog.bin --org 100 -o prog_dis.asm` | 逆アセンブル。`g850dasm` と同じ出力 |
| `g850 run prog.asm --png s.png` | エミュレータで動かし、画面の文字、状態、PNG を得る。`.c` は本体の C（TEXT と RAM ディスクに入れて `G`）か、z88dk の `zcc` でビルドしてから（[references/c.md](references/c.md)）。`.s` は SDCC の `sdasz80` で組んでから。`.ihx` はそのまま |
| `g850 test .` | `*.g850test.json` のテスト（`.asm`、`.s`、`.bas`、`.c`、Intel HEX の `.ihx`） |
| `g850 bin prog.asm` | 実機用の BIN と、実機で打つ行（`MON` と `USER…`、`CALL &H…`）。`g850 bin prog.bas` は本体の文字のテキスト（`.txt`、CR LF） |
| `g850 guide 話題` | このスキルの資料を出す（スキルを置いていないフォルダでも読める） |

終了コードは 0 = 成功、1 = 間違いやテストの失敗、2 = 使い方や環境。`--json` で機械向けの出力。どのコマンドも `--help` で書き方が出ます。**`run`、`test`、`check` は Windows だけ**（エミュレータのコア `g850core.dll` と .NET 10 のランタイムが要る）。使えないときは、ほかのコマンドで書いて調べ、動かす確認は利用者に頼みます。ROM は利用者のもので、リポジトリや成果物に入れません。

### run の使い方

```text
g850 run calc.bas --type "12\n34\n"
g850 run game.asm --seconds 3 --keys SPACE,wait:1,RIGHT --png s.png --memory SCORE:1
g850 run add.asm --basic "POKE &H102,7,0,6,0\nCALL &H100\nPRINT PEEK &H106"
g850 run prog.bas --rom G850VS
```

- `.asm` はアセンブルして機械語エリアを確保（モニタの `USER`）して書き込み、`CALL 開始`（10 進）を打つ。`.bas` は RAM に入れて `RUN` を打つ。`--basic` で打つ行を変えられる（`\n` で複数行）。`--call` で始めるラベル。
- 状態: `ended`（プロンプトに戻った）、`running`（まだ動いている、`INPUT` で待っている。ゲームなら正常）、`error`（BASIC のエラー。`ERROR 21 IN 20` のように出る）、`menu`（電源が切れた、BASIC の外に出た。暴走）。
- キーの名前: `SPACE` `ENTER` `UP` `DOWN` `LEFT` `RIGHT` `ON/BRK`（`BREAK`）`BS` `INS` `CLS` `TAB` `BASIC` `TEXT` `SHIFT` `2ndF`、英字、数字。`,` は `COMMA`。`wait:秒` で待つ。
- `--type` は動き出した後に打つ文字（`INPUT` への答え）。記号（`"` `>` `&`）を含む文字は、ファイルに書いて `--type-file`、`--basic-file` で渡す。
- `--memory` は `ラベル:長さ` か `番地:長さ`。番地は `&H7000`、`7000h` のように 16 進の印を付ける（印がなければ 10 進）。
- 絵を使うものは PNG を必ず見る。文字だけでは分からない。画面の文字は ROM のフォントと同じ形の所だけが読め、ほかは `□` になる。
- 経過は標準エラー出力、結果は標準出力。最後の行が `state: …`。

## 進め方

0. 新しいプログラムなら、BASIC か機械語かを聞きます（上の節）。
1. `g850 check`。だめなら、足りないものを利用者に伝えます（`g850 lint`、`g850 asm`、`g850 bin` はエミュレータなしで使える）。
2. 近いテンプレート（`g850 new`）から始めます。
3. 使う命令と ROM のルーチンを `g850 help` で確かめて書きます。ROM の番地は `g850.inc` の名前で書きます。
4. `g850 lint` → `g850 run` → 期待どおりか、画面とメモリで確かめます。
5. ルーチンごとに `*.g850test.json` を書き（[references/testing.md](references/testing.md)）、`g850 test` を通します。直した間違いはテストに足します。
6. 見せたい画面を `screens/` に残します（下の「画面を利用者に見せる」）。
7. `g850 bin` で実機用のファイルを作り、**説明書 `名前_MANUAL.txt` を書きます**（[references/manual.md](references/manual.md) の形）。動かし方、操作、困ったとき。機械語なら、機械語エリアの確保（`MON`、`USER…`）、入れ方、`CALL` も。頼まれて一部を直しただけのときは、説明書があれば合わせ、なければ作りません。
8. 終わったら、確かめたこと、残した画面の PNG と説明書の場所、エミュレータだけの確認であること（実機は別）を報告します。

### 画面を利用者に見せる

PNG は、会話の画面に出ないことが多いです。**利用者が自分で開けるように残し、場所を伝えます。**

- 確かめるためだけの PNG は、どこに置いてもよいです。**見せたい画面（アプリはメニュー、入力、結果。ゲームはタイトル、プレイ中、終わり）は、作業フォルダの `screens/` に、中身の分かる名前で残します**。1〜4 枚。`--png` はフォルダがなければ作ります。

```text
g850 run game.asm --seconds 2 --png screens/title.png
g850 run game.asm --seconds 1 --keys SPACE,wait:2,RIGHT --png screens/play.png
```

- 残す前に自分で見ます。直したら撮り直し、古い画面を残しません。利用者が置いた同じ名前の画像は上書きせず、名前を変えます。
- 最後の報告に、**PNG のパスと何の画面か**を書きます。開くには、エクスプローラーでダブルクリックするか、VS Code でファイルを選びます。開くコマンドは、頼まれなければ自分では実行しません。
- 文字だけの画面は、`g850 run` が出した画面の文字を報告に貼ってもよいです。
- **プレイ動画（MP4）を頼まれたら**、[references/video.md](references/video.md) の手順で撮ります。液晶はエミュレータの画面と同じ形で、音も入ります。ひな形の JS をコピーして書き換えます。頼まれなければ撮りません。

## 間違えやすいこと（機械語）

- **置き場所は `0100h` から**。ソースの先頭に `ORG 0100H`。使う前にモニタの `USER` で機械語エリアを確保します（`MON` → `USER03FF` で `0100h`〜`03FFh`）。確保していない所に書くと、BASIC のプログラムやファイルを壊します。エリアの終わり + 1 は `7FFEh`〜`7FFFh` にあります。
- **BASIC からは `CALL &H100`、戻るのは `RET`**。RUN モードで直接打つときは、`:` でほかの文とつながず、`CALL &H100` だけを 1 行に打ちます（`POKE …:CALL &H100` のように 1 行に書くと、`CALL` が最後でも `ERROR 10`）。
- BASIC の `CALL` から入ったとき、割り込みは止まっています。キーのポートを読むプログラムは `EI` しません。
- **BREAK（`ON`）で抜けるときは、離されるまで待ってから `RET`** します。押したまま戻ると、BASIC のプログラムが止まります。
- 画面に文字を出すのは ROM の `PRINT`（`BFF1h`、HL = 文字列、B = 文字数、D = 行 0〜5、E = 桁 0〜23）、`PUTCHR`（`BE62h`）。`CALL &H100` の後の `>` は次の行に出るので、結果は 2〜5 行目に出します。
- 液晶はメモリではなく、ポート `40h`（命令、ビット 7 が BUSY）と `41h`（データ）で書きます。画面の行と表示 RAM の段は `790Dh`（`YLINES`）だけずれています。ROM の `PRINT` や `WRPSTR`（`BFD0h`）はそれを見て書きます。自分でポートに書くときは `YLINES` を足します。
- エミュレータは液晶の BUSY を待たなくても点が抜けません。実機では抜けるかもしれないので、ポートに書くときは BUSY を待ちます（ROM のルーチンと `screen.inc` は待っている）。
- 数は `0BE62H`（文字で始まる 16 進は前に `0`）、`$BE62`、`0xBE62`、`&BE62`。名前の大文字と小文字は区別しません。マクロと条件アセンブルはありません。
- ROM の番地は ROM の版で違うかもしれません。使ってよいのは `g850.inc` の第 1 部（`BC00h`〜`BFFFh` の呼び出し口）を中心にします。

INCLUDE ファイルの名前（`screen_show`、`sprite_draw`、`PAD_LEFT` など）も `g850 help` で調べられます。詳しくは [references/assembly.md](references/assembly.md)、アプリは [references/app.md](references/app.md)、ゲームは [references/game.md](references/game.md)、ハードウェアは [references/hardware.md](references/hardware.md)。

## 間違えやすいこと（BASIC）

- すべての行に行番号。文字は英数字、記号、半角カナだけです（漢字は使えません）。
- 構造化の命令（`WHILE`〜`WEND`、`REPEAT`〜`UNTIL`、`SWITCH`〜`ENDSWITCH`、複数行の `IF`〜`ENDIF`）は PC-G850 系の ROM で使えます（`IF`、`ELSE`、`ENDIF`、`SWITCH`、`CASE` は行番号のすぐ後に書く）。PC-G815、PC-E200 / E220 では `ERROR 10` になるので、それらでも動かすと頼まれたときは `IF … THEN`、`GOTO`、`GOSUB`、`FOR`、`ON … GOSUB` で書きます。
- **`ON ERROR` はありません。** 書いてもエラーにならず、何もしません。入力の検査とファイルのあるなしは、プログラムで先に確かめます。
- `INKEY$` は待ちません。`RND 式` は、式が 1 以上なら 1〜式の整数です。`RANDOMIZE` をしないと毎回同じ並びです。
- `INPUT` で何も打たずに `ENTER` を押すと、変数は**前の値のまま**です。先に空にしてから `INPUT` します。
- 文字列の変数に入るのは、`A$` などの 1 文字の名前で 7 文字、2 文字の名前で 16 文字まで。長い文字列は `DIM A$(0)*40` のように長さを決めた配列にします。
- `GCURSOR` の Y は 8 ドットの列のいちばん下の点です。`GPRINT "16進"` の 1 列は縦 8 ドットで、上の点が 1、下の点が 128 です。
- `PRINT` の数は、正の数の前に空白が付かず、後ろに `.` が付きます（`SUM=55.`）。
- `THEN` や `ELSE` のすぐ後で代入するときは `LET` を付けます（`IF X<23 THEN LET X=X+1`）。`g850 lint` も知らせます。
- RUN モードで直接打つ行は `:` で文を続けられません（最初の文のあと `ERROR 10`）。プログラムの中なら続けられます。
- **データは `DATA` に寄せます**: 絵（`GPRINT` の 16 進）、表、問題、文言を、式や `PRINT` の中に直に書かず、プログラムの最後の `DATA` にまとめて `RESTORE 行` と `READ` で読みます。

詳しくは [references/basic.md](references/basic.md)。

## テスト

[references/testing.md](references/testing.md) の形で `名前.g850test.json` を書きます。計算のルーチンは `"call"` で 1 つずつ呼んで `registers` と `memory` を、入口は `"basic"` で `CALL` を打って `"screen"` を、絵は `"picture"`（`.lcd`）で確かめます。BASIC は `"program": "名前.bas"` とし、サブルーチンは `"call": 行番号` と `"variables"`、入力は `"type"`、ゲームは `"keys"` と `"state"` で確かめます。**テストしやすいように、動き、当たり判定、計算を `GOSUB` のサブルーチンや `CALL` で呼べるルーチンに分けて書きます。**

## もっと調べる

**まず、このスキルの中の資料を読みます**（どのフォルダでも読める）。

| 資料 | 内容 |
|---|---|
| [references/hardware.md](references/hardware.md) | **ハードウェア**: メモリ、液晶、キー、音、ポート |
| [references/assembly.md](references/assembly.md) | g850asm の書き方、機械語の決まり、ROM のルーチン。本体の内蔵アセンブラと SDCC の sdasz80 の書式 |
| [references/app.md](references/app.md) | **アプリの作り方**: メニュー、入力、一覧、ファイル、エラー |
| [references/game.md](references/game.md) | ゲーム、`.lcd`、`.spr`、INCLUDE ファイル（`screen.inc`、`sprite.inc`、`text.inc`、`pad.inc`、`random.inc`、`game.inc` など） |
| [references/basic.md](references/basic.md) | BASIC と、BASIC から機械語を呼ぶ形 |
| [references/manual.md](references/manual.md) | 使う人への説明書（TXT）と、本体の操作（モード、`MON`、`USER`、TEXT の変換） |
| [references/testing.md](references/testing.md) | `*.g850test.json`（機械語と BASIC） |
| [references/c.md](references/c.md) | **C で書く**: 本体の C（`#include "…"`、文字、間違いの行）と z88dk の `zcc`（`CALL &H200`、スタック、`printf`）、C のテスト |
| [references/emulator.md](references/emulator.md) | エミュレータのコマンドライン `pokecom-g850` で動かして確かめる |
| [references/video.md](references/video.md) | プレイ動画（MP4）を撮る: 液晶、音、自動で操作する bot |

命令、ROM のルーチン、BASIC の命令、INCLUDE の名前は `g850 help 言葉` が早いです。

**足りないときは、リポジトリの文書を読みます。** pc-g850_tools の中なら下のパスを直接、ほかの場所なら `https://raw.githubusercontent.com/litchi-gh/pc-g850_tools/main/` に続けて同じパスを取ります。長い章は全部読まず、見出し（`^#`）と言葉を検索して必要な節だけを読みます。パスが見つからないときは、`docs/README.md` の一覧から同じ題の章を探します。

| 知りたいこと | 読む場所 |
|---|---|
| **ハードウェア** | |
| メモリマップ、ROM の頁 | `docs/analysis/03_MEMORY.md`、`docs/analysis/08_ROM_MAP.md` |
| I/O ポートの一覧 | `docs/analysis/04_IO_PORTS.md` |
| 液晶の命令、表示 RAM、`YLINES` | `docs/analysis/05_LCD.md` |
| キーの行と列、キーコード | `docs/analysis/06_KEYBOARD.md` |
| 割り込み、タイマ、音、電源 | `docs/analysis/07_SYSTEM.md` |
| ワークエリア（`790Dh` など） | `docs/analysis/10_WORK_AREA.md` |
| フォント、文字コード | `docs/analysis/21_FONT.md`、`docs/manual/15_CODES_ERRORS.md` |
| 11 ピン（SIO、プリンタ） | `docs/analysis/23_SIO.md`、`docs/analysis/24_PERIPHERALS.md`、`docs/manual/14_11PIN.md` |
| 機種の違い | `docs/analysis/26_MODELS.md` |
| **機械語** | |
| 機械語エリア、呼び方、守るレジスタ | `docs/analysis/11_MACHINE_CODE.md` |
| ROM の呼び出し口と引数 | `docs/analysis/09_ROM_ENTRIES.md`、`docs/analysis/17_ROM_ROUTINES.md`、`Assembler/include/g850.inc` |
| Z80 の命令、ステート数、書き方のこつ | `docs/analysis/14_Z80_INSTRUCTIONS.md`、`docs/analysis/15_Z80_OPCODES.md`、`docs/analysis/16_Z80_PROGRAMMING.md` |
| 速くする（命令の時間、液晶への転送） | `docs/analysis/27_SPEED.md`、`docs/course/14_SPEED.md` |
| g850asm の文法、疑似命令、エラー | `docs/tools/01_ASSEMBLER.md` |
| SDCC の sdasz80 の書式（`.s`） | `docs/tools/34_SDAS.md` |
| 短いルーチン（掛け算、割り算、10 進表示など） | `docs/tools/13_RECIPES.md` |
| INCLUDE ファイル（ゲーム用） | `docs/design/10_EXTENSION_INCLUDE_FILES.md` |
| 入門（例題つき 15 回） | `docs/course/README.md` |
| **BASIC** | |
| 命令と関数の書式、例 | `docs/manual/13_BASIC_COMMANDS.md`、`docs/manual/12_BASIC_FUNCTIONS.md`（`### 命令名` で検索） |
| エラーの番号と意味 | `docs/manual/15_CODES_ERRORS.md` |
| 変数、配列、ファイル、式 | `docs/manual/04_BASIC_BASICS.md` |
| プログラムの打ち方、モード | `docs/manual/05_BASIC_PROGRAMMING.md` |
| TEXT モード、BASIC との変換、データファイル | `docs/manual/06_TEXT_MODE.md` |
| 中間コード、インタプリタの動き | `docs/analysis/18_BASIC_INTERNALS.md`、`docs/analysis/19_BASIC_INTERPRETER.md` |
| BASIC から機械語を呼ぶ | `docs/course/15_BASIC_LINK.md` |
| **道具** | |
| 動く例（テスト付き。講座の 15 本、レシピ、INCLUDE ファイルを使う画面、BASIC） | `Samples/README.md` |
| テストの書き方 | `docs/tools/18_TESTS.md` |
| コマンド `g850` | `docs/tools/19_COMMAND_LINE_G850.md` |
| 実機へ送る | `docs/tools/11_TRANSFER.md` |
| ファイルの形式（BIN、HEX、`.lcd`、`.spr`） | `docs/tools/12_FILE_FORMATS.md`、`docs/design/07_VSCODE_EXTENSION.md` |
| うまくいかないとき | `docs/tools/15_TROUBLESHOOTING.md` |

文書にも無いことは、**推測せず、エミュレータで小さなプログラムを動かして確かめます**（`g850 run`、`PEEK`、`--memory`）。それでも分からなければ、利用者にそう伝えます。
