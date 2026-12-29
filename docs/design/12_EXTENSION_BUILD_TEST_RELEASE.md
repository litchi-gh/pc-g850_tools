# 12. テスト、ビルド、配布（拡張）

この章は、VS Code 拡張 `pc-g850-devtools` を作り、確かめ、VSIX にして配るまでの手順です。どのテストが何を守っているかを知っておくと、直したあとに「どこまで動かせば安心か」を自分で決められます。アセンブラと逆アセンブラの章は [5 章](05_BUILD_TEST_RELEASE.md)です。

[目次へ戻る](README.md)

## この章で分かること

- 何を入れれば、何を作れるか
- コンパイル、`g850dbg` のビルド、テストのコマンド
- 69 組 280 件のテストが何を守っているか、エミュレータや SDCC、z88dk がないと何が飛ぶか
- 直したときに動かすもの
- 版の番号、VSIX の中身、配る前にすること

（実験）は、2026-12-01、2026-12-02、2026-12-04 に Windows 11、Node.js 24.22.1、.NET SDK 10.0.402 で動かして確かめたものです。

## 12.1 必要なもの

| 対象 | 必要なもの |
|---|---|
| コンパイル、エミュレータのいらないテスト | Node.js（`@types/node` は 22 系。手元は 24.22.1）と、`npm install` で入る部品（`typescript`、`@types/vscode`、`@vscode/vsce`） |
| `g850dbg` | .NET 10 SDK（`dotnet build`）。動かすだけなら .NET 10 のランタイム |
| エミュレータを使うテスト | Windows、PC-G850 エミュレータの `g850core.dll`（デバッグ用の関数があるもの）、ROM |
| テンプレートと INCLUDE ファイルを動かすテスト | エミュレータのコマンドライン `pokecom-g850.exe` |
| `g850asm` と比べるテスト | .NET 10 SDK（テストが `Assembler/src/G850Assembler.Cli` をビルドする）、`Assembler/app/g850asm.exe` |
| sdasz80 と比べるテスト | SDCC の `sdasz80`・`sdldz80`（`G850_SDCC`、PATH、Program Files の `SDCC\bin`） |
| z88dk の C のテスト | z88dk の `zcc`（`G850_ZCC` か PATH） |

`package.json` の `engines.vscode` は `^1.95.0` です。部品の版は `package-lock.json` で決めてあります（`npm ci` でそのとおりに入る。`typescript` 5.9.3、`@vscode/vsce` 3.9.2 など）。

## 12.2 ビルド

拡張のフォルダ（`VSCodeExtensions/pc-g850-devtools`）で打ちます。

```text
npm install
node node_modules/typescript/bin/tsc -p .
npm run build:server
```

| コマンド | 中身（`package.json` の `scripts`） | 作るもの |
|---|---|---|
| `npm run compile` | `node node_modules/typescript/bin/tsc -p .` | `out/`（`src/` の `.js` と `.js.map`） |
| `npm run watch` | 同じで `-watch` | 保存のたびに `out/` |
| `npm run build:server` | `dotnet build server -c Release -o out/server -nologo -v q` | `out/server/g850dbg.exe`、`g850dbg.dll`、`G850Disassembler.Core.dll`、`G850Assembler.Core.dll` など |
| `npm run copy:skill` | リポジトリの `skills/` を拡張の `skills/` に写す（前のものは消す） | `skills/pc-g850/` |
| `npm run package` | `compile`、`build:server`、`npx @vscode/vsce package` | `pc-g850-devtools-0.1.3.vsix` |
| `npm run package:npm` | `compile`、`build:server`、`copy:skill`、`node scripts/npm-package.js` | `npm-dist/pc-g850-tools-0.1.3.tgz`（コマンド `g850` の npm のパッケージ） |
| `node scripts/icons.js media` | アイコン（`file-asm.svg`、`file-basic.svg`、`icon.svg`、`icon.png`）を四角の組み合わせから描き直す | `media/` の 4 つ |

TypeScript の設定（`tsconfig.json`）は `ES2022`、`Node16`、`strict`、`sourceMap` で、`src/**/*.ts` を `out/` に出します。コンパイルが通ることを確かめました（実験）。

`g850dbg` は `server/G850DebugServer.csproj` で、`../../../DisAssembler/src/G850Disassembler.Core` を参照します。拡張のフォルダだけを別の所に写すとビルドできません。

開発用の VS Code は、拡張のフォルダを開いて F5 で起動します（「拡張機能の開発ホスト」）。`.vscode/launch.json` の構成「Run PC-G850 開発ツール」は、`npm: compile` を先に動かし、`examples/` の `sample.bas`、`sample.asm`、`hello.asm` を開きます。拡張の `bin/` がターミナルの PATH に足されるので、開発ホストのターミナルで `g850` が使えます。

### コマンド g850 の入口

| ファイル | 中身 |
|---|---|
| `bin/g850.cmd` | PATH の `node.exe` で `out/cli/main.js` を動かす。なければ VS Code の `Code.exe` を `ELECTRON_RUN_AS_NODE=1` で Node.js として使う。どちらもなければ終了コード 2 |
| `bin/g850` | `node` で動かす。Git Bash（`MSYSTEM` がある）では、ファイルの引数だけを `cygpath -m` で直し、`--type`、`--basic`、`--keys`、`--memory`、`--only` の値はそのまま渡す |

引数を `( )` の中に置かないのは、引数の中の括弧でブロックが終わってしまうからです（`g850.cmd` の説明。テスト「has a batch file that takes parentheses and gives the exit code on」）。

## 12.3 テスト

```text
node --test "out/test/**/*.test.js"
```

`npm test` は、コンパイルしてから同じことをします。テストは Node.js の `node:test` で、VS Code を起動しません。`vscode` を読み込むモジュールのテストは、偽の `vscode`（`src/test/fakeVscode.ts`）を使います。

手元では 69 組 280 件のうち 277 件が通り、3 件を飛ばしました（PC-E220 の ROM がない 2 件と、リポジトリの隣に `mole.c` がない 1 件）。z88dk の `zcc` がなかったので、`zcc` を使う 3 組（C: built with zcc、C: the debug adapter、z88dk (zcc +g800)）は組ごと飛び、件数に入っていません。かかったのは約 65 秒です（2026-12-30。実験）。

### 何が何を守っているか

| ファイル | 組（件数） | 守っているもの |
|---|---|---|
| `asm.test.ts` | Z80 encoder（5）、Z80 assembler（9）、instruction table（1）、assembly editing（3） | 命令の符号化、パス、疑似命令、命令の表のすべての形、候補と説明 |
| `asmCheck.test.ts` | checks in the source that includes a file（5）、checks of an open file in the workspace (checkAsm)（3） | INCLUDE されるファイルを、INCLUDE しているソースの中で調べる（[7.2](07_VSCODE_EXTENSION.md#72-診断)） |
| `completion.test.ts` | assembly completion（5） | 命令と疑似命令の表が符号化の表と同じ、候補のレジスタはアセンブラが受け付けるものだけ（`ADD IX,` に `IY` を出さないなど）、候補を出す所と出さない所 |
| `definition.test.ts` | assembly definitions（6） | ラベル、`EQU`、`INCLUDE` の定義へ移動、コメントや文字列や数の中は見ない、すぐ上のコメントの行を説明にする、`inc/` の全部の名前（PC-G850 用と、PC-E200 / E220・PC-G815 用）、`examples` の名前がアセンブラと同じ |
| `hover.test.ts` | assembly hover（2） | 命令、疑似命令、レジスタ、名前の見分け、全部のレジスタと条件の説明 |
| `invocation.test.ts` | assembler invocation（5） | 「アセンブル」で `.asm` を組む `g850asm` の起動。`.cmd` の引数をくくる、リポジトリの `app` の `.exe` を直接動かす、ファイル名の中のコマンドを動かさない |
| `parity.test.ts` | parity with g850asm（9） | C# の `g850asm` と同じバイト、ORG、シンボル、同じエラー、同じ Intel HEX（`--start-record` の開始番地のレコードも）、本体の内蔵アセンブラの書式（`--syntax builtin`）のバイトと断るもの。`dotnet` がないと飛ばす |
| `disassembler.test.ts` | disassembler（3） | TS の逆アセンブラ。アセンブルし直して同じバイト |
| `rom.test.ts` | g850.inc（6）、snippets（1） | `g850.inc` の読み取り、全部の名前でアセンブルできる、スニペットがアセンブルできる |
| `include.test.ts` | include files（4） | `g850.inc` が `Assembler/include` と同じ、機種ごとの INCLUDE ファイルが一緒にアセンブルできる、エミュレータでの描画、文字、キー、時間、音、乱数（[10.10](10_EXTENSION_INCLUDE_FILES.md#1010-確かめ方)） |
| `machineInc.test.ts` | e200.inc and g815.inc（2 と、ROM ごとに 2）、the machine told by the INCLUDE（6） | `e200.inc`・`g815.inc` が `Assembler/include` と同じ、名前と番地が `g850.inc` と食い違わない、PC-E200・PC-E220・PC-G815 の ROM で名前とルーチンを動かす（[10.12](10_EXTENSION_INCLUDE_FILES.md#1012-pc-e200--e220-と-pc-g815)）。INCLUDE から機種を決める、両方ならエラー、ROM を中身で選ぶ、ないときの知らせ、`--rom` が先 |
| `basic.test.ts` | keywords（4）、syntax check（4）、BASIC editing（4）、basic numbers and errors（2） | キーワードと符号（ROM の表とも比べる）、文法チェック、候補、数の書き方と間違いの知らせ |
| `linter.test.ts` | PC-G850 linter（9） | 文法チェック。省略形（`P.`）と `LINE`・`PSET`・`PRESET` の引数を本体と同じに読む。本体で動くことを確かめたプログラムを通す、本体にない文字（文字列とコメントは警告、ほかはエラー）、`examples` と `Samples` の BASIC |
| `basicHelp.test.ts` | BASIC completion and hover（7） | キーワードの説明と種類、ない機種、候補を出す所、変数と行の一覧、マウスの下の語 |
| `basicEmulator.test.ts` | BASIC programs in the machine's form（3。省略形を、本体で打ったときと同じバイトにする）、pausing a BASIC program（3）、changing BASIC variables（1）、BASIC debugging on …（ROM ごとに 1）、the keywords of the ROMs（2） | 中間コード、行で止める、一時停止、変数の読み書き |
| `basicDap.test.ts` | BASIC debug adapter (DAP)（1）、…, at the first line（2） | BASIC のアダプターを DAP のメッセージで動かす |
| `dap.test.ts` | debug adapter (DAP)（4） | ASM のアダプター。起動、入口で止まる、ステップ、ブレークポイント、`direct`、アセンブルの失敗、Intel HEX をそのまま動かす |
| `emulator.test.ts` | emulator (g850dbg)（20） | `g850dbg` のコマンド、`CALL`、ステップオーバー、状態ファイル、テストのファイル |
| `builtinAsm.test.ts` | the built-in assembler's sources（4）、the built-in assembler on the ROM（5） | 本体の内蔵アセンブラの書式の読み方。サンプルごとに、本体のアセンブラが書いたバイトと PC で組んだバイトが同じ、本体の間違いの行（[7.12](07_VSCODE_EXTENSION.md#712-本体のアセンブラ)） |
| `builtinAsmDap.test.ts` | debug adapter with the built-in assembler（2） | 行番号の付いたソースのブレークポイントとステップ、本体の間違いで起動を止める |
| `builtinC.test.ts` | choosing the compiler of a .c（3）、files for the built-in C（10）、the built-in C on the ROM（4） | コンパイラの決め方、本体の C に入れるファイルの形（文字、名前、行番号）、ROM での実行と間違いの行（[7.11](07_VSCODE_EXTENSION.md#711-本体の-c)） |
| `cDebug.test.ts` | C: zcc's output read（5）、C: built with zcc、C: the debug adapter | `zcc` の出力と `.map` の読み方。`zcc` があれば、sccz80 と sdcc でビルドし、デバッグアダプターで止まる、進む、値を見る（[9.5](09_DEBUGGER.md#95-c)）。`zcc` がないと後ろの 2 組を飛ばす |
| `z88dk.test.ts` | Intel HEX as machine code（1）、Intel HEX on the emulator（1）、z88dk (zcc +g800) | Intel HEX の読み方と、`g850 run`・`g850 test` で動かすこと。`zcc` があれば z88dk の `.ihx`。`zcc` がないと最後の組を飛ばす |
| `cli.test.ts` | command line（12。`--start-record` も）、command line with the emulator（4） | `g850` のすべての命令、`.cmd` の括弧と終了コード、利用者のファイルを消さない、`g850asm` と同じファイル |
| `lcd.test.ts`、`spr.test.ts` | LCD picture files（4）、sprite files（4） | `.lcd`、`.pixels`、`.spr` の読み書き |
| `lcdEdit.test.ts` | LCD picture editing（4）、the page of the dot editor（3） | 保存、同じ名前のもう 1 つのファイル、元に戻す。ドットエディタのページのボタンと要素が `media/lcd.js` とそろっている |
| `afterimage.test.ts` | LCD afterimage (media/afterimage.js)（4） | パネルの液晶の残像（`media/afterimage.js`）。点いていた割合の濃さが PC-G850VS で測ったものに合う、濃さの段階、濃くなる速さと薄くなる速さ（見やすい残像と実機に近い残像）、行き着いたら止まる |
| `appearance.test.ts` | appearance of the machine（4） | パネルの本体の外観の決め方、設定の一覧、外観ごとのキーの名前が `g850dbg` の名前と合う、系統ごとの幅と表示シンボル（[7.5](07_VSCODE_EXTENSION.md#75-エミュレータのパネル)） |
| `noRom.test.ts` | the machine without a ROM（4） | 実機の ROM がなくても（その場で回るだけの 22 頁の ROM）、`g850dbg` とコアで機械語を呼び、止め、逆アセンブルし、状態を保存できる。コアでないファイル、大きさの違う ROM を断る |
| `samples.test.ts` | examples and samples（5） | `examples/` とリポジトリの `Samples/` がアセンブルでき、LF で、C のソースも UTF-8 と LF で、テストのファイルの指すものがあり、`g850 lint` を通り、テスト 99 件以上が ROM で通る（`Samples/Assembler/E200`、`G815` はその機種の ROM で。ROM がなければ数えない） |
| `sdas.test.ts` | sdas: which syntax a source is in（1）、sdas: the extension's assembler（8）、… read back（4）、sdas include files（1）、sdas samples（1）、sdas: parity with sdasz80 and sdldz80（4）、sdas: g850 with SDCC（2）、sdas: the debug adapter（2） | SDCC の sdasz80 の書式。書式の決め方、拡張の中のアセンブラ、リストとメッセージの読み方、`inc/sdas` が作り直したものと同じ、sdasz80 と同じバイトと行、`g850 run`・`g850 test`・デバッガー。SDCC がないと後ろの 3 組を飛ばす（[14 章](14_SDAS.md)） |
| `project.test.ts` | new programs（4）、new programs in the emulator（6） | テンプレートがアセンブルでき、`g850asm` と同じバイトで、エミュレータで動く |
| `setup.test.ts` | setup check（8） | 探す順番、エミュレータのフォルダの中身、ROM の大きさ、ランタイムの一覧 |
| `skill.test.ts` | skill（5） | スキルの頭、リンク先が実在する、`guide` の出力（`references/` の全部）、置くときに変えたファイルを残す、`g850 setup` がホームに入口を置く |

### エミュレータの探し方（テスト）

`src/test/places.ts` が決めます。

| 環境変数 | 内容 | ないとき |
|---|---|---|
| `G850_CORE` | `g850core.dll` | リポジトリの隣の `Emulator/bin/g850core.dll`、`Emulator/app/g850core.dll` |
| `G850_ROM` | ROM 1 つ。これがあると、ROM ごとのテストもこれ 1 つだけ | `G850_ROMS` の `PC-G850V.ROM` |
| `G850_ROMS` | ROM のフォルダ | `Emulator/app/rom` |
| `G850_E220_ROM` | PC-E220 の ROM | フォルダの `PC-E220.ROM` か `PC-E200.ROM`。なければその組を作らない。`machineInc.test.ts` は、フォルダの PC-E200 / E220 の ROM と違うものだけを PC-E220 の組に使う |
| `POKECOM_G850`、`POKECOM_G850_ROM` | エミュレータのコマンドラインと、その ROM（`src/test/lcdPng.ts`） | `Emulator/app/pokecom-g850.exe`、`Emulator/app/rom/PC-G850V.ROM` |

`g850dbg`（`out/server/`）、コア、ROM のどれかがないか、Windows でなければ、エミュレータを使う組は「g850dbg (npm run build:server), g850core.dll or the ROM not found」で飛ばします。ROM ごとの組は、`PC-G850V.ROM`、`PC-G850S.ROM`、`PC-G815.ROM` と、あれば PC-E220 の ROM について作ります。手元には PC-E220 の ROM がなかったので、その組は作られませんでした（実験）。

### 一部だけ動かす

```text
node --test --test-name-pattern="BASIC debugging" "out/test/**/*.test.js"
node --test out/test/basicEmulator.test.js
```

## 12.4 直したときに動かすもの

| 直したもの | 動かすもの |
|---|---|
| `src/asm/` | コンパイル、`asm.test.ts`、`parity.test.ts`、`disassembler.test.ts`、`asmCheck.test.ts`。`builtinSyntax.ts` なら `builtinAsm.test.ts`、`builtinAsmDap.test.ts` も。C# 側も直したなら [5 章](05_BUILD_TEST_RELEASE.md)の `build.cmd -TestOnly` |
| `src/linter/`、`src/basic/`、`src/dialects/` | `basic.test.ts` |
| `src/emu/basic*.ts`、`src/debug/basicAdapter.ts` | `basicEmulator.test.ts`、`basicDap.test.ts`。できれば全部の ROM で |
| `src/emu/`、`src/debug/adapter.ts` | `emulator.test.ts`、`dap.test.ts` |
| `server/` | `npm run build:server` のあと `emulator.test.ts` と全部 |
| `src/cli/`、`bin/` | `cli.test.ts`。`bin/g850` を変えたら Git Bash でも打ってみる |
| `inc/`、`src/project/templates.ts` | `include.test.ts`、`project.test.ts`、`samples.test.ts`。`inc/g850.inc`、`hardware.inc`、`keycode.inc` を直したら `node scripts/sdas-includes.js` と `sdas.test.ts` |
| `src/asm/sdas*.ts` | `sdas.test.ts`（SDCC があるとき全部動く） |
| `src/c/`、`src/emu/builtinC.ts`、`src/debug/builtinCAdapter.ts` | `builtinC.test.ts`、`cDebug.test.ts`、`z88dk.test.ts`（z88dk の部分は `zcc` があるとき） |
| `examples/`、リポジトリの `Samples/` | `samples.test.ts`、`definition.test.ts`、`linter.test.ts` |
| `skills/` | `skill.test.ts`（リンク先が実在するか） |
| `media/` | `lcdEdit.test.ts`（ドットエディタのページ）、`appearance.test.ts`（`pocket.js`）、`afterimage.test.ts`（`afterimage.js`）。ほかはテストがないので、開発ホストで開いて目で確かめる |

迷ったら全部動かしてください。50〜80 秒です。

## 12.5 版と配布

版の番号は `package.json` の `version`（今は 0.1.3）だけです。`g850 --version` もここを読みます。版を上げたら `CHANGELOG.md` に書きます。

### リポジトリに入れないもの

`.gitignore`（拡張のフォルダ）が外すものです。

| もの | 理由 |
|---|---|
| `node_modules/` | `npm install` で入る |
| `out/` | コンパイルとビルドで作る |
| `*.vsix`、`*.tgz`、`*.log`、`npm-dist/` | 作ったもの |
| `server/bin/`、`server/obj/` | `dotnet build` の中間 |
| `skills/` | `npm run copy:skill` がリポジトリの `skills/` から写す |

### VSIX の中身

`.vscodeignore` が外すのは、`.vscode/**`、`src/**`、`scripts/**`、`npm-dist/**`、`out/test/**`、`tsconfig.json`、`**/*.map`、`node_modules/@types/**`、`server/**`、`out/server/*.pdb`、`*.vsix`、`*.tgz` です。`npx @vscode/vsce package` で作った VSIX には、次の 124 個のファイル（約 530 KB）が入っていました（2026-12-02、実験）。その後に INCLUDE ファイル、スキルの資料、`cinclude/` などが増えたので、今の VSIX のファイルの数は数え直していません。

| 場所 | 中身 |
|---|---|
| 頭 | `package.json`、`package.nls.json`、`package.nls.ja.json`、`README.md`、`CHANGELOG.md`、`LICENSE`、`ThirdPartyNotices.txt`、`language-configuration*.json` |
| `syntaxes/`、`snippets/`、`schemas/` | 色分け、スニペット、テストのスキーマ |
| `out/`（`test/` を除く）、`out/server/` | コンパイルした拡張と、`g850dbg` |
| `media/`、`inc/`、`bin/` | ページ、アイコン、INCLUDE ファイル（そのときは 10 個。今は `inc/` に 18 個と `inc/sdas/` に 3 個）、`g850` の入口 |
| `examples/` | F5 とテストを試す小さなプログラム（4 個） |
| `skills/pc-g850/` | AI 用のスキルの写し（`SKILL.md`、`references/`、`scripts/`。そのときは 11 個、今は `references/c.md` が増えて 12 個） |

`vsce package` は `vscode:prepublish`（`npm run copy:skill`）を先に動かすので、`npm run package` からでも `npx @vscode/vsce package` からでも、リポジトリの `skills/` の全部（`references` と `scripts` も）が拡張の `skills/` に写って入ります。コマンド `g850 guide` と「AI 用のスキルを置く」は、拡張がリポジトリの中にないときはこの写しを読みます（`skillFolder`）。

VSIX の中に、エミュレータのコア、ROM、.NET のランタイム、`g850dbg` の `.pdb` は入りません。`out/server/` はフレームワークに依存する形（`g850dbg.exe` と `g850dbg.dll`）なので、使う PC に .NET 10 のランタイムが要ります。

### 配る前に

1. `npm install`、`npm run compile`、`npm run build:server` を通す。
2. エミュレータと ROM のある Windows で `node --test "out/test/**/*.test.js"` を動かし、飛ばしたテストがないことを確かめる（最後の `ℹ skipped 0`）。
3. `CHANGELOG.md` と `package.json` の `version` をそろえる。
4. `npx @vscode/vsce ls` で、ROM や個人のファイルが入っていないことを確かめる。
5. `npm run package` で VSIX を、`npm run package:npm` で npm の tgz を作り、新しい VS Code に入れて「環境を確認」を通す。
6. VSIX、tgz、`dist/` の配布物（[設計 5.7](05_BUILD_TEST_RELEASE.md#配布物)）の中に、PC のユーザーの名前や作った PC のフォルダのパス（`.pdb` の場所など）が残っていないことを確かめる（中身を展開して文字列を探す）。

手順 1〜4 と、手順 5 の VSIX の作成（`npx @vscode/vsce package -o 一時フォルダ`）は試しました（2026-12-02）。0.1.0 の VSIX（152 個のファイル、約 720 KB）は、設定も拡張もない新しいプロファイル（`code --user-data-dir … --extensions-dir …`）に入れ、「環境を確認」が全部通ること（インストールしたエミュレータと ROM を設定なしで見つける）と、`.bas` が `F5` で動くことを確かめました。npm の tgz は空のフォルダに入れ、`g850 --version`、`g850 guide`、パッケージの `inc` を使う `g850 asm` と `g850 lint` が動きました（2026-12-05、実験）。

### npm のパッケージ（コマンド g850）

`scripts/npm-package.js` は、E500 の同じ名前のスクリプトを写したものです。拡張のフォルダの中身から、次のものだけを一時フォルダ（`npm-dist/package`）に集め、`package.json`（名前 `pc-g850-tools`、`bin` は `g850`）と `README.md` を書いて `npm pack` します。

| 入れるもの | 外すもの |
|---|---|
| `out/`、`out/server/`、`inc/`、`skills/`、`schemas/`、`LICENSE`、`ThirdPartyNotices.txt` | `out/test/`、`*.map`、`*.pdb`、`media/`、`examples/` |

`out/cli/main.js`、`out/server`、`skills/pc-g850/SKILL.md`、`inc` のどれかがなければ、何も作らず終了コード 2 です。作った tgz（93 個のファイル）を空のフォルダに `npm install` して、`g850 --version`、`g850 guide`、パッケージの `inc` を使う `g850 asm` が動くことを確かめました（実験）。`g850 setup` は、スキルの入口（名前と説明と「`npx -y pc-g850-tools@latest guide` を読む」だけの `SKILL.md`）をホームの `.claude/skills/pc-g850` と `.agents/skills/pc-g850` に置きます（`src/cli/skill.ts` の `installStub`）。npm に出す手順は次の「公開する」にあります。

### 公開する

拡張は Visual Studio Marketplace と Open VSX に同じ VSIX を出し、npm には同じ番号のパッケージを出します。README と設定画面のリンクは GitHub の `main` を指すので、先に `main` に入れます。

| 順番 | 出す先 | 出し方 | 要るもの |
|---|---|---|---|
| 1 | GitHub の `main` | ブランチを `main` に入れて push する | − |
| 2 | GitHub Releases | タグ `v<版>` を付け、VSIX と `dist/` の 7 つ（`pc-g850-tools-*` の 5 つと `G850Transfer-win-x64.zip`、`G850RomDump-win-x64.zip`）と `SHA256.txt` を付けて出す | − |
| 3 | Visual Studio Marketplace | 発行者の管理ページに VSIX を上げる。コマンドなら `npx @vscode/vsce publish --packagePath pc-g850-devtools-<版>.vsix` | 発行者 `litchi-gh` のアクセストークン（環境変数 `VSCE_PAT`） |
| 4 | Open VSX | `npx ovsx publish pc-g850-devtools-<版>.vsix` | 名前空間 `litchi-gh` のアクセストークン（環境変数 `OVSX_PAT`） |
| 5 | npm | `npm publish ./npm-dist/pc-g850-tools-<版>.tgz`（頭の `./` を省くと、npm は GitHub のリポジトリの名前と読む） | `npm login` |

- 拡張の ID は `litchi-gh.pc-g850-devtools` です。変えると別の拡張になり、入れている人に更新が届きません。
- アクセストークンはリポジトリやファイルに書かず、そのときだけ環境変数で渡します。
- ツールの章（[5](../tools/05_INSTALL_WINDOWS.md)〜[7](../tools/07_INSTALL_MACOS.md)）は、`https://github.com/litchi-gh/pc-g850_tools/releases/latest/download/pc-g850-tools-<種類>` から取ります。29 章と RomDump の README も、同じ形で `G850Transfer-win-x64.zip`、`G850RomDump-win-x64.zip` を取ります。配布物の名前に版がないので、リリースのたびに 7 つを付けます。付け忘れると、そのリリースが最新になったときにこのアドレスが切れます。VSIX も 1 つのリリースに 1 つ付けます。
- 出したら、`code --install-extension litchi-gh.pc-g850-devtools` と `npx -y pc-g850-tools@latest guide` で、出した版が入ることを確かめます。npm は出した直後、しばらく前の状態を返すことがあります。
- 同じ版の番号は二度と出せません。直すときは番号を上げます。

## 12.6 よくある失敗

| 症状 | 原因 |
|---|---|
| テストの多くが飛ばされる | `out/server/g850dbg.exe` がない（`npm run build:server` をしていない）、コアか ROM が見つからない |
| 「この g850core.dll にはデバッグ用の関数 … がありません」 | 古いエミュレータのコア。デバッグ用の関数のあるものにする |
| `npm run build:server` が参照で失敗 | 拡張のフォルダだけを写した。リポジトリごと置く |
| 開発ホストで直したのが効かない | `npm run watch` をしていない。`out/` が古い |
| `g850` が「Node.js or VS Code is needed.」 | PATH に `node.exe` がなく、VS Code も決まった場所にない |
| VSIX に `skills/` がない | `npm run copy:skill` が失敗した（リポジトリの `skills/` がない所で作った） |

## 12.7 文書の決まり

拡張の文書は、この設計（6〜12 章、14 章）、[ツールの使い方](../tools/README.md)の拡張の章（17〜28 章、30〜34 章）、拡張の `README.md`、`CHANGELOG.md`、`server/README.md`、スキル（`skills/pc-g850/`）です。決まりは [5.9](05_BUILD_TEST_RELEASE.md#59-文書の確かめ方) とリポジトリの [AGENTS.md](../../AGENTS.md) と同じです。日本語のです・ます体、UTF-8 と LF、ROM の中身と個人の名前や PC のパスを書かない、確かめてから書く、です。拡張の `README.md` は VS Code のマーケットプレイスの画面にも出るので、リンクは GitHub の完全な URL で書きます。

## まとめ

| 覚えること | 内容 |
|---|---|
| ビルド | `npm install` → `tsc -p .` → `npm run build:server` |
| テスト | `node --test "out/test/**/*.test.js"`。69 組 280 件（2026-12-30。PC-E220 の ROM、`zcc`、`mole.c` がなく 3 件と z88dk の 3 組が飛んだ）、約 65 秒 |
| エミュレータ | `places.ts` の環境変数か、リポジトリの隣の `Emulator`。なければ飛ばす |
| 版 | `package.json` の `version` と `CHANGELOG.md` |
| VSIX | `npm run package`。コア、ROM、ランタイムは入らない。npm のパッケージは `npm run package:npm` |

## 次に読むもの

- [テスト、ビルド、配布（ツール）](05_BUILD_TEST_RELEASE.md)
- [ツール 17 章](../tools/17_VSCODE_EXTENSION.md): 入れ方と設定
