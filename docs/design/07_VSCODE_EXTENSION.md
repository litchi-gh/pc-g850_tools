# 7. VS Code 拡張

この章は拡張本体のうち、エディタに関わる部分の作りです。診断（間違いの表示）、候補、説明、定義へ移動、ドットエディタとそのファイルの形、エミュレータのパネルとデバッグ画面、環境の確認、コマンドとテンプレートを順に説明します。デバッグアダプターは [9 章](09_DEBUGGER.md)、テストは [11 章](11_EXTENSION_TESTS.md)にあります。

[目次へ戻る](README.md)

## この章で分かること

- 文書が変わってから、問題パネルに出るまで
- ASM と BASIC の候補と説明が、何を見て決まるか
- `.lcd`、`.pixels`、`.spr` のバイトの並びと、ドットエディタの保存のしかた
- エミュレータのパネルが、どのマシンを映しているか
- 「環境を確認」と設定の探す順番
- コマンド、テンプレート、スキル、言語
- 設定やコマンドを足す手順
- 本体の C の `.c` を TEXT と RAM ディスクに入れて動かす作り（7.11）
- 本体の内蔵アセンブラのソースを扱う作り（7.12）

特に断りのないことは、拡張のソース（`VSCodeExtensions/pc-g850-devtools/`）を読んで確かめました。（実験）は 2026-12-01 に PC-G850V の ROM で動かして確かめたものです。

## 7.1 言語

| 言語 ID | 名前 | 拡張子 | 文法の色分け |
|---|---|---|---|
| `pc-g850-basic` | PC-G850 BASIC | `.bas` | `syntaxes/pc-g850-basic.tmLanguage.json` |
| `pc-g850-asm` | PC-G850 Assembly、Z80 Assembly、g850asm | `.asm` `.s` `.inc` | `syntaxes/pc-g850-asm.tmLanguage.json` |
| `pc-g850-lcd` | PC-G850 LCD | `.lcd` `.pixels` `.spr` | なし（ドットエディタで開く） |

C（`.c`）は VS Code に元からある言語 ID `c` のままです。拡張は `c` に、ブレークポイント（`contributes.breakpoints`）、デバッガー（`debuggers` の `languages`）、エディタの右上の「エミュレータでデバッグ」「エミュレータで実行」（`menus` の `editorLangId == c`）を足すだけで、色分けと候補は C の拡張に任せます。z88dk の C のビルドとデバッグは [9.5](09_DEBUGGER.md#95-c)、本体の C で動かす作りは 7.11 にあります。

ほかの拡張子のファイルは、エクスプローラーかエディタのタブの右クリックで「PC-G850 BASIC として開く」「PC-G850 アセンブリとして開く」を選ぶと、その言語になります（`openAs`）。テストのファイル `*.g850test.json` には、`jsonValidation` で `schemas/g850test.schema.json` を当てています。

## 7.2 診断

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart LR
  EV["開く、変える、<br>設定を変える"] --> R["refresh"]
  R -->|pc-g850-basic| L["linter/parser.ts<br>lint"]
  R -->|pc-g850-asm| A["asmCheck.ts checkAsm<br>（INCLUDE している根か、そのファイルだけ）"]
  L --> D["LintIssue"]
  A --> D
  D --> T["toDiagnostic"]
  T --> P["問題パネル"]
  SAVE["どれかのファイルを保存"] --> RA["開いている ASM を<br>全部調べ直す"]
```

文書を開いたとき、変えたとき（1 文字ごと。待ち時間なし）、`pcG850.basic` か `pcG850.asm` の設定を変えたときに調べます。どのファイルを保存しても、開いている ASM を全部調べ直します。`INCLUDE` と `INCBIN` の中身はディスクから読むので、別のファイルの保存で結果が変わるためです（`src/extension.ts`）。

`LintIssue`（`src/core.ts`）は、行、始まりと終わりの桁、重さ（`error`、`warning`、`info`）、コード、メッセージです。`toDiagnostic` がそれを VS Code の `Diagnostic` にし、`source` に言語 ID を入れます。

C は打つたびには調べません。`F5` などでビルドしたときに、`zcc` の間違いと警告（`CIssue`、`src/c/zcc.ts`）を別の診断の集まり `zcc` に入れます（`source` も `zcc`）。ビルドのたびに前の分を消して入れ直します（`reportC`、`src/extension.ts`）。ヘッダーの中の間違いは、そのヘッダーのファイルに付きます。

### ASM の診断

ASM は、`g850asm` を TypeScript に移したアセンブラ（`src/asm/assembler.ts`）で実際にアセンブルし、その間に出た間違いを全部返します。C# の `g850asm` は最初のエラーで止まりますが、こちらは集めて続けます。メッセージのコードは `ASM` で始まります（`src/asm/` にあるのは `ASM001`〜`ASM090` の 15 種類と、中だけで使う `ASM000`。2026-12-04 にソースで数えた）。

```text
bad.asm:2:12: error ASM040: インデックスの変位 200 が -128～127 の範囲外です。
bad.asm:3:12: error ASM031: 未定義のシンボル FAR です。
```

書式が内蔵アセンブラのもの（7.12）なら、`src/asm/builtinSyntax.ts` の `assembleBuiltin` で組みます。本体が断る書き方は `ASM080`、後ろで決まる名前を `EQU`、`ORG`、`DS` に書いたときは警告 `ASM081`、行番号の間違いは `ASM082` です。

`INCLUDE` と `INCBIN` のファイルは、ソースのフォルダ、設定 `pcG850.asm.includeDirectories`（`g850asm -I` と同じ）、拡張の `inc/` の順に探します（`assemblerOptions`、`src/emu/config.ts`）。拡張の `inc/` が最後にあるので、利用者が同じ名前のファイルを置けばそちらが使われます。`pcG850.asm.defines` はアセンブルの前に定義する名前です（`-D 名前=値` と同じ）。

### INCLUDE されるファイルの診断

`.inc` は、ふつう `INCLUDE` するソースのラベルを使うので、そのファイルだけをアセンブルすると「未定義のシンボル」だらけになります。そこで `checkAsm`（`src/asmCheck.ts`）は、そのファイルを `INCLUDE` しているソースの中で調べます。

1. `AsmNames.roots`（`src/definitionProvider.ts`）が、候補と定義へ移動と同じ探し方（ワークスペースの `**/*.{asm,s,inc}` を 500 個まで、入れ子の `INCLUDE` も）で、そのファイルを `INCLUDE` しているソースを集めます。そのうち、ほかのどれにも `INCLUDE` されていないものが根です。根がいくつもあれば、`.asm` を先に、パスの順に並べます。結果は名前と一緒に 5 秒覚え、どれかのファイルを保存すると忘れます（`forget`）。
2. 最初の根を、`AsmNames.options` の host（開いているエディタの中身。保存していなくてもよい）でアセンブルします。
3. `issuesIn`（`src/asm/assembler.ts`）が、その中から開いたファイルの行で起きた問題だけを取り出し、そのファイルでの行と桁に置きます。開いたファイルがさらに `INCLUDE` するファイルの問題は、開いたファイルの `INCLUDE` の行に、そのファイルだけをアセンブルしたときと同じ文で出します。
4. 根がないとき、根が開いたファイルまで届かないとき（その前に `END` がある）は、今までどおりそのファイルだけをアセンブルします（`checkAlone`）。

このために、`LintIssue` は `origin`（`INCLUDE` したファイルの中で起きた問題の、元のファイル、範囲、前置きのないメッセージ、そこまでの `INCLUDE` の行の並び `via`）を持ちます。アセンブラの中では、文（`Statement`）の各範囲が、表示する位置（根の `INCLUDE` の行）と本当の位置（`inner`）の両方を持つので、パス 2 の「未定義のシンボル」、範囲外、出力の重なりなども元の場所が分かります。`range` と `message`（`INCLUDE` の行と `where(n): ` の前置き）は変えていないので、`g850 lint` の出力、アセンブルの結果（バイト、リスト、シンボル）は前と同じです。

調べるのは非同期で、遅れて終わった古い結果は捨てます。`checkAsm` が読んだファイル（根と、その `INCLUDE`）を覚えておき、そのどれかを書き換えたら、それを使って調べた開いているファイルを 0.3 秒後に調べ直します（`refreshIncluded`、`src/extension.ts`）。

### BASIC の診断

BASIC は、`src/linter/parser.ts` が行ごとに調べます。キーワードの表は `src/dialects/pcG850.ts`（解析 18 章の表の 143 語）です。

| コード | 重さ | 内容 |
|---|---|---|
| `G850001` | エラー | 行番号がない（設定 `pcG850.basic.requireLineNumbers` で止められる） |
| `G850002`〜`G850004` | エラー、警告 | 行番号の範囲、重なり、順番 |
| `G850006`、`G850007` | 警告など | 行番号だけの行、中間コードで 255 バイトを超える行 |
| `G850010`〜`G850012` | 警告、エラー | 閉じていない引用符、括弧 |
| `G850020`〜`G850026` | エラー、警告 | 読めない文、引数（`LINE`、`PSET`、`PRESET` の後ろの引数は本体で確かめた形だけ）、`TO` や `GOTO` の抜け、`THEN` の後の代入、直接入力だけの命令、行の先頭だけの命令、`ON ERROR` |
| `G850030`、`G850031` | エラー、警告 | `NEXT` などの対応 |
| `G850040`、`G850041` | 警告 | 飛び先の行番号、ラベルがない（設定 `pcG850.basic.checkMissingTargets`） |
| `G850008` | エラー、警告 | 本体にない文字 |

実例です（実験）。

```text
bad.bas:3:1: error G850001: 行番号がありません。
bad.bas:2:9: warning G850040: 参照先の行番号 50 がありません。
```

## 7.3 候補、説明、定義へ移動

| 機能 | ASM | BASIC |
|---|---|---|
| 候補 | `AsmCompletionProvider`（`src/completionProvider.ts`、`src/asm/completion.ts`）。空白、`,`、`(`、`"` で開く | `BasicCompletionProvider`（`src/basic/providers.ts`）。`*` と空白で開く |
| 説明（ホバー） | `AsmHoverProvider`（`src/asmHover.ts`、`src/asm/hover.ts`） | `BasicHoverProvider`（`src/basic/help.ts` の説明） |
| 定義へ移動 | `AsmDefinitionProvider`（ラベル、`EQU`、`=`、`INCLUDE` のファイル） | なし |
| リンク | `INCBIN` のファイル名を Ctrl+クリックで開く（`IncbinLinkProvider`） | − |

### ASM の候補の決め方

`completionContext`（`src/asm/completion.ts`）が、カーソルの前の文字から 3 つの場合に分けます。

| 場合 | 例 | 出すもの |
|---|---|---|
| `op` | 行の始めかラベルの後 | 命令と疑似命令（`src/asm/instructions.ts`。説明、形、変わるフラグ付き） |
| `equ` | `名前` の後 | `EQU` |
| `operand` | 命令の後 | その命令が取るレジスタ、条件、名前（ラベル、`EQU`、`g850.inc` の名前） |

`g850.inc` は 4 つの部に分かれていて（[4 章](04_INCLUDE_FILES.md)）、`src/asm/rom.ts` がそのまま読んで候補と説明に使います。部ごとの説明は次のとおりです。

| 部 | 説明の見出し |
|---|---|
| 1 | ROM の呼び出し口（頁 0 の BC00h〜BFFFh） |
| 2 | 頁 0 の内部のルーチン（ROM の版で番地が違うかもしれない） |
| 3 | ワークエリア（RAM） |
| 4 | 頁 1〜21 の中のルーチン（その頁を選んでいるときだけ。FARCALLX で呼ぶ） |

`CALL` と `JP` の後には第 1 部の名前を出します（`callEntries`）。コマンド `g850 help` は同じ説明を文字で出します（`src/cli/lookup.ts`）。

```text
[g850.inc] PRINT EQU $BFF1
  BFF1h: ROM の呼び出し口（頁 0 の BC00h〜BFFFh）
  → 84BFh。文字列を表示
  入 HL = 文字列の番地、B = 文字数、D = 行、E = 桁
```

### 名前の集め方（AsmNames）

`AsmNames`（`src/definitionProvider.ts`）は、そのファイルと、そこから `INCLUDE` するファイルの名前に加えて、そのファイルを `INCLUDE` している別のソースの名前も集めます。`.inc` の中で、親のソースのラベルを使えるようにするためです。ワークスペースの `**/*.{asm,s,inc}` を 500 個まで探し（`node_modules` は除く）、結果を 5 秒間覚えておきます。開いているファイルは、保存していなくてもエディタの中の文字を読みます。

## 7.4 ドットエディタ

| 項目 | `.lcd` `.pixels` | `.spr` |
|---|---|---|
| 登録 | `pcG850.lcd`（`LcdEditorProvider`、`src/lcd/lcdEditor.ts`） | `pcG850.spr`（`SprEditorProvider`、`src/lcd/sprEditor.ts`） |
| ページ | `media/lcd.js`、`lcd.css`（`src/lcd/lcdPage.ts` が HTML を作る） | 同じページの別の画面 |
| ファイルの形 | `src/lcd/lcdFile.ts` | `src/lcd/sprFile.ts` |

### .lcd と .pixels

液晶の 144 × 48 ドットの絵です。

| 形 | 大きさ | 並び |
|---|---|---|
| `.lcd` | 864 バイト | 画面の 6 行（縦 8 ドット）を上から。1 行は 144 バイトで、左の列から。1 バイトは縦 8 ドットで、ビット 0 が上 |
| `.pixels` | 6912 バイト | 1 ドット 1 バイト（0 が消灯）を、上の行から左から |

`.lcd` の並びは、液晶の表示 RAM の並びと同じです。1 行が表示 RAM の 1 段（ポート 40h の `Bn`）、1 バイトが 1 列のデータ（ポート 41h）にあたります。ROM の `WRPSTR`（BFD0h）に HL = 行 × 144、B = 144、D = 行、E = 0 を渡すと、1 行をそのまま書けます。画面に出ない 2 段と、表示シンボルの列（144 列目）はファイルに入れていません（`lcdFile.ts` の説明。液晶は[解析 5 章](../analysis/05_LCD.md)）。

点 (x, y) は、`.lcd` の `(y >> 3) × 144 + x` バイト目の、ビット `y & 7` です（`dotPlace`）。

ファイルの大きさで形を決めます（`decodeLcd`）。864 バイトでも 6912 バイトでもないファイルは編集できず、ページに大きさだけを出します。空のファイルは白紙の絵として開きます。

保存のとき、同じ名前の `.lcd` と `.pixels` が両方あって、もう一方が保存の前の絵と同じだったときは、もう一方も書き直します。もう一方が別の絵なら触りません（`LcdPicture.save`、`src/lcd/lcdDocument.ts`）。

### .spr

キャラクタ（スプライト）のファイルで、`inc/sprite.inc` が描く形です（[10 章](10_EXTENSION_INCLUDE_FILES.md)）。

| バイト | 内容 |
|---|---|
| 0 | 幅（1〜64） |
| 1 | 高さ ÷ 8（1〜4。高さは 8、16、24、32） |
| 2 | コマの数（1〜255） |
| 3 | 1 ならマスクあり、0 ならなし |
| 4〜 | コマを順に。1 コマは縦 8 ドットの段を上から、段の中は列を左から。1 列はマスクなしなら 1 バイト（ビット 0 が上）、マスクありなら 2 バイト（先がマスク、次が絵） |

1 コマの大きさは 幅 × 段 ×（マスクありなら 2、なしなら 1）です。ファイルの長さが 4 + 1 コマ × コマの数 でなければ、キャラクタとして読みません。エディタの点は 3 つの状態を持ちます。

| 状態 | マスク | 絵 | 描いたとき |
|---|---|---|---|
| 透明（`CLEAR`） | 0 | 0 | 下の絵が残る |
| 点灯（`ON`） | 1 | 1 | 点ける |
| 消灯（`OFF`） | 1 | 0 | 消す |

マスクなしのファイルには消灯がありません（絵の 1 の所だけを点ける）。空のファイルは 8 × 8、1 コマの空のキャラクタとして開きます。

### 拡張とページのやり取り

ページは `postMessage` で拡張に頼みます。2 つのエディタに共通のもの（`src/lcd/shared.ts` の `commonMessage`）は次のとおりです。

| 種類 | すること |
|---|---|
| `undo`、`redo` | VS Code の元に戻す、やり直し |
| `other` | 別のエディタで開き直す（テキストとして見るなど） |
| `text` | 文字をクリップボードへ（`DB` や `GPRINT` としてのコピー） |
| `clip` | 選んだ範囲を、開いているほかのドットエディタにも渡す |
| `png` | 絵を PNG に保存する |
| `import` | 画像（PNG、JPEG、GIF、BMP、WebP）を選んで、ページに渡す |

文字入れの 5 × 7 ドットのフォントは、SparkFun Electronics の GraphicLCD_Nokia_5110 の表（MIT）を `media/lcd.js` に持っています（`ThirdPartyNotices.txt`）。

## 7.5 エミュレータのパネル

「エミュレータを開く」（`pcG850.openEmulator`）は、液晶とキーの並んだパネルを横に開きます（`src/emu/panel.ts`、`media/emulator.js`）。表示は「画面だけ」（液晶だけ）と「本体」（本体の絵とキー）の 2 つで、既定は「画面だけ」です。選んだ表示はそのパネルのページの状態（`vscode.setState` の `view`）に覚えます。キーをマウスで押せるのは「本体」のときです。液晶は `g850dbg` の `frame` に合わせて 144 × 48 ドット、字の升の液晶（PC-E200/E220、G813、G815）では 144 × 32 ドットで描きます（`media/emulator.js` の説明）。

### 本体の絵（media/pocket.js）

本体の絵は `media/pocket.js` が描きます。PC-G850 エミュレータ 0.1.0 の Windows 版の `src/desktop/PocketSurface.cs`（ケース、キー、表示シンボル、液晶の描き方）、`src/ui/PocketLayout.cs`（キーの位置と刻印、液晶の範囲）、`src/ui/LcdGlass.cs`（表示シンボルの位置）、`src/ui/GraphicLogo.cs`（GRAPHIC のロゴの形）を JavaScript に移したものです。外形、色、印字、キーの位置と大きさ、表示シンボルの位置はエミュレータと同じ値（各機種の写真から測ったもの）で、GDI+ の描き方を canvas に置き換えています。エミュレータ 0.2.0 は Windows 版を Avalonia に替え、同じ描き方を移した `src/avalonia/PocketView.cs`、`Paint.cs` で描きます。外形、色、印字とキーの位置と大きさの値は 0.1.0 と同じです（エミュレータのソース、CHANGELOG 0.2.0）。印字の SHARP、C-LANGUAGE、PROGRAM FILE は、エミュレータでは絵（0.1.0 は `src/desktop/Assets`、0.2.0 は `src/ui/Assets`）で描きますが、拡張はメーカーの印字の絵を持たず、同じ語を書体（Arial Black、Arial）で絵と同じ範囲に伸ばして描きます（ソース）。そのため、この 3 つの語の字形だけはエミュレータと違います。

| 描くもの | 内容 |
|---|---|
| 座標 | 高さ 400 の仮想の座標。幅は系統で違う（PC-G850 系 800、PC-E200 系 862、PC-G813 820、PC-G815 856）。パネルの幅に合わせて拡大する |
| キーの並び | 系統（PC-G850 系、PC-E200 系、PC-G813 の本体、PC-G815）で違う。同じ系統の中では刻印と色が外観で違う（PC-E200 と PC-E220 など） |
| ケースの層 | ケース、PLAY BACK の枠、キー。キーを押したときと、大きさや外観が変わったときだけ描き直して取っておく |
| 毎回描くもの | 表示シンボル（点灯は濃く、消灯は薄く）と液晶のドット。字の升の液晶（PC-E200 系、PC-G813 の本体）は升の間にドットを描かない |
| リアル表示 | ドットが升の横 82 %、縦 86 % を占め、消えたドットも薄く出す。画面の 1 ピクセルに 1 ドットより小さくなるときは、ふつうの表示で描く（エミュレータと同じ） |
| 液晶の残像 | ドットごとの濃さ（0〜255）でインクを重ねる。濃さは `media/afterimage.js` が、`g850dbg` の `frame` の `shades`（[8.5](08_DEBUG_SERVER.md#85-実行のループ)）から、時間を追って計算する（下） |
| 書体 | エミュレータの Windows 版と同じ Arial、Arial Narrow、Arial Black、Century Gothic、Yu Gothic UI。ない OS では代わりの書体で描く。印字はエミュレータと同じく、測った幅と高さに伸ばして合わせる |

**液晶の残像。** パネルの上の欄で「残像なし」「見やすい残像」（既定）「実機に近い残像」を選びます。ページは選んだものを `vscode.setState` の `afterimage` に覚え、`ready` と `lcd` のメッセージで `panel.ts` に渡します。`panel.ts` は、`info` の `lcdModes` にあればそれを、なければ `smooth` を `g850dbg` の `lcd` に渡し、使うものと選べるものをページに返します。ページは選べないものを選べない形にします。パネルを閉じるか別のマシンに移るときは `none` に戻します。ページは `frame` ごとに、各ドットの行き先（`shades` ÷ 255。`shades` がない `frame` では点・消の 0 か 1）を決め、`requestAnimationFrame` で次のように近づけて描きます。動いているドットがある間は描き続け、全部が行き先に着いたら止めます（ソース）。

| 残像 | 動き | 描く濃さ |
|---|---|---|
| `smooth` | 濃くなるときは時定数 10 ms、薄くなるときは 20 ms | 近づいた値のまま |
| `real` | 時定数 86 ms（両方とも） | 状態 u から f(u) = u^2.06 / (u^2.06 + 1.66 (1 − u)^2.06)。f はガラスとインクの光の量（相対輝度）を混ぜる割合で、それをインクを重ねる濃さに直す（`realTable`） |

`real` の値（86 ms、2.06、1.66）は、PC-G850 エミュレータの作者が PC-G850VS の液晶を毎秒 120 コマで撮って測り、エミュレータ 0.3.0 に入れたものです（エミュレータ 0.3.0 のマニュアル 6 章「実機に近い残像」、`src/ui/LcdMotion.cs` の説明。0.2.0 にはない）。計算のコードはエミュレータから移さず、拡張で書きました（拡張は MIT、エミュレータは GPL のため）。エミュレータの「見やすい残像（フレーム補完）」（0.2.0 までは「残像（フレーム補完）」）にある、1 ドットずつ動くものを滑らせる補完は入れていません。

**外観の決め方。** `src/emu/appearance.ts` の `appearanceFor` が、エミュレータ（`HardwareSettings.LookFor`、`Core.SuggestedAppearance`）と同じ順に決め、`panel.ts` が `state` の `appearance` でページに渡します。

1. 設定 `pcG850.appearance` が、ROM の液晶の作りで選べる外観ならそれ。PC-G850 系の ROM は PC-G850、PC-G850S、PC-G850V、PC-G850VS、PC-E200 系・PC-G802・PC-G813 の ROM は PC-E200、PC-E220、PC-G801、PC-G802、PC-G811、PC-G803、PC-G805、PC-G813、PC-G820、PC-G830、PC-G815 の ROM は PC-G815 です
2. ROM から分かる外観。`g850dbg` の `family` が `G813` なら PC-G813、`G815` なら PC-G815、`G802` なら PC-G802、`E200/E220` なら PC-E220 です
3. 液晶の作りの既定。PC-G850 系は PC-G850V です（PC-G850、PC-G850S の ROM でも、エミュレータと同じく PC-G850V）

エミュレータは ROM ごとに選んだ外観を覚えますが、拡張では設定がその代わりです。ワークスペースの設定にすると、そのワークスペースの外観になります。設定を変えると、開いているパネルもすぐ描き直します。

**ライセンス。** エミュレータは GPL-2.0-or-later、拡張は MIT です。`media/pocket.js` は数値と配置のデータだけでなく、描き方のコードもエミュレータから移しています。エミュレータと拡張は同じ作者のもので、作者が拡張に MIT で入れています。エミュレータの印字の絵は、拡張にも VSIX にも入れません。

**確かめ方。** エミュレータの `--shot`（`model:PC-G850VS view:Body` など）の絵と、同じ大きさに描いた `pocket.js` の絵を並べ、差を見て比べました（PC-G850、G850S、G850V、G850VS、PC-E200、E220、G802、G805、G813、G815。実験）。テスト「appearance of the machine」（`src/test/appearance.test.ts`）は、外観の決め方、設定の一覧、外観ごとのキーの名前が `g850dbg` の名前と合うこと、系統ごとの幅と表示シンボルを確かめます。

### マシンは 1 台（MachineHub）

パネルが映すマシンは `MachineHub`（`src/emu/hub.ts`）が決めます。

| 状況 | 映すもの |
|---|---|
| デバッグ中 | そのデバッグのマシン（題は「デバッグ: sum.asm」など） |
| デバッグしていない | パネル用に起動したマシン（BASIC のプロンプトで実時間で動いている） |
| デバッグが始まった | 前のマシンがパネル用ならそれを止め、デバッグ中のものなら後ろにしまう |
| デバッグが終わった | しまってあった、まだ動いているデバッグのマシンに戻す |

パネル用のマシンを起動している間にデバッグが始まったときは、遅れて来たパネル用のマシンを捨てます（`attach`）。

### ページとのやり取り

| ページから | すること |
|---|---|
| `key` | キーを押す、離す（`g850dbg` の `key`） |
| `type` | 文字を打つ（`type`） |
| `control` | 実行、一時停止、リセット、速さ、画面の文字のコピー、起動、デバッグ画面 |
| `inspect`、`watches`、`set` | 変数とウォッチの一覧を読む、書き換える（`src/emu/inspector.ts`） |
| `ready`、`lcd` | ページの準備ができた、液晶の残像（なし、見やすい、実機に近い）を選んだ。選んだものを `g850dbg` の `lcd` で伝える（`src/emu/panel.ts`） |

拡張からは `frame`（画面）、`state`（題、実行中か、止まった理由）、`inspection` を送ります。デバッグ中の一時停止はデバッガーを通します（BASIC では次の行の始めで止める。[9.4](09_DEBUGGER.md#94-basic)）。

`Inspector` は、デバッグしていなくても、実行の合間に RAM から BASIC の変数、レジスタとフラグ、デバッグ中の ASM のラベルを読みます。ウォッチの式は、BASIC の変数（`A`、`B$`、`P(1)`）、レジスタ、`[番地]` か `(番地)`（`:2` で 2 バイト）、数とプログラムのシンボルの式です。ウォッチの一覧はワークスペースごとに覚えます（`workspaceState` の `pcG850.watches`）。

### デバッグ画面

「デバッグ画面を開く」（`pcG850.openDebugger`、`src/emu/debugPanel.ts`、`media/debug.js`）は、PC-G850 エミュレータのデバッグ画面と同じものを出します。Z80 のレジスタとフラグ、メモリマップ、64 KB の HEX 表示（RAM だけ書き換えられる）、BIN の読み込みと書き出しです。

メモリマップは `src/emu/ramLayout.ts` が RAM から読んで作ります。

| 範囲 | 種類 |
|---|---|
| 0000h〜00FFh | RST の入口など |
| 0100h〜[7FFEh] − 1 | 機械語の領域（モニタの `USER`） |
| [7FFEh]〜 | ファイルと TEXT |
| [79E1h]〜[79E3h] | BASIC のプログラム |
| [79E3h] + 1〜[79FCh] − 1 | 空き |
| [79FCh]〜7700h（古い機種は 7800h）の下 | 変数 |
| 7700h〜77FFh | ワーク（PC-G850 シリーズ） |
| 7800h〜78CFh | 固定変数 A〜Z |
| 78D0h〜7FFFh | ワークとスタック |
| 8000h〜BFFFh、C000h〜FFFFh | ROM の頁 0、選んだ頁 |

番地は[解析 10 章](../analysis/10_WORK_AREA.md)のものです。変数の上の端が PC-G850 シリーズで 7700h、PC-E220・G815 などで 7800h なのは、ROM で動かして確かめました（実験）。

## 7.6 設定と、探す順番

設定は、`package.json` の `contributes.configuration` で次の 6 つの節に分けています（この順に並ぶ）。場所の設定（最初の 2 つの節の 7 つ）は、説明の頭に要るかどうかを書き、信頼していないフォルダでは使いません（[6.3](06_EXTENSION_ARCHITECTURE.md#63-プロセスと信頼の境目)）。

| 節 | 設定 | 既定 | 内容 |
|---|---|---|---|
| エミュレータの場所 | `pcG850.emulatorPath` | 空 | エミュレータのフォルダ。`g850core.dll` と `rom` を探す。エミュレータで動かすのに要る（インストールしてあるか PATH にあれば空のまま） |
| | `pcG850.romPath` | 空 | ROM ファイル（任意） |
| | `pcG850.corePath` | 空 | `g850core.dll`（任意） |
| | `pcG850.serverPath` | 空 | `g850dbg.exe`。空なら拡張の `out/server/`（任意） |
| 外部ツールの場所（使うときだけ） | `pcG850.asm.assemblerPath` | 空 | 「アセンブル」で `.asm` を組む `g850asm`。空なら PATH から探す |
| | `pcG850.c.zccPath` | 空 | z88dk の `zcc`。空なら `G850_ZCC`、`PATH` の順（`findZcc`） |
| | `pcG850.sdas.sdccPath` | 空 | SDCC の `bin`。空なら `G850_SDCC`、`PATH`、Program Files の `SDCC\bin` の順（`findSdas`、[14 章](14_SDAS.md)） |
| BASIC | `pcG850.basic.requireLineNumbers` | `true` | 行番号のない行を報告する |
| | `pcG850.basic.checkMissingTargets` | `true` | 飛び先の行番号があるかを確かめる |
| アセンブリ | `pcG850.asm.includeDirectories` | `[]` | `INCLUDE` と `INCBIN` を探す追加のフォルダ |
| | `pcG850.asm.defines` | `{}` | アセンブルの前に定義する名前 |
| | `pcG850.asm.syntax` | `auto` | ASM の書式。`auto`、`builtin`、`g850asm`、`sdas`（`assemblerOptions`、7.12、[14 章](14_SDAS.md)） |
| | `pcG850.sdas.linkOptions` | `["-b", "_CODE=0x100"]` | sdasz80 の書式のソースで `sdldz80` に渡す区域の置き場所（`DEFAULT_LINK_OPTIONS`） |
| | `pcG850.asm.assembler` | `g850asm` | `F5` とテストで組むもの。`g850asm` か `builtin`（本体のアセンブラ。`usesBuiltinAssembler`、7.12） |
| C | `pcG850.c.compiler` | `auto` | `.c` のコンパイラ。`auto`、`builtin`、`z88dk`（`cCompilerFor`、7.11） |
| | `pcG850.c.options` | `-clib=g850b` ほか 4 つ | `zcc +g800` に渡すオプション（`DEFAULT_C_OPTIONS`） |
| エミュレータ | `pcG850.speed` | `1` | 速さ（1 = 実機と同じ、2 = 2 倍、0 = 最高速） |
| | `pcG850.openPanelOnDebug` | `true` | デバッグを始めたらパネルを開く |
| | `pcG850.appearance` | `auto` | パネルの本体の外観（`appearanceFor`、7.5） |

場所の設定は、`${workspaceFolder}`、先頭の `~`、ワークスペースからの相対パスを読みます（`expand`）。`pcG850.c.zccPath` と `pcG850.c.options` は `cOptions`（`src/emu/config.ts`）が読み、デバッグアダプターとテストのエクスプローラーが使います。コマンド `g850` は `cSettings`（`src/cli/options.ts`）で、`--zcc`、`G850_ZCC`、利用者の設定、`PATH` の順に探します。「環境を確認」は `zcc` を調べません。

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  E{"pcG850.emulatorPath"} -->|空| P["PATH の中で<br>g850core.dll か PC-G850.exe<br>のあるフォルダ"]
  P -->|ない| I["インストール先<br>Program Files か<br>LocalAppData の PockeComG850"]
  E -->|ある| F["そのフォルダ"]
  P --> F
  I --> F
  F --> C["app、.、bin の g850core.dll<br>デバッグ用の関数があるものを優先"]
  F --> R["rom、app/rom の *.ROM<br>PC-G850VS → V → S → G850、<br>ほかは名前の順"]
```

`pcG850.corePath`、`pcG850.romPath` が空でなければ、そちらを先に使います。インストーラーで入れたエミュレータ（フォルダに `PockeComG850.installed` がある）は、ROM を `%LocalAppData%\PockeComG850\rom` からも探します（`inEmulatorFolder`、`src/setup/find.ts`）。

アセンブリのプログラムが `e200.inc` か `g815.inc` を INCLUDE していると（INCLUDE したファイルの中も含む。`Program.inputFiles`）、`launch.json` の `rom` がないときに限り、その機種の ROM を `pcG850.romPath` の ROM と同じフォルダとエミュレータの `rom` フォルダから探します（`machineConfig` の `machine`、`src/emu/machineGuess.ts`）。ROM は名前でなく中身で選びます（エミュレータの `Core.FamilyOfRom` と同じ決め方を `romFamily` に写した）。`startMachine` は起動した後に、`g850dbg` の `family` がその機種のもの（`E200/E220`、`G815`）であることを確かめ、「…を INCLUDE しているので … の ROM で動かします: …」の 1 行を出します。使う所は、デバッグアダプター（`F5` と「エミュレータで実行」）とテストのエクスプローラー（`src/emu/testController.ts`）です。パネルだけを開くときは、今までどおりです。見つからないときと両方を INCLUDE しているときは、置くファイルを書いたエラーにします（[ツール 26.10](../tools/26_INCLUDE_FILES.md#2610-pc-e200--e220-と-pc-g815)）。

足りないものがあると `SetupError` を出し、直す設定の名前とボタンを付けて知らせます。エミュレータのフォルダが分からないときは「フォルダを選択」を出し、選んだフォルダを利用者の設定に書きます（`showSetupError`、`pickEmulatorFolder`）。

### 環境を確認

「環境を確認」（`pcG850.checkSetup`）のページ（`src/setup/panel.ts`、`media/setup.js`）は、`checkSetup`（`src/setup/check.ts`）が返す項目を並べます。

| 項目 | 確かめること |
|---|---|
| 内蔵アセンブラ | 常に使える（診断、F5、テスト、「BIN を作成」に使う） |
| `g850asm` | 設定のファイルか PATH にあるか、動くか。「アセンブル」で `.asm` を組むときだけ要る |
| エミュレータのフォルダ | 設定か PATH かインストール先。ワークスペースにあれば候補として出す |
| `g850core.dll` | あるか。中に `g850_debug_run` の文字があるか（`hasDebugger`） |
| ROM | あるか。大きさが 16 KB の倍数（先頭に 64 バイトがあってもよい）か |
| 動作環境 | Windows か |
| デバッグサーバー | `g850dbg.exe` があるか |
| .NET ランタイム | `dotnet --list-runtimes` に `Microsoft.NETCore.App 10.` があるか |
| 起動の確認 | 上が全部そろっていれば、実際に `open` して系統、ROM、液晶の大きさ、かかった時間を出す |

項目ごとに「設定を開く」「これを設定に入れる」「ファイルを選択」「フォルダを選択」「ダウンロード ページを開く」のボタンを付けます（`Fix`）。

## 7.7 コマンド

| コマンド ID | 表示 | 実装 |
|---|---|---|
| `pcG850.openAsBasic`、`pcG850.openAsAsm` | PC-G850 BASIC / アセンブリとして開く | `extension.ts` の `openAs` |
| `pcG850.assemble` | アセンブル | `extension.ts`。保存してから、`.asm` は `g850asm` を起動して出力パネル「PC-G850」に出す。sdasz80 の書式のソースは SDCC で組んで `.ihx` をソースの隣に作る（[14 章](14_SDAS.md)） |
| `pcG850.makeBin` | BIN を作成 | `src/emu/makeBin.ts`。内蔵アセンブラで `名前.bin` と `名前.ihx` を作り、実機で打つ `MON`、`USER…`、`CALL &H…` を出力パネルに出す |
| `pcG850.newProgram` | 新しいプログラムを作成 | `src/project/commands.ts`、テンプレートは `templates.ts` |
| `pcG850.newPicture` | 新しいドット絵を作成 | 144 × 48 の `.lcd` か、大きさを選んだ `.spr` を作る（名前は英数字と `_` `-`） |
| `pcG850.copyIncludes` | INCLUDE ファイルをコピー | 拡張の `inc/` から選んで写す。同じ名前があれば写さない |
| `pcG850.placeSkill` | AI 用のスキルを置く | `.claude/skills/pc-g850` と `.agents/skills/pc-g850` に写す（`installSkill`） |
| `pcG850.checkSetup` | 環境を確認 | 7.6 |
| `pcG850.openEmulator`、`pcG850.openDebugger` | エミュレータを開く、デバッグ画面を開く | 7.5 |
| `pcG850.debugFile`、`pcG850.runFile` | エミュレータでデバッグ、エミュレータで実行 | `launchFile`。`mode: "basic"` の構成で `startDebugging`（実行は `noDebug`）。ASM、BASIC、C のエディタに出す |
| `pcG850.setupCIntelliSense` | 本体の C の IntelliSense を設定 | `src/project/cIntelliSense.ts`。7.11 |

「アセンブル」は、`.asm` では `.cmd` や `.bat` の `g850asm` を `cmd.exe` を通して起動します。ファイル名の `&` や `%` がコマンドとして読まれないように、引数の作り方を `src/asm/invocation.ts` にまとめています。

テンプレートは 8 つです（`src/project/templates.ts`）。

| ID | 内容 | 作るファイル |
|---|---|---|
| `basic` | 数当て（INPUT、RND、IF、GOTO） | `.bas` |
| `c` | 1 から 10 までを足す関数、大域変数、`printf`。z88dk の `zcc` でビルドする（2026-12-03 から） | `.c` |
| `cbuiltin` | 二乗の表を出してキーを待つ。関数を `#include "…"` のヘッダーに分ける。本体の C で動かす。注釈も本体に入るので ASCII だけで書き、ヘッダーの名前は本体のファイル名にできる 8 文字にする（`builtinHeaderName`。2026-12-03 から） | `.c`、`.h` |
| `game` | 背景、キャラクタ、キー、当たり判定、点数、音。`screen.inc`、`sprite.inc`、`pad.inc`、`game.inc`（始まりと終わり、時間待ち、音）、`random.inc`（乱数）を使う（2026-12-02 から。作り方は[ツール 28 章](../tools/28_GAME.md)） | `.asm`、`.lcd`、`.spr` 2 つ |
| `screen` | 絵を `WRPSTR` で出してキーを待つ | `.asm`、`.lcd` |
| `routine` | POKE / PEEK で値を受け渡す機械語と、`CALL &H100` で呼ぶ BASIC | `.asm`、`.bas` |
| `text` | ROM の `PRINT` で 1 行出す | `.asm` |
| `minimal` | BASIC へ戻るだけ | `.asm` |

名前は「英字で始まる 8 文字までの英数字と `_`」です。

## 7.8 速さ

| 処理 | かかる時間 | 理由 |
|---|---|---|
| 診断 | 1 文字ごとに全体をアセンブルし直す | 待ち時間を入れていない。遅くなったら、ここに間を置くのが最初の手 |
| 名前の集め方 | ワークスペースの検索を 5 秒覚える | ホバーのたびに探し直さない |
| 画面 | `g850dbg` が 1 秒に 60 回まで、変わったときだけ送る | [8.5](08_DEBUG_SERVER.md#85-実行のループ) |
| 環境を確認の起動 | 0.4〜1 秒（`started: … 431 ms`、`967 ms`。実験） | `g850dbg` を起動して `open` するだけ |

## 7.9 変更の手順

### 設定を足す

1. `package.json` の `contributes.configuration` に足す。実行ファイルの場所なら `restrictedConfigurations` にも足す。
2. `package.nls.json`（英語）と `package.nls.ja.json`（日本語）に説明を足す。場所の設定は、説明の先頭に要るかどうか（日本語は「**エミュレータで動かすのに必要です。**」「**任意。**」「**〜を動かすときだけ必要です。**」）を書き、エミュレータの場所なら「エミュレータの場所」、外部ツールなら「外部ツールの場所（使うときだけ）」の節に入れる。
3. 読む所に足す。エミュレータ関係は `src/emu/config.ts` と、コマンド `g850` の `src/cli/options.ts`（`pcG850.` の利用者の設定を読む）。
4. [ツール 17 章](../tools/17_VSCODE_EXTENSION.md)の表に足す。

### コマンドを足す

1. `package.json` の `commands` と、出す場所の `menus`。
2. `package.nls*.json` の題。
3. `extension.ts` の `registerEmulator` か `registerProject` で登録する。
4. コマンド `g850` にも同じ働きを足すなら `src/cli/main.ts` の `COMMANDS`。

### テンプレートを足す

`src/project/templates.ts` の `templates()` に足します。テスト「new programs」が、すべてのテンプレートが日本語と英語の両方で 0100h にアセンブルできること、`g850asm` と同じバイトになることを確かめます。C のテンプレートは、`zcc` があるときにテスト「builds the template of a new C program, in both languages」（`src/test/cDebug.test.ts`）がビルドを確かめます。本体の C のテンプレートは、テスト「makes a template that goes into the machine as it is, under a name the RAM disk can have」（`src/test/builtinC.test.ts`）が、本体に入れられない文字がないことと、ヘッダーの名前を確かめます。`templates()` の最初のものが `g850 new` の既定なので、`basic` を先頭に置いたままにします。エミュレータのコマンドライン `pokecom-g850` と ROM があれば、「new programs in the emulator」がテンプレートごとに動かして確かめます。

### BASIC の診断を足す

`src/linter/parser.ts` に `G850` で始まる新しいコードで足し、`src/test/basic.test.ts` の「reports what the machine does not take」に例を足します。本体が受け付けるかどうかは、エミュレータで打って確かめてから決めます（[AGENTS.md](../../AGENTS.md)）。

## 7.10 気をつけること

- エディタの中の文字と、ディスクの中身は違うことがあります。F5 は保存していない文字を、`INCLUDE` はディスク（開いていればエディタ）の文字を読みます。
- 診断と F5 は TypeScript のアセンブラ、「アセンブル」は C# の `g850asm`（sdasz80 の書式のソースでは SDCC）です。両者がずれたら、テスト「parity with g850asm」で見つけます。
- ウェブビューのページに外のファイルやスクリプトを足すときは、Content-Security-Policy と `localResourceRoots` を広げないで済むように、`media/` に置きます。

## 7.11 本体の C

`.c` を本体内蔵の C で動かす作りです（2026-12-03 から）。使い方は[ツール 32 章](../tools/32_BUILTIN_C.md)にあります。

| ファイル | 役目 |
|---|---|
| `src/c/builtin.ts` | エミュレータを使わない部分。コンパイラの決め方（`guessCCompiler`、`chooseCCompiler`）、ファイルの読み方（UTF-8 と Shift_JIS、`decodeSource`）、本体の文字への置き換え、`#include "…"` をたどる（`buildBuiltinProgram`）、TEXT の行の形（`textImage`、`flatImage`）、RAM のポインタ（`ramLayout`）、RAM ディスクのファイルを置く・置き換える（`putFile`）、TEXT を入れる（`putText`）、画面の読み方（`readCScreen`） |
| `src/emu/textArea.ts` | 本体のアセンブラ（7.12）と共通の部分。TEXT を入れる（`loadText`）、TEXT の行番号からファイルと行へ（`placeOf`）、キーを押す（`tapKeys`）、画面が決まるまで動かす（`runUntil`） |
| `src/emu/builtinC.ts` | `BuiltinCSession`。入れる（`load`）、`2ndF` `TEXT` と `G` でコンパイルして動かす（`compileAndRun`）、TEXT の行番号からソースのファイルと行へ（`where`） |
| `src/debug/builtinCAdapter.ts` | 実行だけのデバッグアダプター。`extension.ts` のファクトリーが、`isBuiltinCProgram` が真の構成（`.c` で、決まったコンパイラが `builtin`）のときにこれを作る |
| `src/project/cIntelliSense.ts`、`cinclude/pc-g850-c.h` | 「本体の C の IntelliSense を設定」 |
| `src/emu/testfile.ts` | `BuiltinCTarget` と `runBuiltinC`（テスト） |
| `src/cli/main.ts` | `g850 run`、`g850 test` の `--compiler` と本体の C の分かれ道 |

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart LR
  S[".c と #include のファイル"] --> B["buildBuiltinProgram<br>文字、名前、行の長さ"]
  B --> L["BuiltinCSession.load<br>空きを比べる<br>putFile、putText"]
  L --> G["2ndF TEXT、G"]
  G -->|間違い| W["where<br>#include の行なら<br>findInInclude"]
  G -->|動いた| R["continue<br>*EXIT を見張る"]
  W --> P["問題のビュー"]
```

**決め方。** `cCompilerFor`（`src/emu/config.ts`）が、`launch.json` の `compiler`、設定 `pcG850.c.compiler`、ソース（保存していなければエディタの中身）の順に決めます。z88dk に決まって `zcc` がないときのエラーは `missingZccFor`（`src/c/zcc.ts`）が作り、本体の C で動かす方法を足します。

**読み方。** `documentReader` は、保存していない開いた文書ならその文字を、ほかはディスクのバイトを `decodeSource` で読みます。UTF-8 として読めて全部の文字が本体にあれば UTF-8、そうでなければ Shift_JIS として読み直します。本体にない文字は、間違いにして本体に入れません。

**RAM に入れる。** ファイルを足す、置き換える、TEXT を入れ替えるときは、ROM の MEMINS / MEMDEL と同じく、後ろの領域をずらして、ずらした所より後ろを指すポインタ（`7FFEh`、`77B9h`、`7973h`、`7975h`、`79E1h`、`79E3h`）を直します（`shift`）。書く前に `growth` で要るバイト数と空き（`79FCh` − `79E3h` − 1）を比べ、足りなければ何も書きません。行番号のない行は `78E3h` の増分ずつ番号を付け、空の行を入れません（ROM の SIO の Load と同じ。[ツール 32.3](../tools/32_BUILTIN_C.md#323-本体に入るまで)）。

**間違いの場所。** 本体は `#include` したファイルの中の間違いを `#include` の行の番号で出します。`compileAndRun` は、その行が `#include` なら、状態を保存し、入れる前の状態に戻して、`#include` の所にファイルの中身を並べた TEXT（`flatImage`）を入れ、`C` でコンパイルし直して行番号を読み、元の状態に戻します（`findInInclude`）。

**実行の後。** アダプターは `continue` で動かし続け、0.5 秒ごとに画面を読んで、`*EXIT` と実行中のエラーをデバッグコンソールに 1 度だけ出します。ブレークポイントは `verified: false` で返し、ステップの要求は断ります。

## 7.12 本体のアセンブラ

本体の内蔵アセンブラ（`ASMBL`）のためのソースを扱う作りです（2026-12-03 から）。使い方は[ツール 33 章](../tools/33_BUILTIN_ASM.md)にあります。書式（どう読むか）と、組むもの（どこでバイトを作るか）を別に決めます。

| ファイル | 役目 |
|---|---|
| `src/asm/builtinSyntax.ts` | C# の `BuiltinAssembler.cs` を移したもの。書式の決め方（`detectSyntax`、`chooseSyntax`）、行番号を外す（`builtinLines`）、左から順の式（`evaluateBuiltin`）、2 回のパス（`assembleBuiltin`） |
| `src/asm/assembler.ts` | `assemble` が、書式が `builtin` なら `assembleBuiltin` に回す |
| `src/asm/definition.ts` | `maskLineNumber` が行番号を空白にする。定義へ移動、ホバー、候補が、行番号の後ろをふつうの行として読む |
| `syntaxes/pc-g850-asm.tmLanguage.json` | 行番号（`line-numbers`）、行番号のすぐ後ろのラベル、`@ ? [ ]` の入った名前、`1010B` |
| `src/emu/builtinAsm.ts` | 本体で組む。ソースを TEXT の形にする（`asmSourceFile`）、画面の読み方（`readAsmScreen`）、`2ndF` `BASIC`、`A`、`A` で組んで間違いを集める（`assembleOnMachine`）、領域の確保と比べ方（`assembleProgram`、`firstDifference`） |
| `src/emu/textArea.ts` | 本体の C と共通。TEXT を入れる、行番号からファイルと行へ、キー、画面が決まるまで動かす |
| `src/emu/prepare.ts` | `reserveArea`。プログラムの大きさだけ `USER` を確保する（`loadProgram` と共通） |
| `src/emu/config.ts` | `assemblerOptions` の `syntax`、`usesBuiltinAssembler` |
| `src/debug/adapter.ts` | `machineAsm` のとき、書式 `builtin` で組み、`loadProgram` の代わりに `assembleProgram` を呼ぶ |
| `src/emu/testfile.ts`、`src/emu/testController.ts` | テストのファイルの `"assembler"` と `machineAssembler` |
| `src/cli/main.ts`、`src/cli/options.ts` | `--syntax`、`--assembler`（`asmSettings`） |

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart LR
  S[".asm"] --> C["chooseSyntax<br>注釈か、全部の行の数字"]
  C --> A["assembleBuiltin<br>バイト、行、名前"]
  A -->|assembler が g850asm| L["loadProgram<br>バイトを書く"]
  A -->|assembler が builtin| M["assembleProgram<br>USER を確保、TEXT に入れる"]
  M --> K["2ndF BASIC、A、A"]
  K -->|間違い| W["DOWN で次へ<br>placeOf で行へ"]
  W --> P["問題のビュー"]
  K -->|complete| B["CLS、BASIC<br>バイトを比べる"]
```

**決め方。** 書式は、`launch.json` の `syntax`、設定 `pcG850.asm.syntax`、ソースの順に決めます（`chooseSyntax`。ソースは `; syntax: builtin`、`; syntax: g850asm`、`; syntax: sdas` の注釈、なければ空でない全部の行が数字で始まるか。拡張子 `.s` と sdasz80 だけの書き方は `sdas`。[14 章](14_SDAS.md)）。組むものは、`launch.json` の `assembler`、設定 `pcG850.asm.assembler`、テストのファイルの `"assembler"` の順です（`usesBuiltinAssembler`、`machineAssembler`）。本体で組むときは、書式をいつも `builtin` にします。

**本体で組む。** 先に `assembleBuiltin` で組んだ大きさだけ `USER` を確保します（PC で間違いがあって大きさが分からないときは 100h 多く）。ソースは本体の文字に置き換え、行番号がなければ ROM の SIO の Load と同じく番号を付けて TEXT に入れます。`2ndF` `BASIC` が選ぶ画面（`Assembler  Casl  Pic`）を出したら `A`、アセンブラの画面（`ASSEMBLER`、`user area=`）を確かめて `A` を押します。間違いの画面は描いている途中を読まないように、同じ画面が続くまで待って読みます。`DOWN` で次の間違いへ進み、画面が変わらなければ（`USER AREA OVER` など）そこで終えます。最後に `CLS`、`BASIC` で BASIC の RUN モードに戻ります。

**間違いの場所。** 画面の 2 行目の行番号を `placeOf` でソースのファイルと行にし、問題のビュー（集まり `pc-g850-builtin-asm`、`source` は「本体のアセンブラ」）に出します。メッセージは本体の文に、行番号とアドレスを足したものです（`mistakeIssue`）。本体で通って PC で間違いがあるときは、PC の間違いでデバッグを止めます。

**比べる。** 本体が書いた `USER` の中身を、PC で組んだバイトと比べ、違う最初のアドレスを出力に出します（`firstDifference`）。デバッグの行とブレークポイントは、PC で組んだ行の表を使います。テスト「assembles each sample into the bytes g850asm makes」（`src/test/builtinAsm.test.ts`）が、サンプルごとに両方のバイトが同じことを確かめます。

## まとめ

| 覚えること | 内容 |
|---|---|
| 診断 | 1 文字ごと。ASM は内蔵アセンブラ、BASIC は `linter/parser.ts` |
| 候補と説明 | 命令の表、`g850.inc` の 4 つの部、`AsmNames` の名前 |
| ドットエディタ | `.lcd` 864 バイト（表示 RAM の並び）、`.pixels` 6912 バイト、`.spr` は 4 バイトの頭とコマ |
| パネル | `MachineHub` の 1 台を映す。デバッグ中はデバッガーのもの |
| 設定 | 空なら PATH、インストール先の順。信頼していないフォルダの場所の設定は使わない |
| 本体の C | `src/c/builtin.ts` で読んで形を作り、`BuiltinCSession` が RAM に入れて `G` を押す。実行だけ |
| 本体のアセンブラ | 書式は `chooseSyntax`、組むものは `usesBuiltinAssembler`。本体で組んでも、行の表は PC で組んだもの |

## 次に読むもの

- [デバッグサーバー](08_DEBUG_SERVER.md): パネルとデバッガーの先にあるもの
- [INCLUDE ファイル（ゲーム用）](10_EXTENSION_INCLUDE_FILES.md): `.lcd` と `.spr` を描くルーチン
- [ツール 17 章](../tools/17_VSCODE_EXTENSION.md): 使う人向けの説明
