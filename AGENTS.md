# pc-g850_tools

SHARP PC-G850 シリーズ（CPU は Z80）のプログラムを PC で作るツールです。AI アシスタント（Claude Code、Codex など）向けの案内です。

## ツール

| 場所 | 内容 | 確かめ方 |
|---|---|---|
| `Assembler` | `g850asm`（C#） | `Assembler/build.cmd -TestOnly`（`dotnet run --project Assembler/tests/G850Assembler.Tests -c Release`） |
| `DisAssembler` | `g850dasm`、`G850Disassembler`（C#）。Core は `G850Assembler.Core` を参照する | `DisAssembler/build.cmd -TestOnly` |
| `Transfer` | `G850Transfer`（C#、Windows Forms）。BASIC と機械語の送り受けと、本体のアセンブラ・C のソースを送ること。Core は `G850Assembler.Core` を参照する。機種の 2 択（PC-G850 系とそれ以外）は `PocketModel.cs`、画面の文は `Guide.cs`。`IntelHex.cs`、`HexReceiver.cs` は RomDump の写し。作りは `docs/design/13`、使い方は `docs/tools/29`、初めての人向けは `Transfer/docs/GUIDE.md` | `Transfer/build.cmd -TestOnly`（エミュレータの部分は、隣の `Emulator/app` か `G850_CORE`・`G850_ROM_DIR` がないと飛ぶ） |
| `RomDump` | `G850RomDump`（C#、Windows Forms）。実機の ROM を 11 ピンの SIO で吸い出して ROM ファイルにする。補助プログラムのアセンブルに `G850Assembler.Core` を参照する。使い方は `RomDump/README.md`、`RomDump/docs/GUIDE.md` | `RomDump/build.cmd -TestOnly`（アセンブラのテストも動かす） |
| `docs` | `manual`（本体の使い方。英語のユーザーガイドをまとめ直したもの）、`course`（Z80 アセンブラ講座）、`tools`（ツールの使い方）、`analysis`（解析）、`design`（設計） | リンク、Mermaid。例のソースは g850asm でアセンブルして確かめる |
| `Assembler/include` | `g850.inc`（ROM の番地の名前）。作り方は `docs/design/04_INCLUDE_FILES.md`。`e200.inc`（PC-E200 / E220）、`g815.inc`（PC-G815）は `docs/design/10` の 10.12 | 全部の名前を使うソースがアセンブルできること |
| `VSCodeExtensions/pc-g850-devtools` | VS Code 拡張（TypeScript）。診断、候補、デバッガー（ASM、BASIC、C）、テスト（`*.g850test.json`）、ドットエディタ、コマンド `g850`（`bin/`、`src/cli/`）。`inc/` は INCLUDE ファイル 18 個（PC-G850 用 10 個と、PC-E200 / E220・PC-G815 用 8 個。`g850.inc`、`e200.inc`、`g815.inc` は `Assembler/include` の写し。使い方は `docs/tools/26`）。ASM が `e200.inc`・`g815.inc` を INCLUDE すると、その機種の ROM で動かす（`src/emu/machineGuess.ts`）。`examples/` は F5 で開く小さな例。`inc/sdas` は SDCC の sdasz80 の書式の INCLUDE ファイル 3 個（`g850.inc`、`hardware.inc`、`keycode.inc` から `scripts/sdas-includes.js` が作る。手で直さない）。sdasz80 の書式（`.s`）は SDCC（別に入れる）の `sdasz80`・`sdldz80` で組んで動かし、エディタの検査は `src/asm/sdasSyntax.ts`（使い方は `docs/tools/34`、作りは `docs/design/14`）。`scripts/npm-package.js` が npm のパッケージ、`scripts/icons.js` がアイコンを作る。作りは `docs/design/06`〜`12`、`14` | そのフォルダで `node node_modules/typescript/bin/tsc -p .`、`node --test "out/test/**/*.test.js"`（エミュレータを使うテストは、隣の `Emulator` か `G850_CORE`・`G850_ROM` がないと飛ぶ。SDCC と比べるテストは `sdasz80` がないと飛ぶ）、`bin\g850.cmd --help`。`inc/g850.inc`、`hardware.inc`、`keycode.inc` を直したら `node scripts/sdas-includes.js` |
| `VSCodeExtensions/pc-g850-devtools/server` | `g850dbg`（C#）。エミュレータのコア `g850core.dll`（GPL、別配布）を実行時に読み込む。使い方は `server/README.md`、作りは `docs/design/08_DEBUG_SERVER.md` | 拡張のフォルダで `npm run build:server`（`out/server/` に作る）、拡張のテスト「emulator (g850dbg)」 |
| `skills/pc-g850` | AI アシスタント向けのスキル。`g850 guide`、`g850 skill`、VSIX が使う | 拡張のテスト「skill」（リンク先が実在するか） |
| `Samples` | サンプル（`Assembler/Tutorial`、`Basics`、`Recipes`、`ScreenDemo`、`E200`、`G815`、`BuiltinAsm`、`Sdas`、`BASIC/Curves`、`MachineCode`、`C`）。どれも `*.g850test.json` 付き（`E200`、`G815` はその機種の ROM で動く。`BuiltinAsm` は本体のアセンブラで組んでから動く。`Sdas` は SDCC の sdasz80 で作る）。説明は `docs/tools/27` | `g850 test Samples`（127 件。`zcc` がなければ 123 件、sdasz80 がなければ 122 件、どちらもなければ 118 件）、拡張のテスト「examples and samples」。期待する絵（`.lcd`）に ROM の字を入れない |

作りは [pc-e500_tools](../../PockeCom_PC-E500/pc-e500_tools) の `e500asm` / `e500dasm` に合わせています。オプション、出力の形、「逆アセンブルした行は必ずアセンブラで照合し、違えば DB にする」決まりも同じです。

- 命令を足したり直したりしたら、`InstructionEncoder.cs`（アセンブラ）と `Decoder.cs`（逆アセンブラ）の両方を見て、両方のテストを動かす。
- 逆アセンブラの出力は、どんな入力でもアセンブルし直すと元のバイト列と同じになること（テストの `RoundTrip`）。
- 拡張の中のアセンブラ・逆アセンブラ（`src/asm/`）は C# のものの移植。C# 側を直したら拡張の側も直し、テスト「parity with g850asm」を通す。
- 拡張は [pc-e500_tools](../../PockeCom_PC-E500/pc-e500_tools) の `pc-e500-devtools` を写して作り直したもの。ファイルの 1 行目の「Copied from …」を消さない。
- 拡張とツールは MIT。エミュレータのコアと ROM は拡張にも VSIX にも入れない。VSIX と npm の tgz（`npm-dist/`）はリポジトリに入れない。
- 配る zip と tar.gz（`g850asm`、`g850dasm`、Windows は `G850Disassembler` も。.NET を中に持つ 1 つのファイル）と、Windows のアプリの zip（`G850Transfer-win-x64.zip`、`G850RomDump-win-x64.zip`）は `scripts/package-tools.ps1` が `dist/` に作る。名前に版を入れない（`releases/latest/download/` で取るため）。`dist/` はリポジトリに入れない。中に入れる .NET のライセンスは `third_party/dotnet/`。使い方は `docs/tools/05`〜`07` の「取って展開する」（5.2、6.2、7.2）。
- G850RomDump と G850Transfer のアイコン（各 `src/*.Gui/app.ico`。exe とウィンドウの両方に使う）は `scripts/app-icons.js` が作る（`node scripts/app-icons.js`）。絵を変えるときはこのスクリプトを直して作り直す。
- INCLUDE ファイルを足したり変えたりしたら、`docs/design/10` と `docs/tools/26` と、拡張のテスト「include files」「e200.inc and g815.inc」「examples and samples」を見る。
- sdasz80 の書式は C# の `g850asm` に入れていない（sdasz80 そのものを使う）。拡張の `src/asm/sdasSyntax.ts` を直したら、テスト「sdas: parity with sdasz80 and sdldz80」（SDCC があるとき）を通す。SDCC と、その出力（`.rel`、`.lst`、`.rst`、`.ihx` など）はリポジトリに入れない。

## 決まり

- ROM、操作説明書、ユーザーガイド、解析資料の中身（画像、逆アセンブル結果、本文の写し）を入れない。ROM で試すときの出力はリポジトリの外に置く。文書は自分の言葉でまとめ直し、例は自分で作る。
- 文書には根拠（ユーザーガイド p.N、解析資料第 6 版、ROM、実験）を付ける。書き方は `docs/README.md`。
- 個人の名前や PC のパスを書かない。
- 文書は日本語（です・ます体）。
- 機種や ROM で違うことは、動かすか ROM を読んで確かめてから書く。
- UTF-8、改行は LF（`.cmd` は CRLF）。Windows PowerShell 5.1 の `Get-Content` / `Set-Content` で書き換えない（文字が壊れる）。
