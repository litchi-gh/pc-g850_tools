# 6. VS Code 拡張の全体

この章は VS Code 拡張 `pc-g850-devtools`（`VSCodeExtensions/pc-g850-devtools/`）の見取り図です。どのフォルダに何があり、どのプロセスが動き、ソースが機械語やエミュレータの RAM へどう流れるかを説明します。細かいことは 7 章から 12 章に任せます。拡張を初めて触る人はここから読んでください。使い方は[ツールの使い方 17 章](../tools/17_VSCODE_EXTENSION.md)にあります。

[目次へ戻る](README.md)

## この章で分かること

- 拡張のフォルダとモジュール、それぞれの大きさ
- 動くプロセス（VS Code、ウェブビュー、`g850dbg`、コマンド `g850`）と、その間のやり取り
- ASM と BASIC のソースが、エミュレータの RAM に入って動くまでの流れ
- 同じ知識を 2 か所で持っているところと、そろえ方
- 何かを変えたときに、合わせて直す場所

## 6.0 はじめに

拡張は PC-E500 用の `pc-e500-devtools` を写して、PC-G850 シリーズ（Z80）向けに作り直したものです。ほとんどのファイルの 1 行目に「Copied from pc-e500_tools/… (2026-12-01) and made over for the PC-G850 (Z80).」と書いてあります（ソース）。そのため、作りと名前は PC-E500 の拡張とほぼ同じです。違うのは CPU（Z80）、メモリ（64 KB、RAM は 0000h〜7FFFh）、機械語の置き場所（モニタの `USER` で確保する 0100h から）、BASIC のプログラムの入れ方（RAM に直接書く）です。

| 部品 | 言語 | 役目 |
|---|---|---|
| 拡張本体（`src/`） | TypeScript | 診断、候補、説明、ドットエディタ、パネル、デバッガー、テスト、環境の確認 |
| ページ（`media/`） | JavaScript、CSS | ウェブビューの中身（エミュレータのパネル、デバッグ画面、ドットエディタ、環境の確認） |
| デバッグサーバー `g850dbg`（`server/`） | C#（.NET 10） | エミュレータのコア `g850core.dll` を動かし、1 行ずつの JSON で拡張とやり取りする（[8 章](08_DEBUG_SERVER.md)） |
| コマンド `g850`（`bin/`、`src/cli/`） | TypeScript（Node.js で動く） | 拡張の機能をターミナルから使う（[ツール 19 章](../tools/19_COMMAND_LINE_G850.md)） |
| INCLUDE ファイル（`inc/`） | Z80 アセンブリ | `g850.inc`、`hardware.inc`、`keycode.inc` と、ゲーム用の `screen.inc`、`sprite.inc`、`pad.inc` など 18 個（[10 章](10_EXTENSION_INCLUDE_FILES.md)）。`inc/sdas/` に sdasz80 の書式の 3 個（[14 章](14_SDAS.md)） |
| スキル（リポジトリの `skills/pc-g850/`） | Markdown | AI アシスタント向けの案内。VSIX を作るときに拡張の中へ写す（[12 章](12_EXTENSION_BUILD_TEST_RELEASE.md)） |

エミュレータのコア `g850core.dll` と ROM は拡張に入っていません。コアは PC-G850 エミュレータ（PokeComG850、GPL-2.0-or-later）のもので、`g850dbg` が実行するときに読み込みます。拡張とツールは MIT です（`server/README.md`、`Native.cs`、`LICENSE`）。

## 6.1 フォルダとモジュール

| 場所 | ファイル数 | 行数 | 内容 |
|---|---|---|---|
| `src/`（直下） | 8 | 851 | `extension.ts`（起動と登録）、`core.ts`（診断の形）、`l10n.ts`（日本語と英語）、`jsonc.ts`（コメント付き JSON）、`asmCheck.ts`（INCLUDE されるファイルの診断）、ASM の候補・説明・定義の入口 |
| `src/asm/` | 13 | 3938 | TypeScript のアセンブラと逆アセンブラ（`g850asm`、`g850dasm` の移植）、本体の内蔵アセンブラの書式（`builtinSyntax.ts`）、sdasz80 の書式（`sdas.ts`、`sdasSyntax.ts`。[14 章](14_SDAS.md)）、命令の表、`g850.inc` の読み取り、候補、説明、定義 |
| `src/basic/`、`src/linter/`、`src/dialects/` | 6 | 996 | BASIC の文法チェック、キーワードの表と説明、候補 |
| `src/c/` | 4 | 1486 | z88dk の C のビルドと `.map` の読み取り、本体の C（[9.5](09_DEBUGGER.md#95-c)、[7.11](07_VSCODE_EXTENSION.md#711-本体の-c)） |
| `src/emu/` | 21 | 3701 | `g850dbg` とのやり取り、マシンの準備、BASIC のプログラムと変数、本体の C とアセンブラ、パネルと本体の外観、デバッグ画面、テストの実行 |
| `src/debug/` | 3 | 1246 | デバッグアダプター（ASM・z88dk の C・sdasz80、BASIC、本体の C） |
| `src/lcd/` | 7 | 739 | ドットエディタ（`.lcd`、`.pixels`、`.spr`） |
| `src/setup/` | 3 | 420 | 環境を確認（探す場所、確かめる中身、ページ） |
| `src/project/` | 3 | 641 | 新しいプログラム、新しいドット絵、INCLUDE ファイルのコピー、スキルを置く、本体の C の IntelliSense |
| `src/cli/` | 6 | 1150 | コマンド `g850` |
| `src/test/` | 38 | 6266 | テスト（`node --test`、[12 章](12_EXTENSION_BUILD_TEST_RELEASE.md)） |
| `media/` | 15 | JS 2819 | ウェブビューのページ（`pocket.js` は本体の絵） |
| `server/` | 4（`.cs`） | 1053 | `g850dbg` |
| `inc/` | 18 と `sdas/` の 3 | 3215 と 1136 | INCLUDE ファイル（[10 章](10_EXTENSION_INCLUDE_FILES.md)、[14.6](14_SDAS.md#146-include-ファイル)） |

行数は 2026-12-30 に数えたものです（実験）。テストは `src/test/` だけにあり、`out/test/` にコンパイルされます。

### 起動のとき

`package.json` の `activationEvents` は `workspaceContains:**/*.g850test.json` と `onStartupFinished` です。`activate`（`src/extension.ts`）は次の順に登録します。

1. 表示の言語を VS Code の言語から決める（`setLanguage`）。拡張の `inc/` を INCLUDE の最後の検索先にする（`setIncludeFolder`）。
2. BASIC と ASM の診断の入れ物、出力パネル「PC-G850」を作る。
3. コマンド（BASIC / アセンブリとして開く、「アセンブル」）、ASM の定義・候補・説明、BASIC の候補・説明、文書の変化を見るイベントを登録する。
4. `registerEmulator`: エミュレータのパネル、デバッグ画面、F5 の設定、デバッグアダプター、「BIN を作成」、「環境を確認」、テストのエクスプローラー。
5. VS Code のターミナルの `PATH` に拡張の `bin/` を足す（`environmentVariableCollection`）。これでターミナルから `g850` を打てます。Windows 以外では `bin/g850` に実行の許可を付けます。
6. `registerProject`: ドットエディタ 2 つ、`INCBIN` のリンク、新しいプログラムなどのコマンド。

## 6.2 依存の向き

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  EXT["extension.ts<br>登録"] --> ASM["asm/<br>アセンブラ、候補"]
  EXT --> BAS["linter/、basic/<br>BASIC の診断と候補"]
  EXT --> DBG["debug/<br>デバッグアダプター"]
  EXT --> LCD["lcd/<br>ドットエディタ"]
  EXT --> SET["setup/<br>環境を確認"]
  EXT --> PRJ["project/<br>テンプレート"]
  DBG --> EMU["emu/<br>マシン、BASIC、テスト"]
  EMU --> ASM
  EMU --> BAS
  EMU --> CLIENT["emu/client.ts<br>EmulatorClient"]
  CLI["cli/<br>コマンド g850"] --> ASM
  CLI --> EMU
  CLI --> PRJ
  CLIENT --> SRV["g850dbg<br>別のプロセス"]
  SRV --> CORE["g850core.dll<br>エミュレータのコア"]
```

| 決まり | 理由 |
|---|---|
| `vscode` を読み込むのは、登録とウェブビューと設定のモジュールだけ | `asm/`、`linter/`、`emu/` の大半、`cli/` は VS Code なしで動く。コマンド `g850` とテストがそれを使う |
| `cli/` は `project/templates.ts` と `cli/skill.ts` を `require` で試して、なければその命令を出さない | テンプレートとスキルがなくても `g850` が動くように（`src/cli/main.ts` の `optional`） |
| エミュレータに触るのは `EmulatorClient` だけ | 要求と応答の対応、サーバーが落ちたときの後片付けを 1 か所にまとめる |
| コアの関数を呼ぶのは `g850dbg` だけ | ネイティブの DLL を Node.js から直接呼ばない（[8.1](08_DEBUG_SERVER.md#81-なぜ別のプロセスか)） |

## 6.3 プロセスと、信頼の境目

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart LR
  subgraph VS["VS Code"]
    HOST["拡張機能ホスト<br>（Node.js）<br>拡張本体"]
    WV["ウェブビュー<br>media/*.js"]
  end
  subgraph CHILD["子プロセス"]
    SRV["g850dbg.exe<br>（.NET 10）"]
    CORE["g850core.dll<br>（エミュレータの<br>フォルダから）"]
  end
  TERM["ターミナル<br>g850（Node.js）"] --> SRV2["g850dbg.exe"]
  HOST <-->|postMessage| WV
  HOST <-->|"標準入出力<br>1 行 1 JSON"| SRV
  SRV --> CORE
  SRV2 --> CORE2["g850core.dll"]
```

| プロセス | 何が動くか | 寿命 |
|---|---|---|
| 拡張機能ホスト | 拡張本体。DAP のアダプターも同じプロセスの中（`DebugAdapterInlineImplementation`） | VS Code と同じ |
| ウェブビュー | パネル、デバッグ画面、ドットエディタ、環境の確認のページ。`postMessage` だけで拡張とやり取りする | パネルを閉じるまで。パネル 2 つとドットエディタは隠れても中身を保つ（`retainContextWhenHidden`） |
| `g850dbg` | 1 台のマシン。デバッグの 1 回、パネルの 1 台、テストのファイル 1 つ、`g850` の 1 回ごとに 1 つ起動する | 標準入力が閉じると終わる。`dispose` は標準入力を閉じ、1 秒後にまだ動いていれば止める（`src/emu/client.ts`） |

信頼していないフォルダ（Restricted Mode）では、そのフォルダの設定にある実行ファイルの場所を使いません。`package.json` の `capabilities.untrustedWorkspaces.restrictedConfigurations` に、場所の設定の 7 つ（`pcG850.asm.assemblerPath`、`pcG850.emulatorPath`、`pcG850.corePath`、`pcG850.romPath`、`pcG850.serverPath`、`pcG850.c.zccPath`、`pcG850.sdas.sdccPath`）と、外のプログラムに渡すオプションの 2 つ（`pcG850.c.options`、`pcG850.sdas.linkOptions`）が並んでいます。探す場所にもワークスペースのフォルダを入れません（`workspacePlaces`、`src/emu/config.ts`）。コマンド `g850` は、作業中のフォルダの設定を読まず、利用者の VS Code の設定（`settings.json`）だけを読みます（`src/cli/options.ts`）。

ウェブビューのページには Content-Security-Policy を付け、スクリプトは毎回作る `nonce` のものだけ、読める場所は拡張の `media/` だけにしています（`src/emu/panel.ts`、`debugPanel.ts`、`lcd/lcdPage.ts`、`setup/panel.ts`）。

## 6.4 データの流れ

### ASM を F5 で動かす

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  SRC["エディタの .asm<br>（保存していなくてよい）"] --> AS["asm/assembler.ts<br>assemble"]
  AS --> PROG["emu/program.ts<br>Program<br>バイト、番地ごとの行、ラベル"]
  PROG --> LOAD["emu/prepare.ts<br>loadProgram"]
  CFG["emu/config.ts<br>machineConfig<br>server、core、rom"] --> START["startMachine<br>open → boot"]
  START --> LOAD
  LOAD --> AREA["area / reserve<br>モニタの USER"]
  AREA --> WRITE["write<br>RAM へ"]
  WRITE --> CALL["CLS、CALL 番地 を打つ<br>（mode basic）<br>または call（mode direct）"]
  CALL --> RUN["continue<br>実時間で動く"]
```

1. デバッグアダプターが、エディタの中の文字（保存していなくてもよい）を TypeScript のアセンブラでアセンブルし、`Program` にします。エラーがあればデバッグコンソールに出して止まります。
2. `machineConfig` が設定から `g850dbg`、`g850core.dll`、ROM の場所を決め、`startMachine` が `g850dbg` を起動して `open`、`boot`（RAM を消して BASIC の RUN モードまで）を送ります。
3. `loadProgram` は、プログラムが 0100h〜76FFh の中にあれば、機械語の領域（0100h〜[7FFEh] − 1）が足りるかを `area` で調べ、足りなければ `reserve` でモニタの `USER` を打たせて確保します。それから `write` で RAM に書きます。
4. `mode` が `basic`（既定）なら `CLS` を押して `CALL 番地`（10 進）を打ち、`ENTER` を押します。`direct` なら `call` で戻り先 0066h を積んで飛びます。
5. `continue` で実時間で動かします。止まると `g850dbg` が `stopped` を知らせ、アダプターが VS Code に伝えます（[9 章](09_DEBUGGER.md)）。

### BASIC を F5 で動かす

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  SRC["エディタの .bas"] --> BUILD["emu/basic.ts<br>buildProgram<br>ROM のキーワードで中間コードに"]
  BUILD --> WP["writeProgram<br>79E1h〜79E3h の間へ書く"]
  WP --> RL["readProgram<br>各行の番地を読み直す"]
  RL --> RUN["emu/basicSession.ts<br>runToFirstLine<br>RUN を打つ"]
  RUN --> LEARN["最初の行の先頭を読んだ所で止め<br>ROM の行の始まり（PC）を覚える"]
  LEARN --> WATCH["watchReads<br>ブレークポイントの行だけ見張る"]
```

BASIC のプログラムは、キーを打って入れずに、PRO モードで 1 行ずつ打ったときに ROM が作るのと同じ中間コードを、RAM に直接書きます（`writeProgram`。エミュレータの「プログラム読込」の `BasicImage.cs` と同じやり方）。書いたあとで RAM から行を読み直し、各行の最初のトークンの番地を覚えます。行で止めるしくみは [9.4](09_DEBUGGER.md#94-basic) にあります。

### 例: 1 行の ASM が動くまで

`g850 run` で、[ツール 18 章](../tools/18_TESTS.md)の例 `add.asm`（49 バイト、`ORG 0100H`）を動かしたときの記録です（実験）。

```text
G850V/VS（ROM 352KB、22 頁、液晶 144×48）            ← open の応答
初期化して BASIC の RUN モードにしました。              ← boot
機械語の領域を 31h バイト確保しました（0100〜0130、モニタの USER）。 ← reserve
0100〜0130 に 49 バイト書き込みました。                 ← write
終了（0.3 秒）
```

31h バイトは、0100h からプログラムの最後のバイト 0130h までです（`Program.areaSize`）。

## 6.5 同じ知識を 2 か所で持っているところ

| 知識 | 1 か所目 | 2 か所目 | そろえ方 |
|---|---|---|---|
| アセンブラ | `Assembler/src/G850Assembler.Core`（C#） | `src/asm/assembler.ts`、`encoder.ts`、`expression.ts` | テスト「parity with g850asm」が、同じソースから同じバイト、ORG、シンボルが出ること、片方が断るものはもう片方も断ることを確かめる（`dotnet` がないと飛ばす） |
| 逆アセンブラ | `DisAssembler/src/G850Disassembler.Core` | `src/asm/disassembler.ts` | `disassembler.test.ts`。どちらも、アセンブルし直して同じバイトにならない行は `DB` にする |
| ROM の名前 | `Assembler/include/g850.inc` | `inc/g850.inc` | 同じファイルの写し。テスト「g850.inc is the one of Assembler/include」が中身が同じかを比べる |
| 命令の説明 | `docs/analysis/14_Z80_INSTRUCTIONS.md`、`15_Z80_OPCODES.md` | `src/asm/instructions.ts` | 表のすべての形をテストが符号化してみる |
| BASIC のキーワードと符号 | `docs/analysis/18_BASIC_INTERNALS.md` | `src/dialects/pcG850.ts`。実行時は ROM の表（`romKeywords`） | テスト「keywords」「the keywords of the ROMs」が ROM の表と比べる |
| BASIC の中間コード | エミュレータの `src/shared/BasicImage.cs` | `src/emu/basic.ts` | テスト「BASIC programs in the machine's form」が、打った行から ROM が作るバイト列と比べる |
| キーの番号 | エミュレータのコア（g800 の `GKEY_*`） | `server/Machine.cs` の `Names` | テスト「emulator (g850dbg)」が、打った BASIC の行の結果を画面の文字で確かめる |
| ディスアセンブラ（サーバー） | `G850Disassembler.Core` を `g850dbg` が参照 | − | 同じ DLL を使うので、ずれない |

`g850dbg` の逆アセンブルは C# の逆アセンブラを、拡張の診断と F5 は TypeScript のアセンブラを使います。アセンブラの出力は、拡張の中でも `g850asm` と 1 バイトも違わないようにしています。違ったときは C# 側を正としてください（[2 章](02_ASSEMBLER.md)）。

## 6.6 変更するときに合わせて直す場所

| 変えるもの | 直す場所 |
|---|---|
| 命令や疑似命令 | C# のアセンブラと逆アセンブラ（[2 章](02_ASSEMBLER.md)、[3 章](03_DISASSEMBLER.md)）→ `src/asm/encoder.ts`、`disassembler.ts`、`instructions.ts` → テスト「parity」 |
| ROM の名前 | `Assembler/include/g850.inc`（[4 章](04_INCLUDE_FILES.md)）→ `inc/g850.inc` に写す |
| 設定 | `package.json` の `configuration`、`package.nls.json`、`package.nls.ja.json`、読むところ（`src/emu/config.ts`、`src/cli/options.ts`）、[ツール 17 章](../tools/17_VSCODE_EXTENSION.md) |
| コマンド | `package.json` の `commands` と `menus`、`package.nls*.json`、`extension.ts` の登録 |
| `g850dbg` のコマンド | `server/Program.cs`、`src/emu/client.ts`、`server/README.md`、[8 章](08_DEBUG_SERVER.md) |
| テストの項目 | `src/emu/testfile.ts`、`schemas/g850test.schema.json`、[11 章](11_EXTENSION_TESTS.md)、[ツール 18 章](../tools/18_TESTS.md) |
| `g850` の命令やオプション | `src/cli/main.ts`、`bin/g850`（Git Bash で文字のまま渡すオプション）、[ツール 19 章](../tools/19_COMMAND_LINE_G850.md) |
| スキル | `skills/pc-g850/`。`g850 guide` が読む |

## 6.7 共通の方針

| 方針 | 内容 |
|---|---|
| 日本語と英語 | 文字は `L("日本語", "English")` と書く（`src/l10n.ts`）。VS Code の表示言語が `ja` で始まれば日本語。テストでは日本語。`g850dbg` には `--lang ja\|en` で伝える。コマンド `g850` は `G850_LANG` かシステムの言語で決める |
| ROM を入れない | ROM の中身はリポジトリにも VSIX にも入れない。キーワードの表やフォントは、実行するときに利用者の ROM から読む（`romKeywords`、`Machine.FindFont`） |
| 実機と同じ形 | プログラムの入れ方、機械語の領域の確保、BASIC の変数の読み方は、ROM の作るものと同じにする |
| Windows だけ | エミュレータとの連携は Windows だけ（`machineConfig` が Windows 以外では `SetupError`）。編集、診断、ドットエディタ、`g850 asm` などはどの OS でも動く |

## まとめ

| 覚えること | 内容 |
|---|---|
| 部品 | 拡張本体（TS）、ページ（JS）、`g850dbg`（C#）、コマンド `g850`、INCLUDE ファイル、スキル |
| プロセス | エミュレータは子プロセス `g850dbg` の中。1 台ごとに 1 つ |
| ASM の流れ | TS のアセンブラ → `area` / `reserve` → `write` → `CALL` を打つか `call` |
| BASIC の流れ | 中間コードを RAM に直接書く → `RUN` → 行の始まりを覚えて `watchReads` |
| 二重の知識 | アセンブラ、逆アセンブラ、`g850.inc`、キーワード。テストでそろえる |

## 次に読むもの

- [VS Code 拡張](07_VSCODE_EXTENSION.md): 診断、候補、ドットエディタ、パネル、環境の確認
- [デバッグサーバー](08_DEBUG_SERVER.md): `g850dbg` のコマンドと実行のループ
- [デバッガー](09_DEBUGGER.md): ASM と BASIC のデバッグのしくみ

この章の Mermaid の図は、手元では表示を確かめていません（[5.9 文書の確かめ方](05_BUILD_TEST_RELEASE.md#59-文書の確かめ方)）。
