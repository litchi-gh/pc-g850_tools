# 17. VS Code 拡張の使い方

この章は VS Code 拡張「PC-G850 開発ツール」（`pc-g850-devtools`）の使い方です。入れ方、エミュレータとのつなぎ方、設定、コマンド、デバッグ、ドットエディタを順に、ひととおり説明します。テストの書き方は [18 章](18_TESTS.md)、ターミナルから使うコマンド `g850` は [19 章](19_COMMAND_LINE_G850.md)にあります。編集、デバッグ、ドットエディタ、BASIC、設定は 20〜25 章、INCLUDE ファイル、サンプル、ゲームの作り方は 26〜28 章に詳しく書きました。作りは[設計 6〜12 章](../design/README.md)にあります。

[目次へ戻る](README.md)

## この章で分かること

- 拡張でできることと、要るもの
- ソースから入れる手順と、VSIX から入れる手順
- エミュレータのフォルダと ROM の指定、「環境を確認」
- すべての設定とコマンド
- ASM と BASIC を F5 で動かし、止めて調べる方法
- パネル、デバッグ画面、ドットエディタ、テンプレート

## 17.0 はじめに

| できること | 要るもの |
|---|---|
| ASM（`.asm` `.s` `.inc`）と BASIC（`.bas`）の色分け、間違いの表示、候補、説明、定義へ移動 | VS Code 1.95 以降だけ（Windows、Linux、macOS） |
| ドットエディタ（`.lcd` `.pixels` `.spr`）、テンプレート、INCLUDE ファイル、「BIN を作成」 | 同じ |
| エミュレータでの実行とデバッグ、パネル、テスト（`*.g850test.json`） | Windows、.NET 10 のランタイム、PC-G850 エミュレータ（`g850core.dll`）、自分の本体から吸い出した ROM |
| 「アセンブル」（`.asm`） | `g850asm`（[5 章](05_INSTALL_WINDOWS.md)、[6 章](06_INSTALL_LINUX.md)、[7 章](07_INSTALL_MACOS.md)） |

**ROM とエミュレータは拡張に入っていません。** エミュレータのコア `g850core.dll` は PC-G850 エミュレータ（PokeComG850、GPL-2.0-or-later）のもので、拡張のデバッグサーバー `g850dbg` が実行するときに読み込みます。拡張は MIT です（拡張の `LICENSE`、`server/README.md`）。

診断、F5、テスト、「BIN を作成」は、拡張の中のアセンブラ（`g850asm` を TypeScript に移したもの）を使うので、`g850asm` を入れなくても動きます。出力は `g850asm` と 1 バイトも違わないことをテストで確かめています（[設計 6.5](../design/06_EXTENSION_ARCHITECTURE.md#65-同じ知識を-2-か所で持っているところ)）。

この章の（実験）は、2026-12-01 と 2026-12-02 に Windows 11 で PC-G850V の ROM を使って確かめたものです。（ソース）は拡張のソースを読んで確かめたもので、画面では試していません。

## 17.1 ソースから入れる

使うだけなら、VS Code の Marketplace から入れます（VSIX と Open VSX のことも同じ所に書いてあります）。手順はクイックスタートの [Windows](04_QUICKSTART_WINDOWS.md#42-vs-code-と拡張機能を入れる)、[Linux](04_QUICKSTART_LINUX.md#42-vs-code-と拡張機能を入れる)、[macOS](04_QUICKSTART_MACOS.md#42-vs-code-と拡張機能を入れる) にあります。この節は、ソースから作って入れる手順です。

拡張はリポジトリの `VSCodeExtensions/pc-g850-devtools` にあります。ソースから作るので、リポジトリを手元に取ったうえで、次を入れます。ソースの取り方と .NET 10 SDK の入れ方は [設計 5.1](../design/05_BUILD_TEST_RELEASE.md#51-必要なもの) にあります。

| もの | 使う所 |
|---|---|
| Node.js（LTS） | コンパイル、テスト、コマンド `g850` |
| .NET 10 SDK | `g850dbg` を作る |

拡張のフォルダで打ちます。

```powershell
cd C:\PockeCom\pc-g850_tools\VSCodeExtensions\pc-g850-devtools
npm install
node node_modules/typescript/bin/tsc -p .
npm run build:server
```

| コマンド | すること |
|---|---|
| `npm install` | 作るのに要る部品（TypeScript など）を `node_modules` に取ってくる（最初の 1 回） |
| `node node_modules/typescript/bin/tsc -p .` | `src/` をコンパイルして `out/` に出す（`npm run compile` と同じ） |
| `npm run build:server` | `g850dbg` を作って `out/server/` に置く |

確かめるときはテストを動かします。エミュレータと ROM がリポジトリの隣（`C:\PockeCom\Emulator`）にあれば、エミュレータを使うテストも動きます。

```powershell
node --test "out/test/**/*.test.js"
```

最後に `ℹ tests 280`、`ℹ pass 277`、`ℹ fail 0`、`ℹ skipped 3` と出れば通っています。飛ばした 3 件は、PC-E220 の ROM とリポジトリの隣の `mole.c` がないときのテストです。z88dk の `zcc` が環境変数 `G850_ZCC` にも PATH にもないと、C のテストの組は件数に入らずに飛びます（2026-12-30、実験。約 65 秒）。リポジトリの `Samples` と拡張の `examples` のテストも、この中で全部動かします。

### 開発ホストで使う

拡張のフォルダを VS Code で開き（`code .`）、`F5` を押すと「拡張機能の開発ホスト」の窓が開き、その中で拡張が動きます。`.vscode/launch.json` の構成「Run PC-G850 開発ツール」が、先に `npm: compile` でコンパイルしてから、`examples` の `sample.bas`、`sample.asm`、`hello.asm` を開いた窓を出します。`examples` には、F5 とテストのエクスプローラーを試すための小さなプログラムと `hello.g850test.json` があります。

### VSIX を作って入れる

いつもの VS Code に入れるときは、VSIX（拡張の 1 つのファイル）を作ります。

```powershell
npm run package
code --install-extension pc-g850-devtools-0.1.3.vsix
```

`npm run package` は、コンパイル、`g850dbg` のビルド、AI 用のスキルの写し（`skills/pc-g850` の全部。`references` と `scripts` も）、`vsce package` を順に行います（`package.json`）。VS Code の画面からは、拡張機能のビューの「…」→「VSIX からのインストール…」で同じことができます。

`npm run package` で 0.1.0 の VSIX ができ、152 個のファイル（約 720 KB）が入りました。入るのは、コンパイルした拡張、`g850dbg`（`.pdb` を除く）、INCLUDE ファイル、スキル、アイコン、`examples` などで、ROM とエミュレータのコアは入りません。できた VSIX を新しいプロファイルの VS Code に `code --install-extension` で入れ、「環境を確認」と `F5` が動くことを確かめました（2026-12-05、実験）。

### コマンド g850 だけを npm のパッケージにする

```powershell
npm run package:npm
```

コンパイル、`g850dbg` のビルド、スキルの写しのあと、`scripts/npm-package.js` が `npm-dist/pc-g850-tools-0.1.3.tgz` を作ります（`node scripts/npm-package.js フォルダ` で置き場所を変えられる）。中身はコマンド `g850`（`out/`。テストと `.map`、`.pdb` を除く）、`inc`、`skills`、`schemas` です。作った tgz を空のフォルダに `npm install` して、`g850 --version`、`g850 guide`、`g850 asm` が動くことを確かめました（実験）。`g850 setup` は、AI 用のスキルの入口をホームの `.claude/skills/pc-g850` と `.agents/skills/pc-g850` に置きます（本文は `g850 guide` が出す）。npm に出したものは `npm install -g pc-g850-tools` で入ります（[19.4](19_COMMAND_LINE_G850.md#npm-のパッケージ)）。`npm-dist/` と VSIX はリポジトリに入れません（拡張の `.gitignore`）。

## 17.2 エミュレータとつなぐ

エミュレータを使う機能は Windows だけです（ソース）。

1. PC-G850 エミュレータを入れ、ROM を置きます。入れ方はエミュレータのマニュアルの 1 章（Windows）に、ROM の置き場所は 2 章（ROM）にあります（[5.5](05_INSTALL_WINDOWS.md#55-エミュレータ)）。拡張がエミュレータと ROM を探す順は、下の表のとおりです。
2. .NET 10 のランタイムを入れます（SDK を入れていれば入っています）。
3. コマンドパレット（`Ctrl+Shift+P`）で **「PC-G850: 環境を確認」** を開きます。

「環境を確認」は、内蔵アセンブラ、`g850asm`、エミュレータのフォルダ、`g850core.dll`、ROM、動作環境、デバッグサーバー、.NET ランタイムを調べ、全部そろっていれば実際にエミュレータを起動してみます。足りないものには「フォルダを選択」「ファイルを選択」「設定を開く」「これを設定に入れる」「ダウンロード ページを開く」のボタンが付きます（ソース）。

設定が空のときは、次の順に探します（ソース）。

| 探すもの | 順番 |
|---|---|
| エミュレータのフォルダ | 設定 `pcG850.emulatorPath` → PATH の中で `g850core.dll` か `PC-G850.exe` のあるフォルダ → インストール先（`Program Files\PockeComG850`、`%LocalAppData%\Programs\PockeComG850`） |
| `g850core.dll` | 設定 `pcG850.corePath` → エミュレータのフォルダの `app`、直下、`bin`（デバッグ用の関数があるものを優先） |
| ROM | `launch.json` の `rom` → INCLUDE から決めた機種の ROM（ASM が `e200.inc` か `g815.inc` を INCLUDE しているとき。下の表）→ 設定 `pcG850.romPath` → エミュレータのフォルダの `rom`、`app\rom`（`PC-G850VS.ROM`、`PC-G850V.ROM`、`PC-G850S.ROM`、`PC-G850.ROM` の順に優先し、ほかは名前の順）。インストーラーで入れたものは `%LocalAppData%\PockeComG850\rom` も |
| `g850dbg` | 設定 `pcG850.serverPath` → 拡張の `out\server\g850dbg.exe` |

**INCLUDE から機種を決める**: アセンブリのソース（INCLUDE したファイルの中も含む）が `e200.inc` を INCLUDE していれば PC-E200 / E220 の ROM で、`g815.inc` なら PC-G815 の ROM で起動します。`F5`、「エミュレータで実行」、テストのどれでも同じです。`launch.json` に `rom` があれば、そちらを使います（ソース）。

| 項目 | 内容 |
|---|---|
| 探す場所 | 設定 `pcG850.romPath` の ROM と同じフォルダ、エミュレータの `rom` フォルダ |
| 選び方 | ファイルの名前でなく中身で選ぶ（エミュレータと同じ決め方: 8 頁以下は PC-E200 / E220、`PC-G815` の文字があれば PC-G815）。起動した後、エミュレータの判定とも合わせる |
| 見つからないとき | 置くファイル（`PC-E200.ROM` か `PC-G815.ROM`）と置き場所を書いたエラー |
| 両方を INCLUDE | エラー |
| 知らせ | デバッグコンソール（テストは出力）に「`e200.inc を INCLUDE しているので PC-E200 / E220 の ROM で動かします: …`」の 1 行 |

どちらも INCLUDE していないアセンブリと BASIC は、今までどおりです。使えるファイルは [26.10](26_INCLUDE_FILES.md#2610-pc-e200--e220-と-pc-g815) にあります。

F5 などでエミュレータを起動するときに足りないものがあれば、知らせにボタンが付きます。「フォルダを選択」で選んだフォルダは、利用者の設定の `pcG850.emulatorPath` に書かれます。

**信頼していないフォルダ**（Restricted Mode）では、そのフォルダの設定にある `pcG850.emulatorPath`、`pcG850.romPath`、`pcG850.corePath`、`pcG850.serverPath`、`pcG850.asm.assemblerPath`、`pcG850.c.zccPath`、`pcG850.c.options`、`pcG850.sdas.sdccPath`、`pcG850.sdas.linkOptions` の 9 つを使いません。知らないフォルダの設定で、別のプログラムを動かされないためです（`package.json`）。

## 17.3 設定

設定の画面では「エミュレータの場所」「外部ツールの場所（使うときだけ）」「BASIC」「アセンブリ」「C」「エミュレータ」の順に並びます（`package.json`）。

### エミュレータの場所

| 設定 | 既定 | 内容 |
|---|---|---|
| `pcG850.emulatorPath` | 空 | エミュレータで動かすのに必要（インストール先か PATH にあれば空でよい）。エミュレータのフォルダ。`g850core.dll` と `rom` をここから探す |
| `pcG850.romPath` | 空 | 任意。ROM ファイル（16 KB の頁を並べたもの。先頭に 64 バイトが付いていてもよい） |
| `pcG850.corePath` | 空 | 任意（ふつうは空）。`g850core.dll`（デバッグ用の関数があるもの） |
| `pcG850.serverPath` | 空 | 任意（ふつうは空）。`g850dbg.exe`。空なら拡張に入っているもの |

### 外部ツールの場所（使うときだけ）

| 設定 | 既定 | 内容 |
|---|---|---|
| `pcG850.asm.assemblerPath` | 空 | 任意。「アセンブル」で `.asm` を組む `g850asm`（Windows では `g850asm.exe`）。空なら PATH から。F5、テスト、「BIN を作成」には要らない |
| `pcG850.c.zccPath` | 空 | z88dk の C（`.c`）を動かすときだけ必要。z88dk の `zcc`（`zcc.exe`）。空なら環境変数 `G850_ZCC`、それもなければ PATH から |
| `pcG850.sdas.sdccPath` | 空 | sdasz80 の書式のソース（`.s`）を動かすときだけ必要。SDCC の `bin` のフォルダ。空なら環境変数 `G850_SDCC`、PATH、Program Files の `SDCC\bin` から（[34 章](34_SDAS.md)） |

場所の設定には `${workspaceFolder}`、先頭の `~`、ワークスペースからの相対パスを書けます（ソース）。すべての設定とコマンドの細かい説明は [25 章](25_SETTINGS.md)にあります。

### エミュレータ

| 設定 | 既定 | 内容 |
|---|---|---|
| `pcG850.speed` | `1` | 速さ。1 = 実機と同じ、2 = 2 倍、0 = 最高速 |
| `pcG850.openPanelOnDebug` | `true` | デバッグを始めたらエミュレータのパネルを開く |
| `pcG850.appearance` | `auto` | パネルの本体の外観（色と型番）。`auto` は ROM から分かる機種（PC-G813、PC-G815、PC-G802、PC-E220）、PC-G850 系の ROM なら PC-G850V。ROM の液晶に合わない外観は `auto` と同じ（[21.7](21_DEBUG.md#217-パネル)） |

### アセンブリ

| 設定 | 既定 | 内容 |
|---|---|---|
| `pcG850.asm.includeDirectories` | `[]` | `INCLUDE`、`INCBIN` で探す追加のフォルダ（`g850asm -I` と同じ）。相対パスはワークスペースから |
| `pcG850.asm.defines` | `{}` | アセンブルの前に定義する名前（`g850asm -D 名前=値` と同じ）。例: `{"DEBUG": 1}` |
| `pcG850.asm.syntax` | `auto` | ソースの書式。`auto`（`; syntax: builtin` の注釈か、全部の行の行番号で内蔵アセンブラの書式。拡張子 `.s` か `.area` などの行で sdasz80 の書式）、`builtin`、`g850asm`、`sdas`（[33 章](33_BUILTIN_ASM.md) §33.2、[34 章](34_SDAS.md) §34.3） |
| `pcG850.sdas.linkOptions` | `["-b", "_CODE=0x100"]` | sdasz80 の書式のソースをリンクするとき `sdldz80` に渡す、区域の置き場所（[34 章](34_SDAS.md) §34.4） |
| `pcG850.asm.assembler` | `g850asm` | `F5` とテストで組むアセンブラ。`builtin` は TEXT に入れて本体のアセンブラで組む（[33 章](33_BUILTIN_ASM.md) §33.4） |

`INCLUDE` は、ソースのフォルダ、`includeDirectories`、拡張の `inc` の順に探します。拡張の `inc` にある PC-G850 用の 10 個（`g850.inc`、`hardware.inc`、`keycode.inc`、`screen.inc`、`sprite.inc`、`pad.inc`、`text.inc`、`screen_part.inc`、`game.inc`、`random.inc`）と、PC-E200 / E220・PC-G815 用の 8 個は、コピーしなくても `INCLUDE` できます（ソース）。それぞれの使い方は [26 章](26_INCLUDE_FILES.md)にあります。

### C

| 設定 | 既定 | 内容 |
|---|---|---|
| `pcG850.c.compiler` | `auto` | `.c` を動かすコンパイラ。`auto`（ソースから決める）、`builtin`（本体の C）、`z88dk`（[32 章](32_BUILTIN_C.md) §32.2） |
| `pcG850.c.options` | `-clib=g850b`、`0200h` からのコード、その下のスタック、`-lm` | `zcc +g800` に渡すオプション（[31 章](31_C_DEBUG.md)） |

### BASIC

| 設定 | 既定 | 内容 |
|---|---|---|
| `pcG850.basic.requireLineNumbers` | `true` | 行番号で始まらない行を報告する |
| `pcG850.basic.checkMissingTargets` | `true` | `GOTO`、`GOSUB`、`RESTORE` の飛び先の行番号とラベルがあるかを確かめる（`G850040`、`G850041`） |

プロジェクトの `.vscode/settings.json` の例です。

```json
{
  "pcG850.emulatorPath": "C:\\PockeCom\\Emulator",
  "pcG850.asm.includeDirectories": ["${workspaceFolder}/include"],
  "pcG850.speed": 0
}
```

## 17.4 コマンド

コマンドパレットでは「PC-G850:」で始まります。右クリックのメニューやエディタの右上のボタンからも出せます（`package.json` の `menus`）。細かい説明は [25 章](25_SETTINGS.md)にあります。

| コマンド | すること | 出る場所 |
|---|---|---|
| 環境を確認 | 17.2 | パレット |
| エミュレータを開く | 液晶とキーのパネルを開き、BASIC のプロンプトで動かす | パレット |
| デバッグ画面を開く | レジスタ、メモリマップ、64 KB の HEX、BIN の読み書き | パレット |
| エミュレータでデバッグ | 今のファイル（ASM、BASIC、C）をデバッグ（F5 と同じ） | エディタの右上、パレット |
| エミュレータで実行 | ブレークポイントで止めずに動かす | エディタの右上、パレット |
| BIN を作成 | `名前.bin` と `名前.ihx` を作り、実機で打つ `MON`、`USER…`、`CALL &H…` を出力パネルに出す | ASM の右クリック、エディタの右上、エクスプローラー |
| アセンブル | 保存して、`.asm` は `g850asm` を動かし、出力パネル「PC-G850」に出す。sdasz80 の書式のソースは SDCC で組んで `.ihx` をソースの隣に作る | ASM の右クリック |
| 新しいプログラムを作成 | テンプレートから作る（17.8） | エクスプローラーのフォルダの右クリック →「PC-G850」、ファイル → 新規 |
| 新しいドット絵を作成 | 144 × 48 の `.lcd` か、大きさを選んだ `.spr` を作る | 同じ |
| INCLUDE ファイルをコピー | 拡張の `inc` から選んで写す（同じ名前があれば写さない） | フォルダの右クリック →「PC-G850」 |
| AI 用のスキルを置く | `.claude/skills/pc-g850` と `.agents/skills/pc-g850` にスキルを写す（[19 章](19_COMMAND_LINE_G850.md#196-ai-に書かせる)） | フォルダの右クリック →「PC-G850」 |
| 本体の C の IntelliSense を設定 | 本体の C の関数を宣言したヘッダーと、C/C++ 拡張の構成を `.vscode` に作る（[32 章](32_BUILTIN_C.md) §32.7） | フォルダの右クリック →「PC-G850」、パレット |
| PC-G850 BASIC として開く、PC-G850 アセンブリとして開く | ほかの拡張子のファイルをその言語で開く | ファイルとタブの右クリック |

「BIN を作成」の出力の例です（`add.asm`、[18 章](18_TESTS.md)の例。`g850 bin` で同じ内容を確かめた。実験）。

```text
add.bin: 49 バイト、0100〜0130、開始 010A
  MON  USER0130
  CALL &H010A
```

実機では、BASIC の RUN モードで `MON` と打ってモニタに入り、`USER0130` で機械語の領域を確保してから、BIN を入れて `CALL &H010A` で動かします（[11 章](11_TRANSFER.md)、[マニュアル 9 章](../manual/09_MONITOR.md)）。

## 17.5 編集

| 機能 | ASM | BASIC |
|---|---|---|
| 間違いの表示 | 打つたびに全体をアセンブルして、`g850asm` が断るものを全部出す（`ASM040` など） | 行番号、括弧、文の形、本体にない文字、飛び先など（`G850001` など） |
| 候補 | 命令、疑似命令、レジスタ、条件、ラベル、`EQU`、`g850.inc` の名前 | 命令、関数、変数、行番号、ラベル |
| 説明（マウスを乗せる） | 命令の働きと形と変わるフラグ、`g850.inc` の名前の入り口と出口、ラベルと `EQU` の行のコメント（なければ、すぐ上のコメントの行） | 命令と関数の書き方 |
| 定義へ移動（Ctrl+クリック、F12） | ラベル、`EQU`、`INCLUDE` のファイル。`INCBIN` のファイル名もリンクになる | − |

`.inc` の中では、そのファイルを `INCLUDE` している別のソースのラベルも候補に出ます（ソース）。拡張の INCLUDE ファイルのルーチンは、名前の上の行に「何をするか、壊すもの」を書いてあるので、`CALL text_draw` の `text_draw` にマウスを乗せると、その説明が出ます。2 つ目のオペランドのレジスタの候補は、アセンブラが受け付けるものだけです（`ADD IX,` に `IY` を、`LD H,` に `IXH` を出さない。テスト「assembly completion」）。

BASIC の文字列やコメントに本体にない文字（全角の文字、`♥` など）があると、`g850 lint` と間違いの表示は警告（`G850008`）にしますが、F5、`g850 run`、テストはその行を本体に入れられないので、そこで止まります。`g850 bin` はその文字を省いて書きます。本体で使う文字だけにするか、`CHR$` で書いてください（[24 章](24_BASIC_FILES.md)）。

編集の機能の細かい説明は [20 章](20_EDITOR.md)、BASIC は [23 章](23_BASIC.md)と [24 章](24_BASIC_FILES.md)にあります。

## 17.6 F5 で動かす

ASM、BASIC、C のファイルを開いて `F5`（または右上の「エミュレータでデバッグ」）を押すと、`launch.json` がなくても動きます（ソース）。デバッグの細かい説明は [21 章](21_DEBUG.md)にあります。

### ASM

1. エディタの中の文字（保存していなくてもよい）をアセンブルする。エラーがあればデバッグコンソールに出して止まる。
2. エミュレータを起動し、RAM を消して BASIC の RUN モードにする。
3. プログラムが 0100h からの機械語の領域にあれば、足りない分をモニタの `USER` で確保してから書き込む。
4. BASIC のプロンプトで `CALL 番地` を打って動かす。ルーチンが `RET` すると BASIC に戻る。

デバッグコンソールには、こう出ます（実験。`g850 run` の出力で確かめた）。

```text
G850V/VS（ROM 352KB、22 頁、液晶 144×48）
初期化して BASIC の RUN モードにしました。
機械語の領域を 31h バイト確保しました（0100〜0130、モニタの USER）。
0100〜0130 に 49 バイト書き込みました。
```

始める番地は、`END ラベル` の番地、`START`、`MAIN`、先頭の順に決まります。

本体の内蔵アセンブラのために書いたソース（行番号のあるもの、`; syntax: builtin` の注釈のあるもの）も同じに動かせます。`launch.json` の `assembler` か設定 `pcG850.asm.assembler` を `builtin` にすると、1 と 3 の代わりに、ソースを TEXT に入れて本体のアセンブラで組みます。本体のエラーは問題のビューにファイルの行で出ます（[33 章](33_BUILTIN_ASM.md)。ソース、実験）。

SDCC の sdasz80 の書式のソース（`.s`）は、1 の代わりに SDCC の `sdasz80` と `sdldz80` で組み、できた Intel HEX を書き込みます。sdasz80 のエラーは問題のビューにファイルの行で出ます。SDCC は自分で入れます（[34 章](34_SDAS.md)。ソース、実験）。

| 操作 | 働き |
|---|---|
| ブレークポイント（行の左をクリック） | その行（命令がなければ次の命令）で止まる。逆アセンブリにも置ける |
| 続行（F5）、ステップオーバー（F10）、ステップイン（F11）、ステップアウト（Shift+F11） | 命令ごと。ステップオーバーは `CALL`、`RST` を飛ばす |
| 変数 | 「レジスタ」（16 進と 10 進、フラグ CY PV Z S、HALT・IFF1・IM・ROM の頁、サイクル数）、「シンボル」（ラベルの番地とそこからの 4 バイト、`EQU`） |
| ウォッチ | `HL`、`CY`、`[&H7000]`、`(LABEL):2`、`LABEL+2` など |
| 書き換え | 変数の一覧でレジスタ、フラグ、ラベルの所のバイトを直す |
| 呼び出し履歴 | 今の場所と、`CALL` した所。割り込みには「（割り込み）」 |
| メモリ | 16 ビットのレジスタやラベルの横の印から、VS Code のメモリの表示で開く |

### BASIC

1. エミュレータを起動し、プログラムを、本体で打ったのと同じ形で RAM に直接入れる（今のプログラムと置き換わる）。
2. `RUN` を打ち、最初の行の始まりで、ROM が行を始める所を覚える。
3. ブレークポイントの行の始まりで止まる。

デバッグコンソールには「RUN しました（ROM の行の始まり A625h、行の先頭を 2 回読む ROM）。」のように出ます（ソース）。

| 操作 | 働き |
|---|---|
| ブレークポイント | その行かその下にある BASIC の行の始まりで止まる |
| ステップ（F10、F11） | 次に始まった行で止まる（`GOTO`、`NEXT`、`GOSUB` で飛んだ先でも） |
| ステップアウト | `GOSUB` の戻りは追わず、次のブレークポイントまで |
| 一時停止 | 次の行の始まりで止まる。`INPUT` などで待っているときは、もう一度押すとその場で止まる |
| 変数 | A〜Z（プログラムに出てくるものと 0 でないもの）、2 文字の変数、配列 |
| 書き換え | 行の始まりで止まっているときだけ。数は 10 桁、文字列は入る長さまで |

1 行の中の文ごとには止まれません。ステップで止まる順の例は[設計 9.4](../design/09_DEBUGGER.md#94-basic) にあります。PC-G850V・G850S・G815・G813・G802 の ROM で、同じプログラムが同じ順に止まることを確かめました（実験）。

### C

`.c` は、z88dk の C としてビルドするか、本体の C で動かします。どちらにするかは `launch.json` の `compiler`、設定 `pcG850.c.compiler`、ソースの中身で決まります（[32 章](32_BUILTIN_C.md) §32.2）。

**本体の C** では、開いた `.c` を TEXT に、`#include "…"` で読むファイルを RAM ディスクに入れ、C のメニューの `G` でコンパイルして動かします。実行だけで、ブレークポイントとステップは使えません。コンパイルの間違いは、`#include` したファイルの中のものも、そのファイルと行で問題のビューに出ます（[32 章](32_BUILTIN_C.md)。ソース、実験）。

**z88dk の C** は、別に入れた z88dk の `zcc` でビルドします（[30 章](30_Z88DK.md)）。細かい説明は [31 章](31_C_DEBUG.md)にあります。

1. 保存した `.c` を `zcc +g800` でビルドする（`F5` では `-debug` を付ける）。間違いは問題のビューとデバッグコンソールに出して止まる。
2. ASM と同じく、機械語の領域を確保して書き込み、`CALL &H200` を打つ。
3. ブレークポイントの C の行で止まる。

| 操作 | 働き |
|---|---|
| ブレークポイント | C の行（コードがなければ次のコードのある行）で止まる |
| ステップ（F10、F11、Shift+F11） | C の行ごと。`printf` などのライブラリには入らない |
| 変数 | 「ローカル（関数の名前）」「グローバル」「レジスタ」。構造体、配列、ポインタを開ける |
| ウォッチ | `table[2]`、`spot.x`、`p->x`、`*p`、`&x`。C でなければ ASM の書き方 |
| 呼び出し履歴 | 関数の名前と C の行 |

（ソース。動きは拡張のテスト「C: the debug adapter」で確かめた。実験）

### launch.json

いつも同じファイルを動かすとき、ほかの ROM で動かすときは、`.vscode/launch.json` を作ります。「構成の追加」で「PC-G850: BASIC の CALL で実行」、「PC-G850: ルーチンを直接呼ぶ」、「PC-G850: 本体の C で実行」のひな形を選べます。

| 項目 | 内容 |
|---|---|
| `type` | `pc-g850` |
| `request` | `launch` |
| `program` | ソース。`.bas`（`.basic` も）なら BASIC、`.c` なら C、ほかは ASM |
| `entry` | （ASM）始めるラベルか番地（`&H100` など） |
| `mode` | （ASM）`basic`（既定。BASIC のプロンプトで `CALL` を打つ）か `direct`（戻り先を積んで直接飛ぶ） |
| `registers` | （ASM、`direct`）呼ぶ前のレジスタ。例 `{"A": 3, "HL": "&H7000", "CY": 1}` |
| `memory` | （ASM）始める前に書くメモリ。番地 → バイトの配列か文字列 |
| `stopOnEntry` | 入口（BASIC は最初の行）で止める |
| `stopOnReturn` | （ASM、`direct`）ルーチンが戻ったら止める |
| `rom` | ROM（省くと、INCLUDE から決めた機種の ROM か `pcG850.romPath`） |
| `state` | 起動の代わりに読む、エミュレータの状態ファイル（`*.g850state`） |
| `speed` | 速さ（省くと `pcG850.speed`） |
| `compiler` | （C）`auto`、`builtin`（本体の C）、`z88dk`。省くと `pcG850.c.compiler` |
| `syntax` | （ASM）`auto`、`builtin`（内蔵アセンブラの書式）、`g850asm`、`sdas`（SDCC の sdasz80 で組む）。省くと `pcG850.asm.syntax` |
| `assembler` | （ASM）`g850asm`、`builtin`（TEXT に入れて本体のアセンブラで組む）。省くと `pcG850.asm.assembler` |

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "pc-g850",
      "request": "launch",
      "name": "MUL16 を直接呼ぶ",
      "program": "${workspaceFolder}/add.asm",
      "mode": "direct",
      "entry": "MUL16",
      "registers": { "BC": 300, "DE": 200 },
      "stopOnEntry": true,
      "stopOnReturn": true
    },
    {
      "type": "pc-g850",
      "request": "launch",
      "name": "PC-G815 で BASIC",
      "program": "${workspaceFolder}/sum.bas",
      "rom": "D:\\MyROM\\PC-G815.ROM"
    }
  ]
}
```

`direct` で戻ると、デバッグコンソールに「ルーチンから戻りました: A=… BC=… DE=… HL=… CY=… Z=…」と出ます（ソース）。この `launch.json` は、項目の名前を `package.json` と照らしただけで、画面では動かしていません。

## 17.7 パネルとデバッグ画面

パネルとデバッグ画面の細かい説明は [21 章](21_DEBUG.md)にあります。

**エミュレータのパネル**（「エミュレータを開く」、デバッグを始めたときも開く）は、液晶とキーを並べたものです。本体の絵（形、色、印字、キーの配置）は PC-G850 エミュレータと同じで、外観は設定 `pcG850.appearance` で選べます（ソース）。開いたときは液晶だけを出す「画面だけ」の表示で、上の「表示」で「本体」に切り替えると本体の絵とキーが出ます。キーをクリックして押すのは「本体」の表示のときです（ソース）。

| できること | 内容 |
|---|---|
| キー | 画面のキーをクリック、PC のキーボード、文字の送信 |
| ボタン | 実行、一時停止、リセット、速さ、液晶の文字のコピー、デバッグ画面 |
| 一覧 | BASIC の変数、レジスタ、デバッグ中の ASM のラベル。動かしたままでも読める |
| ウォッチ | BASIC の変数（`A`、`B$`、`P(1)`）、レジスタ、`[番地]`。ワークスペースごとに覚える |

デバッグしていないときのパネルは、自分用のエミュレータを BASIC のプロンプトで動かしています。デバッグを始めると、そのデバッグのエミュレータを映します（ソース）。

**デバッグ画面**（「デバッグ画面を開く」）は、PC-G850 エミュレータのデバッグ画面と同じ並びです。Z80 のレジスタとフラグ、メモリマップ（機械語の領域、ファイル、BASIC のプログラム、空き、変数、ワーク、ROM の頁）、64 KB の HEX 表示（RAM だけ書き換えられる）、BIN の読み込みと書き出しがあります（ソース）。

## 17.8 テンプレートとドット絵

「新しいプログラムを作成」で選べるテンプレートです。名前は英字で始まる 8 文字までの英数字と `_` です（ソース）。

| テンプレート | 内容 | 作るファイル |
|---|---|---|
| BASIC のプログラム | 数当て（INPUT、RND、IF、GOTO） | `.bas` |
| C のプログラム | 1 から 10 までを足す関数と大域変数、`printf`。z88dk の `zcc` でビルドする（[31 章](31_C_DEBUG.md)） | `.c` |
| 本体の C のプログラム | 二乗の表を出してキーを待つ。関数を `#include "…"` のファイルに分けてある。本体の C で動かす（[32 章](32_BUILTIN_C.md)） | `.c`、`.h` |
| キャラクタを動かすゲーム | 背景、キャラクタ、キー、当たり判定、点数、音。`screen.inc`、`sprite.inc`、`pad.inc`、`game.inc`、`random.inc` を使う（[28 章](28_GAME.md)） | `.asm`、`.lcd`、`.spr` 2 つ |
| 絵を表示する | 絵を ROM の `WRPSTR` で出してキーを待つ | `.asm`、`.lcd` |
| BASIC から呼ぶルーチン | POKE / PEEK で値を受け渡す機械語と、`CALL &H100` で呼ぶ BASIC | `.asm`、`.bas` |
| 文字を表示 | ROM の `PRINT` で 1 行出す | `.asm` |
| 最小 | BASIC へ戻るだけの機械語 | `.asm` |

どのテンプレートもアセンブルでき、エミュレータで動くことをテストで確かめています（設計 [12.3](../design/12_EXTENSION_BUILD_TEST_RELEASE.md#123-テスト)）。C のテンプレートは、`zcc` があるときに日本語と英語の両方でビルドできることを確かめています（テスト「builds the template of a new C program, in both languages」。実験）。本体の C のテンプレートは、本体に入れられない文字が無いことをテストで、動いてキーで終わることを `g850 test` で確かめました（実験）。テンプレートより大きな例は、リポジトリの `Samples`（[27 章](27_SAMPLES.md)）にあります。ゲームの作り方は [28 章](28_GAME.md)です。

**ドットエディタ**は `.lcd`、`.pixels`、`.spr` を開くと出ます。

| ファイル | 中身 |
|---|---|
| `.lcd`（864 バイト） | 液晶の 144 × 48 の絵。液晶の表示 RAM と同じ並びなので、`WRPSTR` や `screen.inc` でそのまま出せる |
| `.pixels`（6912 バイト） | 同じ絵を 1 ドット 1 バイトで |
| `.spr` | キャラクタ。幅 1〜64、高さ 8〜32、コマ、マスク（透明、点灯、消灯の 3 つの状態） |

絵は拡大して点を打ち、図形、選択と移動、文字入れ、画像の読み込み、PNG への保存、`DB` や `GPRINT` の形でのコピーができます。使い方の細かい説明は [22 章](22_DOT_EDITOR.md)にあります。バイトの並びは[設計 7.4](../design/07_VSCODE_EXTENSION.md#74-ドットエディタ) にあります。ソースからは `INCBIN "title.lcd"` で読み込みます。

## 17.9 表示の言語とアイコン

VS Code の表示言語が日本語なら日本語、それ以外は英語です（ソース）。

エクスプローラーでは、ASM（`.asm` `.s` `.inc`）、BASIC（`.bas`）、絵（`.lcd` `.pixels` `.spr`）のファイルに、拡張のアイコン（`media/file-asm.svg`、`file-basic.svg`、`file-lcd.svg`）が付きます（`package.json` の `languages`）。拡張そのもののアイコンは `media/icon.png` です。アイコンの絵は `scripts/icons.js` が四角の組み合わせから作ります。

## 17.10 困ったとき

| 症状 | 確かめること |
|---|---|
| 「PC-G850 エミュレータのフォルダを設定 pcG850.emulatorPath に指定してください」 | 「フォルダを選択」で、`g850core.dll` と `rom` のあるフォルダを選ぶ |
| 「デバッグサーバー g850dbg.exe が見つかりません」 | 拡張のフォルダで `npm run build:server` |
| 「この g850core.dll にはデバッグ用の関数 … がありません」 | 古いエミュレータ。新しいものの `g850core.dll` にする |
| 「エミュレータとの連携は今のところ Windows だけで動きます。」 | Windows 以外では、編集、ドットエディタ、`g850 asm` などだけ使える |
| 「… は RAM（0000h〜7FFFh）に収まりません。ORG を確かめてください。」 | `ORG` が 8000h 以上か、プログラムが RAM を越えている |
| 「機械語の領域を … 確保できませんでした」 | BASIC のプログラムやファイルが大きく、空きが足りない。そのまま書くので、上書きされることがある |
| 「BASIC の RUN モードではないため CALL を打てません。」 | 状態ファイルから始めたときなど。パネルで BASIC キーを押してから `CALL` する |
| BASIC で「RUN で最初の行 … に着きませんでした」 | プログラムの最初の行より前でエラーになった。画面の文字を見る |
| 変数を書き換えられない | 行の始まりで止まっているときだけ書き換えられる |
| ほかのフォルダを開くと設定が効かない | 信頼していないフォルダでは、場所の設定を使わない。フォルダを信頼するか、利用者の設定に書く |

## まとめ

- 編集、ドットエディタ、テンプレートは VS Code だけで使える。エミュレータは Windows と、自分の ROM が要る。
- まず「PC-G850: 環境を確認」。
- ASM は `CALL` で、BASIC は `RUN` で動き、どちらも F5 で止めて調べられる。C は z88dk の `zcc` でビルドして `CALL &H200` で動き、C の行で止められる。本体の C は TEXT と RAM ディスクに入れて `G` で動かす（実行だけ）。内蔵アセンブラのソースは本体のアセンブラでも組める。sdasz80 の書式のソースは SDCC で組んで動かす。
- 細かいことは `launch.json` で決める。

## 根拠の印

| 印 | 意味 |
|---|---|
| （実験） | この章を書いた Windows 11 の PC で動かして確かめた |
| （ソース） | 拡張のソース（`VSCodeExtensions/pc-g850-devtools`）を読んで確かめた。画面では試していない |
| （`package.json`） | 拡張の `package.json` に書いてある |

## 次に読むもの

- [テスト](18_TESTS.md): `*.g850test.json` でルーチンを確かめる
- [INCLUDE ファイル](26_INCLUDE_FILES.md)、[サンプル](27_SAMPLES.md)、[ゲームを作る](28_GAME.md)
- [コマンド g850](19_COMMAND_LINE_G850.md): ターミナルや AI から使う
- [C を VS Code で動かし、デバッグする](31_C_DEBUG.md): z88dk の C
- [本体の C を VS Code で動かす](32_BUILTIN_C.md): 本体内蔵の C
- [本体のアセンブラのソースを扱う](33_BUILTIN_ASM.md): 内蔵アセンブラの書式と、本体のアセンブラで組んで動かす
- [SDCC の sdasz80 で書く](34_SDAS.md): sdasz80 の書式のソース
- [設計 6 章](../design/06_EXTENSION_ARCHITECTURE.md): 作り
