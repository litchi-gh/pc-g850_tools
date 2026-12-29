# 25. 設定とコマンド

この章は、VS Code 拡張のすべての設定、コマンド、キー、`launch.json` の項目を並べた一覧です。ふつうに使うだけなら、決めるのはエミュレータのフォルダ（`pcG850.emulatorPath`）の 1 つだけで、空のままでも見つかればそれも要りません。ほかの ROM で動かす、何人かで同じ設定を使う、動かし方を細かく決める、といったときに引いてください。

設定とコマンドの使い方の流れは [17 章](17_VSCODE_EXTENSION.md)、ターミナルのコマンド `g850` は [19 章](19_COMMAND_LINE_G850.md)にあります。

[目次へ戻る](README.md)

## この章で分かること

- すべての設定と、その既定、探す順番
- すべてのコマンドとその ID、出る場所
- キー、`launch.json` のすべての項目と例
- 表示の言語、覚えているもの
- タスクで `g850asm` を動かす、キーを割り当てる、プロジェクトの設定、名前で作り分ける

この章は、拡張の `package.json`、`package.nls.ja.json`、ソース（`src/emu/config.ts`、`src/setup/find.ts`、`src/debug/`）を読んで書きました（`package.json`、ソース）。（実験）は 2026-12-02 に Windows 11 で `g850` を打って確かめたものです。

## 25.1 設定

`Ctrl+,` で設定画面を開き、「pcG850」で探します。設定の画面では「エミュレータの場所」「外部ツールの場所（使うときだけ）」「BASIC」「アセンブリ」「C」「エミュレータ」の 6 つに分かれて並びます（`package.json` の `configuration`）。

どの設定にも既定の値があり、書かなくても使えます。書く必要があるのは、エミュレータ、z88dk、SDCC が自動で見つからないときだけです。場所の設定の説明は、設定画面でも「エミュレータで動かすのに必要です」「任意」「〜を動かすときだけ必要です」のどれかで始まります（`package.nls.ja.json`）。何が見つからないかは、コマンド「環境を確認」で調べられます。

### エミュレータの場所

| 設定 | 要るか | 既定 | 内容 |
|---|---|---|---|
| `pcG850.emulatorPath` | エミュレータで動かすときに必要。インストール先か PATH にあれば空でよい | 空 | PC-G850 エミュレータのフォルダ。ここから `g850core.dll`（`app/`、`bin/` の下も）と `rom/`（`app/rom/`）を探す。空なら PATH かインストール先から |
| `pcG850.romPath` | 任意 | 空 | ROM ファイル（16 KB の頁を並べたもの。先頭に 64 バイトが付いていてもよい）。空なら `pcG850.emulatorPath` の `rom` から（`PC-G850VS.ROM`、`PC-G850V.ROM`、`PC-G850S.ROM`、`PC-G850.ROM` の順に優先し、ほかは名前の順）。`e200.inc` か `g815.inc` を INCLUDE したアセンブリは、この ROM と同じフォルダからもその機種の ROM を探す |
| `pcG850.corePath` | 任意（ふつうは空） | 空 | エミュレータのコア `g850core.dll`（デバッグ用の関数があるもの）。空なら `pcG850.emulatorPath` から |
| `pcG850.serverPath` | 任意（ふつうは空） | 空 | デバッグサーバー `g850dbg.exe`。空なら拡張に入っているもの（`out/server/`） |

### 外部ツールの場所（使うときだけ）

| 設定 | 要るか | 既定 | 内容 |
|---|---|---|---|
| `pcG850.asm.assemblerPath` | 任意。コマンド「アセンブル」で `.asm` を組むときだけ使う（F5、テスト、「BIN を作成」には要らない） | 空 | `g850asm`（Windows では `g850asm.exe`）。空なら PATH から |
| `pcG850.c.zccPath` | z88dk の C（`.c`）を動かすときだけ必要。PATH にあれば空でよい | 空 | C（`.c`）をビルドする z88dk の `zcc`（Windows では `zcc.exe`）。空なら環境変数 `G850_ZCC`、それもなければ PATH から。z88dk は拡張に入っていない（[31 章](31_C_DEBUG.md)） |
| `pcG850.sdas.sdccPath` | sdasz80 の書式のソース（`.s`）を動かすときだけ必要。SDCC をインストーラーで入れたか PATH にあれば空でよい | 空 | sdasz80 の書式のソースを `sdasz80` と `sdldz80` で組む SDCC の `bin` のフォルダ（`sdasz80.exe` そのものでもよい）。空なら環境変数 `G850_SDCC`、PATH、Program Files の `SDCC\bin` の順。書いた場所に `sdasz80` がなければ、ほかは探さない。SDCC は拡張に入っていない（[34 章](34_SDAS.md)） |

`pcG850.emulatorPath` の説明には「環境を確認」のリンクがあり、足りないものを調べて直せます（[17.2](17_VSCODE_EXTENSION.md#172-エミュレータとつなぐ)）。場所の設定には `${workspaceFolder}`、先頭の `~`、ワークスペースからの相対パスを書けます（ソース）。

**信頼していないフォルダ**（Restricted Mode）では、そのフォルダの設定にある 9 つ（プログラムやファイルの場所の 7 つと、`pcG850.c.options`、`pcG850.sdas.linkOptions`）を使いません。知らないフォルダの設定で、別のプログラムを動かされないためです（`package.json` の `restrictedConfigurations`）。

### BASIC

| 設定 | 既定 | 内容 |
|---|---|---|
| `pcG850.basic.requireLineNumbers` | オン | 行番号で始まらない行を報告する（`G850001`） |
| `pcG850.basic.checkMissingTargets` | オン | `GOTO`、`GOSUB`、`RESTORE` の飛び先の行番号とラベルがあるかを確かめる（`G850040`、`G850041`） |

### アセンブリ

| 設定 | 既定 | 内容 |
|---|---|---|
| `pcG850.asm.includeDirectories` | `[]` | `INCLUDE`、`INCBIN` で探す追加のフォルダ（`g850asm -I` と同じ）。相対パスはワークスペースのフォルダから |
| `pcG850.asm.defines` | `{}` | アセンブルの前に定義する名前（`g850asm -D 名前=値` と同じ）。値は数。内蔵アセンブラの書式のソースには使わない |
| `pcG850.asm.syntax` | `"auto"` | ソースの書式。`"auto"` は `; syntax: builtin`（か `g850asm`、`sdas`）の注釈、なければ空でない全部の行が行番号で始まるときに内蔵アセンブラの書式、拡張子が `.s` か sdasz80 だけの書き方（`.area`、`名前::`、`2(ix)` など）の行があれば sdasz80 の書式、ほかは `g850asm` の書式。`"builtin"`、`"g850asm"`、`"sdas"` は決めたもの（[33 章](33_BUILTIN_ASM.md) §33.2、[34 章](34_SDAS.md) §34.3） |
| `pcG850.sdas.linkOptions` | `["-b", "_CODE=0x100"]` | sdasz80 の書式のソースをリンクするとき `sdldz80` に渡す、区域の置き場所。エディタの検査も同じ場所に置いて調べる（[34 章](34_SDAS.md) §34.4） |
| `pcG850.asm.assembler` | `"g850asm"` | `F5`、「エミュレータで実行」、テストで組むアセンブラ。`"builtin"` はソースを TEXT に入れ、本体のアセンブラで組んでから動かす（[33 章](33_BUILTIN_ASM.md) §33.4） |

`INCLUDE` は、ソースのフォルダ、`includeDirectories`、拡張の `inc` の順に探します。拡張の `inc` が最後なので、同じ名前のファイルを自分で置けばそちらが使われます（ソース。[設計 7.2](../design/07_VSCODE_EXTENSION.md#72-診断)）。

### C

| 設定 | 既定 | 内容 |
|---|---|---|
| `pcG850.c.compiler` | `"auto"` | `.c` を動かすコンパイラ。`"auto"` はソースから決める（行番号、`#include "…"`、本体の関数があれば本体の C、`#include <…>`、`#pragma`、`#asm`、z88dk の書き方があれば z88dk、どちらでもなければ z88dk）。`"builtin"` は本体の C、`"z88dk"` は z88dk（[32 章](32_BUILTIN_C.md) §32.2） |
| `pcG850.c.options` | `["-clib=g850b", "-pragma-define:CRT_ORG_CODE=0x200", "-pragma-define:REGISTER_SP=0x200", "-lm"]` | `zcc +g800 -create-app -m -o…` のほかに渡すオプション（デバッグのときは `-debug` も付く）。既定は ROM の字の `g850b`、`0200h` からのコードとその下のスタック、数学の関数。書くと既定は消えるので、要るものは全部書く |

拡張は `zcc +g800 -create-app [pcG850.c.options] -m [-debug] -o<一時フォルダ>/名前.ihx 名前.c` を `.c` のフォルダで動かします。sdcc にするときは `-compiler=sdcc` を足します（ソース。[31.3](31_C_DEBUG.md#313-ビルドのオプション)）。

### エミュレータ

| 設定 | 既定 | 内容 |
|---|---|---|
| `pcG850.speed` | `1` | 速さ（1 = 実機と同じ、2 = 2 倍、0 = 最高速） |
| `pcG850.openPanelOnDebug` | `true` | デバッグを始めたときにエミュレータのパネルを開く |
| `pcG850.appearance` | `"auto"` | エミュレータのパネルの本体の外観（色と型番）。`"PC-G850"`、`"PC-G850S"`、`"PC-G850V"`、`"PC-G850VS"`、`"PC-E200"`、`"PC-E220"`、`"PC-G801"`、`"PC-G802"`、`"PC-G811"`、`"PC-G803"`、`"PC-G805"`、`"PC-G813"`、`"PC-G820"`、`"PC-G830"`、`"PC-G815"` から選ぶ。`"auto"` は ROM から分かる機種（PC-G813、PC-G815、PC-G802、PC-E220）、PC-G850 系の ROM なら PC-G850V。ROM の液晶に合わない外観（PC-G850 系の ROM に PC-E200 など）は `"auto"` と同じ。PC-G850 エミュレータと同じ決め方（ソース。[設計 7.5](../design/07_VSCODE_EXTENSION.md#75-エミュレータのパネル)） |

### 探す順番

| 探すもの | 順番 |
|---|---|
| エミュレータのフォルダ | `pcG850.emulatorPath` → PATH の中で `g850core.dll` か `PC-G850.exe` のあるフォルダ → インストール先（`Program Files\PockeComG850`、`%LocalAppData%\Programs\PockeComG850`） |
| `g850core.dll` | `pcG850.corePath` → エミュレータのフォルダの `app`、直下、`bin`（デバッグ用の関数があるものを優先） |
| ROM | `launch.json` の `rom` → INCLUDE から決めた機種の ROM（`e200.inc` は PC-E200 / E220、`g815.inc` は PC-G815。`pcG850.romPath` の ROM と同じフォルダとエミュレータの `rom` から、中身で選ぶ。[17 章](17_VSCODE_EXTENSION.md)）→ `pcG850.romPath` → エミュレータのフォルダの `rom`、`app\rom`（`PC-G850VS.ROM`、`PC-G850V.ROM`、`PC-G850S.ROM`、`PC-G850.ROM` の順に優先し、ほかは名前の順）。インストーラーで入れたものは `%LocalAppData%\PockeComG850\rom` も |
| `g850dbg` | `pcG850.serverPath` → 拡張の `out\server\g850dbg.exe` |
| `zcc` | `pcG850.c.zccPath` → 環境変数 `G850_ZCC` → PATH の `zcc`（コマンド `g850` では `--zcc` が先） |
| `sdasz80`、`sdldz80` | `pcG850.sdas.sdccPath` → 環境変数 `G850_SDCC` → PATH → Program Files の `SDCC\bin`（コマンド `g850` では `--sdcc`、`G850_SDCC`、利用者の設定の順。[34 章](34_SDAS.md)） |

（ソース。[設計 7.6](../design/07_VSCODE_EXTENSION.md#76-設定と探す順番)）

コマンド `g850` は、VS Code の**利用者の設定**（`settings.json`）の `pcG850.emulatorPath`、`romPath`、`corePath`、`serverPath`、`c.zccPath`、`c.options`、`c.compiler`、`asm.syntax`、`asm.assembler`、`sdas.sdccPath`、`sdas.linkOptions` も読みます（ソース。`src/cli/options.ts`）。作業しているフォルダの設定は読みません（[19.3](19_COMMAND_LINE_G850.md#193-エミュレータと-rom-の探し方)）。

## 25.2 コマンド

`Ctrl+Shift+P` で「PC-G850」と打つと出ます。

| コマンド | ID | 働き | ほかの出し方 |
|---|---|---|---|
| 環境を確認 | `pcG850.checkSetup` | 要るものを調べて直す | 設定の説明のリンク |
| 新しいプログラムを作成 | `pcG850.newProgram` | テンプレートから作る | フォルダの右クリック →「PC-G850」、「ファイル」→「新しいファイル…」 |
| 新しいドット絵を作成 | `pcG850.newPicture` | `.lcd` か `.spr` を作る | 〃 |
| INCLUDE ファイルをコピー | `pcG850.copyIncludes` | 拡張の `inc` から選んで写す（同じ名前があれば写さない） | フォルダの右クリック →「PC-G850」 |
| AI 用のスキルを置く | `pcG850.placeSkill` | `.claude/skills/pc-g850` と `.agents/skills/pc-g850` に写す | フォルダの右クリック →「PC-G850」 |
| 本体の C の IntelliSense を設定 | `pcG850.setupCIntelliSense` | `.vscode/pc-g850-c.h` と `.vscode/c_cpp_properties.json` の構成「PC-G850 (built-in C)」を作る。ファイルがあれば中身を見せて確かめる（[32.7](32_BUILTIN_C.md#327-intellisense)） | フォルダの右クリック →「PC-G850」 |
| エミュレータでデバッグ | `pcG850.debugFile` | 今のファイルを動かす（ブレークポイントで止まる） | `F5`、エディタの右上 |
| エミュレータで実行 | `pcG850.runFile` | 動かす（止まらない） | `Ctrl+F5`、エディタの右上 |
| BIN を作成 | `pcG850.makeBin` | `名前.bin` と `名前.ihx` を作り、実機で打つ行を出す | エディタの右上、右クリック、エクスプローラーの右クリック |
| アセンブル | `pcG850.assemble` | 保存して、`.asm` は `g850asm` を動かす。sdasz80 の書式のソースは SDCC で組む | エディタの右クリック |
| エミュレータを開く | `pcG850.openEmulator` | パネルを開く | − |
| デバッグ画面を開く | `pcG850.openDebugger` | レジスタ、メモリマップ、メモリの画面 | パネルの「デバッグ画面」 |
| PC-G850 BASIC として開く | `pcG850.openAsBasic` | ファイルを BASIC として開く | エクスプローラー、タブの右クリック |
| PC-G850 アセンブリとして開く | `pcG850.openAsAsm` | ファイルを ASM として開く | 〃 |

（`package.json` の `commands`、`menus`、`package.nls.ja.json`）

「BIN を作成」の出力と、実機で打つ行の意味は [17.4](17_VSCODE_EXTENSION.md#174-コマンド) にあります。

## 25.3 キー

拡張は自分のキーを決めていません。VS Code の標準のキーを使います。

| キー | 働き |
|---|---|
| `F5` / `Ctrl+F5` / `Shift+F5` | デバッグ / 実行 / 終わる |
| `F9` / `F10` / `F11` / `Shift+F11` / `F6` | ブレークポイント / ステップオーバー / イン / アウト / 一時停止 |
| `F12` / `Alt+F12` / `Alt+←` | 定義へ移動 / 覗く / 戻る |
| `Ctrl+Space` | 候補 |
| `Ctrl+Shift+M` | 問題 |
| `Ctrl+Shift+U` | 出力（「PC-G850」） |

キーは「キーボード ショートカット」（`Ctrl+K Ctrl+S`）で変えられます（25.8）。

## 25.4 launch.json

`F5` は `launch.json` がなくても、開いているファイルを動かします。決まった番地から始める、レジスタに値を入れて呼ぶ、決まった ROM で動かす、のように条件を変えたいときに `launch.json` を作ると、条件に名前を付けて選べるようになります。「実行とデバッグ」の歯車から作るか、`.vscode/launch.json` を書きます。「構成の追加」では「PC-G850: BASIC の CALL で実行」、「PC-G850: ルーチンを直接呼ぶ」、「PC-G850: 本体の C で実行」のひな形を選べます（`package.json` の `configurationSnippets`）。

```jsonc
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "pc-g850",
      "request": "launch",
      "name": "PC-G850: アセンブルして実行",
      "program": "${file}",
      "mode": "basic",
      "stopOnEntry": false
    }
  ]
}
```

| 項目 | 対象 | 既定 | 内容 |
|---|---|---|---|
| `type` | 両方 | − | `"pc-g850"` |
| `request` | 両方 | − | `"launch"` |
| `name` | 両方 | − | 一覧に出る名前 |
| `program` | 両方 | `${file}` | 動かすファイル（必須）。`.bas`、`.basic` なら BASIC、`.c` なら C（`compiler` で決めた方。z88dk は [31 章](31_C_DEBUG.md)、本体の C は [32 章](32_BUILTIN_C.md)）、ほかは ASM |
| `stopOnEntry` | 両方 | `false` | 入口（BASIC は最初の行）で止まる |
| `rom` | 両方 | INCLUDE から決めた機種の ROM か、設定 `pcG850.romPath` | ROM のファイル。書けば INCLUDE より先に使う |
| `state` | 両方 | なし | 起動の代わりに読み込む、エミュレータの状態ファイル（`*.g850state`） |
| `speed` | 両方 | 設定 `pcG850.speed` | 速さ（1 = 実機と同じ、0 = 最高速） |
| `entry` | ASM | `END` の番地 → `START` → `MAIN` → 先頭 | 始めるラベルか番地（`&H100` など） |
| `mode` | ASM | `basic` | `basic`: BASIC のプロンプトで `CALL` を打つ。`direct`: 戻り先を積んで直接飛ぶ |
| `registers` | ASM | なし | `direct` のとき、呼ぶ前のレジスタ（`{"A": 3, "HL": "&H7000", "CY": 1}`） |
| `memory` | ASM | なし | 始める前に書くメモリ（番地 → バイトの配列か文字列） |
| `stopOnReturn` | ASM | `false` | `direct` のルーチンが戻った所で止まる |
| `compiler` | C | 設定 `pcG850.c.compiler` | `"auto"`、`"builtin"`（本体の C。実行だけで、`program`、`rom`、`state`、`speed` だけを読む）、`"z88dk"` |
| `syntax` | ASM | 設定 `pcG850.asm.syntax` | `"auto"`、`"builtin"`（内蔵アセンブラの書式）、`"g850asm"`、`"sdas"`（SDCC の sdasz80 で組む。[34 章](34_SDAS.md)） |
| `assembler` | ASM | 設定 `pcG850.asm.assembler` | `"g850asm"`、`"builtin"`（TEXT に入れて本体のアセンブラで組む。書式はいつも `builtin`。[33 章](33_BUILTIN_ASM.md)） |

（`package.json` の `configurationAttributes`、[設計 9.1](../design/09_DEBUGGER.md#91-デバッグアダプター)。BASIC のアダプターは `program`、`stopOnEntry`、`rom`、`state`、`speed` だけを読む）

### 例: ほかの機種で動かす

```jsonc
{
  "type": "pc-g850", "request": "launch", "name": "PC-G850S",
  "program": "${file}", "rom": "D:/MyROM/PC-G850S.ROM"
},
{
  "type": "pc-g850", "request": "launch", "name": "PC-G815",
  "program": "${file}", "rom": "D:/MyROM/PC-G815.ROM"
}
```

`g850.inc` の番地は PC-G850V 系の ROM のものです。ほかの ROM では、第 1 部（`BC00h`〜`BFFFh` の呼び出し口）のほかは番地が違うかもしれません。PC-E200 / E220 と PC-G815 には `e200.inc`、`g815.inc` があり、それを INCLUDE すれば `rom` を書かなくてもその機種の ROM で動きます（[26.10](26_INCLUDE_FILES.md#2610-pc-e200--e220-と-pc-g815)）。

### 例: いつも同じファイルを動かす

```jsonc
{
  "type": "pc-g850", "request": "launch", "name": "ゲーム",
  "program": "${workspaceFolder}/main.asm"
}
```

### 例: 用意した状態から始める

```jsonc
{
  "type": "pc-g850", "request": "launch", "name": "用意した状態から",
  "program": "${file}", "state": "${workspaceFolder}/ready.g850state"
}
```

状態ファイルは PC-G850 エミュレータの「状態を保存」か、`pokecom-g850 save-state` で作ります（[12.8.2](12_FILE_FORMATS.md#1282-状態のファイルg850state)）。状態のモードが BASIC の RUN モードでないと、ASM の `basic` の呼び方では `CALL` を打てません（[17.10](17_VSCODE_EXTENSION.md#1710-困ったとき)）。

ルーチンを直接呼ぶ例は [21.10](21_DEBUG.md#2110-ルーチンを直接呼ぶdirect) にあります。

## 25.5 表示の言語

VS Code の表示言語が日本語なら日本語、それ以外は英語です。コマンド `g850` は、環境変数 `G850_LANG`（`ja` か `en`）、なければシステムの言語で決まります（ソース。[19.2](19_COMMAND_LINE_G850.md#192-打つ準備)）。本体に印刷された文字（「カナ」など）は実機のままです。

## 25.6 覚えているもの

| もの | 場所 |
|---|---|
| パネルのウォッチの式 | ワークスペースごと（`workspaceState` の `pcG850.watches`） |
| 設定 | VS Code のユーザー設定か、ワークスペースの設定 |
| ドットエディタの表示（拡大、方眼、ツール、太さなど） | そのエディタのページの状態（ウェブビューの `setState`） |

（ソース。`src/emu/panel.ts`、`media/lcd.js`）

## 25.7 タスクで g850asm を動かす

`Ctrl+Shift+B` で `g850asm` を動かし、間違いを「問題」に出す設定です。リストやシンボル表も作りたいときに便利です。`g850asm` は間違いを `ファイル(行): error: 文` の形で出します（実験）。

```jsonc
// .vscode/tasks.json
{
  "version": "2.0.0",
  "tasks": [
    {
      "label": "g850asm",
      "type": "process",
      "command": "g850asm",
      "args": ["${file}", "-o", "${fileDirname}/${fileBasenameNoExtension}.bin",
               "-l", "${fileDirname}/${fileBasenameNoExtension}.lst",
               "-s", "${fileDirname}/${fileBasenameNoExtension}.sym"],
      "group": { "kind": "build", "isDefault": true },
      "problemMatcher": {
        "owner": "g850asm",
        "fileLocation": "absolute",
        "pattern": { "regexp": "^(.*)\\((\\d+)\\): error: (.*)$", "file": 1, "line": 2, "message": 3 }
      }
    }
  ]
}
```

`g850asm` が PATH にないときは、`command` に実行ファイルのパスを書きます。`screen.inc` などの拡張の `inc` を使うときは、`args` に `"-I"` とそのフォルダを足します。`g850asm` は最初の間違いで止まるので、全部の間違いを見るのはエディタの「問題」（拡張の中のアセンブラ）が向いています。

## 25.8 キーを割り当てる

```jsonc
// keybindings.json（Ctrl+K Ctrl+S の右上のボタンで開く）
[
  { "key": "ctrl+alt+b", "command": "pcG850.makeBin", "when": "editorLangId == pc-g850-asm" },
  { "key": "ctrl+alt+e", "command": "pcG850.openEmulator" },
  { "key": "ctrl+alt+d", "command": "pcG850.openDebugger" }
]
```

コマンドの ID は 25.2 の表にあります。

## 25.9 プロジェクトの設定の例

```jsonc
// .vscode/settings.json: このフォルダだけの設定
{
  "pcG850.speed": 1,
  "pcG850.asm.includeDirectories": ["lib"],
  "pcG850.asm.defines": { "DEBUG": 1 },
  "[pc-g850-asm]": { "editor.tabSize": 8, "editor.insertSpaces": true }
}
```

| 書く場所 | 効く範囲 |
|---|---|
| ユーザー設定 | どのフォルダでも（コマンド `g850` も場所の設定を読む） |
| ワークスペースの設定（`.vscode/settings.json`） | そのフォルダだけ（ユーザー設定より優先）。信頼していないフォルダでは場所の設定は使われない |
| `launch.json` の `rom` `speed` `state` | その構成で動かすときだけ（いちばん優先） |

## 25.10 名前で作り分ける

`g850asm` に条件付きアセンブル（`IF` など）はありませんが、`defines` の名前と式で値を切り替えられます。

```asm
        ORG     0100H
WAITT   EQU     3-DEBUG*2       ; DEBUG = 1 なら 1、0 なら 3
LIVES   EQU     3+DEBUG*96
START:  LD      A,WAITT
        LD      B,LIVES
        RET
        END
```

`g850 asm def.asm -D DEBUG=1` では `LD A,1`、`LD B,99`、`-D DEBUG=0` では `LD A,3`、`LD B,3` になりました（実験）。`DEBUG` を決めずにアセンブルすると「未定義のシンボル DEBUG です。」（`ASM031`）になるので、エディタでは設定 `pcG850.asm.defines` に、`g850asm` や `g850` では `-D` にいつも書きます。

## まとめ

- 要るのはふつう `pcG850.emulatorPath` だけ。空でも PATH とインストール先から探す。
- コマンドは「PC-G850」で始まる。ID は `pcG850.` で始まる。
- `launch.json` で、入口、レジスタ、ROM、状態、速さを決められる。いちばん優先される。
- 条件付きアセンブルの代わりに、`defines` と式で値を切り替える。

## 根拠の印

| 印 | 意味 |
|---|---|
| （`package.json`） | 拡張の `package.json`、`package.nls.ja.json` に書いてある |
| （ソース） | 拡張のソースを読んで確かめた。VS Code の画面では試していない |
| （実験） | この章を書いた PC で `g850`、`g850asm` を打って確かめた |

## 次に読むもの

- [VS Code 拡張の使い方](17_VSCODE_EXTENSION.md): 入れ方とつなぎ方
- [デバッグ](21_DEBUG.md): `launch.json` を使ったデバッグ
- [コマンド g850 と AI](19_COMMAND_LINE_G850.md): ターミナルから使う
