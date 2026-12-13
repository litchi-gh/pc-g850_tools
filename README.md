# pc-g850_tools

SHARP PC-G850 シリーズ（PC-G850・G850S・G850V・G850VS、CPU は Z80）の機械語を PC で作り、読むためのツールです。[pc-e500_tools](https://github.com/litchi-gh/pc-e500_tools) と同じ作りです。シャープ株式会社とは関係のない、個人が作った非公式のツールです。

**初めての方は[クイックスタート](docs/tools/04_QUICKSTART.md)から読んでください。** VS Code でゲームを作ってエミュレータで動かし、実機へ送るまでを、Windows、Linux、macOS ごとに書いています。

![全体像: ソース、g850asm、BIN と HEX、エミュレータと実機、g850dasm、文書](docs/images/overview.svg)

![VS Code で動かしているところ](docs/images/quickstart/r_run.png)

| ツール | 内容 |
|---|---|
| [g850asm](Assembler/README.md) | クロスアセンブラ。Z80 の全命令（ザイログの書き方）。出力は BIN と Intel HEX。本体の内蔵アセンブラの書式も、本体と同じバイトに組める（`--syntax builtin`） |
| [g850dasm / G850Disassembler](DisAssembler/README.md) | 逆アセンブラ。Z80 の BIN、Intel HEX、PC-G850 の ROM（頁ごと）を、アセンブルし直せる ASM に戻す |
| [PC-G850 開発ツール（VS Code 拡張）](VSCodeExtensions/pc-g850-devtools/README.md) | ASM と BASIC の間違いの表示、候補、説明。エミュレータでの実行とデバッグ（ASM、BASIC、C）、テスト（`*.g850test.json`）、ドットエディタ（`.lcd`、`.spr`）、テンプレート。コマンド `g850` |
| [g850dbg](VSCodeExtensions/pc-g850-devtools/server/README.md) | 拡張が使うデバッグサーバー。PC-G850 エミュレータのコア `g850core.dll` を実行時に読み込んで動かす |
| [スキル pc-g850](skills/pc-g850/SKILL.md) | Claude Code や Codex などの AI アシスタント向けの案内（`g850 skill`、`g850 guide`、`g850 setup`） |
| [G850Transfer](Transfer/README.md) | PC と本体（PC-G850 シリーズ、PC-E200 / E220、PC-G815 シリーズ）の間で、BASIC と機械語を 11 ピンの SIO で送り受けする Windows のアプリ。機種は「PC-G850 系」と「それ以外」の 2 択で、本体ですることを画面に出す（使い方は [かんたんガイド](Transfer/docs/GUIDE.md)）。PC-G850VS の実機で転送が動いた（利用者の確認）。ほかの機種は実機で未確認 |
| [G850RomDump](RomDump/README.md) | 実機の内蔵 ROM を 11 ピンの SIO で PC に取り出し、エミュレータで使える ROM ファイルにする Windows のアプリ（使い方は [手順書](RomDump/docs/GUIDE.md)） |
| [サンプル](Samples/README.md) | 講座の例 15 本、基本、レシピ集、INCLUDE ファイルのデモ、内蔵アセンブラの書式、SDCC の sdasz80 の書式、BASIC、C。どれもテスト付きで、PC-G850V の ROM で通る（C は z88dk があるとき） |

```powershell
g850asm sum.asm                              # sum.bin を作る
g850dasm sum.bin --org 100 -o sum_dis.asm
g850dasm PC-G850.ROM -o rom\g850.asm         # ROM の全頁を頁ごとに
```

`g850asm` と `g850dasm` の入れ方は、下の「入れ方」にあります。

逆アセンブラの出力は、アセンブルし直すと元のバイト列と 1 バイトも違いません。

C で書くときは、別に入れた z88dk の `zcc +g800` が書き出す `.ihx` を、エミュレータ、`g850 run`、送り受けのアプリ、逆アセンブラでそのまま使えます（[z88dk の C を動かす](docs/tools/30_Z88DK.md)）。VS Code 拡張では、`.c` を開いて `F5` を押すとビルドして動かし、C の行で止めて変数を見られます（[C を VS Code で動かし、デバッグする](docs/tools/31_C_DEBUG.md)）。本体内蔵の C のプログラムも、TEXT と RAM ディスクに入れてエミュレータで動かせます（[本体の C を VS Code で動かす](docs/tools/32_BUILTIN_C.md)）。本体の内蔵アセンブラのソース（行番号のあるもの）も、`g850asm` で本体と同じバイトに組めるほか、TEXT に入れて本体のアセンブラで組んでから動かせます（[本体のアセンブラのソースを扱う](docs/tools/33_BUILTIN_ASM.md)）。SDCC の `sdasz80` の書式のソース（`.s`）は、VS Code 拡張と `g850` が、別に入れた SDCC の `sdasz80` と `sdldz80` で組んで動かします（[SDCC の sdasz80 で書く](docs/tools/34_SDAS.md)）。

## 文書

[docs/](docs/README.md) に、本体の使い方をまとめた[マニュアル](docs/manual/README.md)、[Z80 アセンブラ講座](docs/course/README.md)、[ツールの詳しい使い方](docs/tools/README.md)、CPU、I/O ポート、液晶、ROM、ワークエリアなどの[解析](docs/analysis/README.md)があります。

変更の記録は [CHANGELOG.md](CHANGELOG.md)（VS Code 拡張は[拡張の CHANGELOG.md](VSCodeExtensions/pc-g850-devtools/CHANGELOG.md)）にあります。

## 入れ方

| 使うもの | 入れ方 |
|---|---|
| VS Code 拡張「PC-G850 開発ツール」 | Visual Studio Marketplace と Open VSX にあります（`litchi-gh.pc-g850-devtools`）。VSIX は [Releases](https://github.com/litchi-gh/pc-g850_tools/releases) にもあります。手順はクイックスタートの 4.2 です。アセンブラと逆アセンブラも入っていて、ターミナルでは `g850 asm`、`g850 dis` で使えます |
| コマンド `g850` だけ | npm の `pc-g850-tools`（[コマンド g850 と AI](docs/tools/19_COMMAND_LINE_G850.md)） |
| `G850Transfer`、`G850RomDump`（Windows） | [Releases](https://github.com/litchi-gh/pc-g850_tools/releases) の `G850Transfer-win-x64.zip`、`G850RomDump-win-x64.zip` を展開します。手順は [送り受けのアプリ 29.1](docs/tools/29_TRANSFER_APP.md#291-入れ方と起動) と [G850RomDump の README](RomDump/README.md#入れ方) にあります |
| `g850asm`、`g850dasm`、`G850Disassembler` だけ | OS に合う配布物（[Releases](https://github.com/litchi-gh/pc-g850_tools/releases) の `pc-g850-tools-<種類>`）を展開して PATH に足します。.NET も Git も要りません。手順は [Windows](docs/tools/05_INSTALL_WINDOWS.md)、[Linux](docs/tools/06_INSTALL_LINUX.md)、[macOS](docs/tools/07_INSTALL_MACOS.md) の章にあります |

ROM はどれにも入っていません。エミュレータで動かすときは、自分の本体から吸い出したものを使います。

## ソースから作る

ツールを直す人向けです。.NET 10 SDK を使います。各フォルダの `build.cmd`（Linux / macOS は `build.sh`）が、自動テストを動かしてから `app/` に実行ファイルを作ります。

```powershell
.\Assembler\build.cmd
.\DisAssembler\build.cmd
```

配る zip と tar.gz は `scripts\package-tools.ps1` が `dist/` に作ります（`dist/` はリポジトリに入れません）。くわしくは [テスト、ビルド、配布](docs/design/05_BUILD_TEST_RELEASE.md) にあります。

## VS Code で使う

```powershell
cd VSCodeExtensions\pc-g850-devtools
npm ci
node node_modules/typescript/bin/tsc -p .
npm run build:server
node --test "out/test/**/*.test.js"
```

VSIX は `npm run package`、コマンド `g850` だけの npm のパッケージは `npm run package:npm` で作ります。拡張の INCLUDE ファイル（ゲーム用のルーチンなど）は [INCLUDE ファイル](docs/tools/26_INCLUDE_FILES.md)、サンプルは [サンプル](docs/tools/27_SAMPLES.md)（`g850 test Samples`）、ゲームの作り方は [ゲームを作る](docs/tools/28_GAME.md) にあります。入れ方、設定、デバッグは[VS Code 拡張の使い方](docs/tools/17_VSCODE_EXTENSION.md)、テストは[テスト](docs/tools/18_TESTS.md)、ターミナルと AI からの使い方は[コマンド g850 と AI](docs/tools/19_COMMAND_LINE_G850.md)、作りは[設計 6〜12 章](docs/design/README.md)にあります。エミュレータでの実行とデバッグは Windows だけです。

## エミュレータで動かす

PC-G850 エミュレータ（別に配っているもの）のデバッグ画面（Ctrl+D）で、`g850asm` が作った BIN をメモリに読み込めます。VS Code 拡張は、エミュレータのコア（`g850core.dll`）と ROM を使って、ソースから直接動かします。

## ライセンス

[MIT License](LICENSE) です（`VSCodeExtensions/pc-g850-devtools` も同じ MIT で、著作権表示は同じフォルダの [LICENSE](VSCodeExtensions/pc-g850-devtools/LICENSE) のとおりです）。

次のものはこのライセンスの対象ではありません。

- ROM と操作説明書: ROM の中身とシャープの資料の権利は、それぞれの権利者のものです。このリポジトリに ROM のイメージは入れていません。吸い出した ROM は公開や配布をしないでください。
- 参考資料の内容: [解析](docs/analysis/README.md)は、ユーザーガイド、解析資料、実験などを根拠にしています（出典は各文書にあります）。元の資料の権利はそれぞれの権利者のものです。
- 製品名: SHARP、PC-G850 などの名前は、それぞれの権利者の商標または製品名です。
- エミュレータのコア: `g850core.dll` は GPL-2.0-or-later の別のプログラムで、拡張には入っていません。`g850dbg` が実行するときに利用者のものを読み込みます。
- 配布物の実行ファイル: .NET のランタイムを中に持ち、.NET のライセンス（MIT）とその第三者通知に従います（配布物の `third_party/dotnet/`）。
