# Change Log

## 未公開

- エミュレータのパネルに液晶の残像を足しました。パネルの上の欄で「残像なし」「見やすい残像」「実機に近い残像」から選べ、既定は「見やすい残像」です。選んだものはパネルが覚えます（`docs/tools/21` 21.7、`media/afterimage.js`）。
  - 「見やすい残像」は、ドットが点いていた時間の割合の濃さへ、濃くなるときは 10 ミリ秒、薄くなるときは 20 ミリ秒で近づきます。速い点滅は灰色に見えます。PC-G850 エミュレータの「残像（フレーム補完）」のうち、動くものを滑らせる補完は入れていません。
  - 「実機に近い残像」は、PC-G850 エミュレータの次の版（0.2.0 の次）と同じく、PC-G850VS の液晶を撮って測った速さ（時定数約 86 ミリ秒）と濃さで描きます。エミュレータの `g850core.dll` に `g850_pixels_scan` があるとき（エミュレータ 0.2.0 の次の版から）だけ選べます。ないときは選べない形で並び、「見やすい残像」で描きます。
  - `g850dbg` に要求 `lcd` を足し、`frame` の通知に残像の濃さ（`shades`）を付けられるようにしました。`info` の `lcdModes` で、コアが出せる残像が分かります（`docs/design/08` 8.5）。

## 0.1.1

0.1.0 のあとで直したことです。

- ASM のステップオーバー: 戻り番地をスタックから取り出すルーチン（`POP` で取り出し、`JP (HL)` などで戻るもの）をステップオーバーすると、ルーチンの中で止まったり、呼び出し元を通り越したりしていたのを直しました。中で呼ぶルーチンも戻り番地を取り出す場合と、中の呼び出しが長く、時間の区切りをまたぐ場合も直しました（`server/Program.cs`）。
- `F5` と「エミュレータで実行」: `launch.json` の `program` が `.ihx`・`.hex` のとき、ソースとしてアセンブルしようとしていたのを直しました。Intel HEX の機械語として読みます。
- ASM の書式の自動判定: `JP (IX)`、`LD (IX),A`、`INC (IY)` を sdasz80 の `d(ix)` と、`.list:` のようなラベルを sdasz80 の疑似命令と取り違えていたのを直しました（`src/asm/builtinSyntax.ts`）。
- 本体の内蔵アセンブラの書式: 1 パス目のエラー（後ろで決まる名前で割るなど）を捨てていて、ラベルの番地とバイトが違っていたのを直しました。`g850asm` と同じくエラーにします。
- sdasz80 の書式（`src/asm/sdasSyntax.ts`）:
  - `.db`・`.dw` の 2 つ目以降の値の `.` が行の初めの番地になっていたのを直しました。
  - 範囲を超えた `RST`、`IM`、`BIT`、`SET`、`RES` を、警告からエラーにしました（sdasz80 と同じ）。
  - `.rept` を黙って 4096 回で打ち切っていたのを、1 つで 65536 回、全部で 100 万回までにし、超えたらエラーにしました。
  - `'A'` の閉じる引用符で、オペランドの区切りとコメントの始まりを読み違えていたのを直しました。オペランドのない `in` で止まっていたのも直しました。
- sdasz80 の書式のラベルの書き換え（変数のビュー、ウォッチ）: 小文字のラベルを書き換えられないか、大文字の同じ名前のラベルに書いていたのを直しました（`src/emu/asmValues.ts`）。
- 信頼していないワークスペースでは、設定 `pcG850.c.options` と `pcG850.sdas.linkOptions` を使わないようにしました（`zcc` と `sdldz80` に渡すため。`restrictedConfigurations`）。
- BASIC を RAM に入れるときの中間コードを、PC-G850V の ROM と同じにしました（`src/emu/basic.ts`。`docs/analysis/18_BASIC_INTERNALS.md`）:
  - キーワードでない英字で始まった名前の中では、キーワードを探しません（`SCORE` の `OR`）。
  - 行の初めと、`GOTO` などの後ろの `*` で始まるラベルは、文字のままにします。
  - `SQR.25` のように、省略形の展開先が `.` の前の文字そのものなら、`.` は小数点になります。
  - `ELSE` と `'` の前には、前が `:` でも `:` を入れます。
  - `GOTO` などの後ろでも、65280 以上の数は数字のままにします。
- BASIC の文法チェック: 上の中間コードに合わせ、`G850013`（名前の中のキーワード）を消しました。`G850023`（`THEN`・`ELSE` のすぐ後の代入に `LET` がない）を、エラーから警告にしました（ROM は `LET` がなくても動きます）。
- 本体の C: RAM ディスクのファイルを短いもので置き換えると、その後ろのファイル、TEXT、BASIC のバイトを消していたのを直しました（`src/c/builtin.ts`）。
- C のデバッグ（`src/c/debugInfo.ts`、`src/c/values.ts`。`docs/tools/31_C_DEBUG.md` 31.7、31.8）:
  - `{ }` の中で宣言した局所変数を、止めた所のブロックの外でも出していて、書き換えると別の変数の場所に書いていたのを直しました。そのブロックの行で止めたときだけ出し、同じ名前は内側のものを出します。どのブロックのものか決められない名前は出しません。
  - sdcc の `static` の局所変数が同じ名前の大域変数の番地や、別のブロックの同じ名前の変数の番地になっていたのを直しました。
  - sdcc が作業用の領域（`sloc`）をスタックに置いた関数では、`{ }` の中の変数の位置がずれていました。その変数は「見られない」と出すようにしました。
  - sdcc で `IX` を使わない関数の引数の値が違っていたのを直しました。関数を呼んだときの `SP` から数えます。
- z88dk の C: Windows の一時フォルダのパスに日本語などの ASCII でない文字があると、ビルドがいつも失敗していたのを直しました。そのときは `%ProgramData%\pc-g850-c` など ASCII のパスのフォルダを使います（`src/c/zcc.ts`。`docs/tools/31_C_DEBUG.md` 31.3）。
- z88dk の C のテスト: メモリの番地に書いた C の大域変数の名前が、z88dk のライブラリの同じ名前のラベル（`start`、`end` など）の番地になっていたのを直しました。大文字と小文字まで同じ C の名前を先に探します（`Score` と `score`）。
- `g850 skill`: 18.20 より前の Node.js 18 と、20.12 より前の Node.js 20（Ubuntu 24.04 の apt の 18.19 など）で失敗していたのを直しました（`src/cli/skill.ts`）。
- スキル: `references/c.md` に、一時フォルダのパスに日本語があるときの z88dk の出力のフォルダを書きました。

## 0.1.0

Visual Studio Marketplace、Open VSX、npm（`pc-g850-tools`）で出す最初の版です。PC-E500 用の `pc-e500-devtools` を写して、PC-G850 シリーズ（Z80）向けに作り直しました。すぐ下の項目は、その下の「最初に作ったもの」のあとで足したり直したりしたことです。

- 設定の「場所」の節を「エミュレータの場所」（`emulatorPath`、`romPath`、`corePath`、`serverPath`）と「外部ツールの場所（使うときだけ）」（`asm.assemblerPath`、`c.zccPath`、`sdas.sdccPath`）に分けた。場所の設定の説明は、要るかどうか（「エミュレータで動かすのに必要です」「任意」「〜を動かすときだけ必要です」）で始める。設定の名前は変えていない
- コマンド「g850asm でアセンブル」の表示名を「アセンブル」にした（英語は「Assemble with g850asm」を「Assemble」に）。sdasz80 の書式のソースでは g850asm ではなく SDCC で組むため。コマンド ID `pcG850.assemble` は変えていないので、キーの割り当てはそのまま使える
- エミュレータのパネルの本体の絵を、PC-G850 エミュレータ（Windows 版）と同じにした（ケースの形と色、SHARP などの印字（絵ではなく書体で描く）、キーの形・色・刻印、表示シンボル、目盛り。PC-E200 系、PC-G813、PC-G815 の ROM ではその機種の並び）。外観（色と型番）は ROM から決め、設定 `pcG850.appearance`（既定 `auto`）で選べる（`media/pocket.js` はエミュレータの描き方を移したもの、`src/emu/appearance.ts`。`docs/design/07` 7.5）
- エミュレータのパネルの表示の既定を「画面だけ」にした（前は「本体」）。「本体」に切り替えると、そのパネルを閉じるまで本体の絵を出す（`media/emulator.js`）
- ROM を設定していないときにフォルダから選ぶ順を、新しい機種からにした: `PC-G850VS.ROM`、`PC-G850V.ROM`、`PC-G850S.ROM`、`PC-G850.ROM`、なければ名前の順（前は `PC-G850V.ROM` だけを先にしていた）。エミュレータ（画面のあるものと `pokecom-g850`）も同じ順（`src/setup/find.ts`）
- z88dk の C（`.c`）: `F5`、「エミュレータで実行」、`g850 run`、`g850 test`（`"program"` に `.c`）で、z88dk の `zcc +g800` でビルドしてから動かす。`zcc` は設定 `pcG850.c.zccPath`、環境変数 `G850_ZCC`、PATH の順に探す（`g850` は `--zcc` が先）。オプションは設定 `pcG850.c.options`（既定は `-clib=g850b`、`CRT_ORG_CODE=0x200`、`REGISTER_SP=0x200`、`-lm`）。出力は OS の一時フォルダの `pc-g850-c` に置く。ビルドの間違いは問題のビュー（出元 `zcc`）とデバッグコンソールに出す。`zcc` がなければ `g850 test` とテストのエクスプローラーは C のテストを飛ばす（`src/c/zcc.ts`）
- C のデバッグ: `F5` では `-debug -m` でビルドし、`.map` の `__C_LINE_` と CDB の記録から、C の行の番地、関数、大域変数、局所変数、型（整数、`char`、`long`、ポインタ、配列、構造体）を読む。C の行のブレークポイント、関数の名前と C の行の呼び出し履歴、C の行ごとの `F10`・`F11`・`Shift+F11`（`printf` などのライブラリには入らない）、変数のビューの「ローカル」「グローバル」、ウォッチの `a[2]`・`s.x`・`p->x`・`*p`・`&x`、数とポインタの書き換え。sccz80 と sdcc（`-compiler=sdcc`）の両方。sdcc がレジスタに置いた変数は「見られない」と出す（`src/c/debugInfo.ts`、`src/c/values.ts`、`src/debug/adapter.ts`。`docs/tools/31_C_DEBUG.md`）
- テンプレート「C のプログラム」（`g850 new 名前.c`、`--kind c`）と、サンプル `Samples/C`（`hello.c`、`sum.c`。テスト付き）
- 本体の C: `.c` を本体内蔵の C で動かす（設定 `pcG850.c.compiler`、`launch.json` の `compiler`、`g850 run`・`g850 test` の `--compiler`。既定の `auto` はソースから決める）。開いた `.c` を TEXT に、`#include "…"` のファイルを RAM ディスクに入れ、`2ndF` `TEXT` → `G` でコンパイルして実行する（実行だけ）。コンパイルの間違いは、`#include` したファイルの中のものもそのファイルと行で問題のビューに出す。テンプレート「本体の C のプログラム」（`--kind cbuiltin`）、コマンド「本体の C の IntelliSense を設定」（`cinclude/pc-g850-c.h`）、テスト `builtinC.test.ts`（`src/c/builtin.ts`、`src/emu/builtinC.ts`、`src/debug/builtinCAdapter.ts`。`docs/tools/32_BUILTIN_C.md`）
- 本体の内蔵アセンブラ（`ASMBL`）のソース: 全部の行に行番号があるか、`; syntax: builtin` と書いた `.asm` を本体の書式で読む（行番号、行番号のすぐ後ろのラベル、`+ - * /` を左から順の式、`1010B`、`'AB'`、`END` にアドレスなし、`ORG` は戻れない。本体と同じバイト）。設定 `pcG850.asm.syntax`、`launch.json` の `syntax`、`g850 asm` などの `--syntax`（`auto`、`builtin`、`g850asm`）。本体が断る書き方は `ASM080`、後ろで決まる名前を `EQU`・`ORG`・`DS` に書いたときは警告 `ASM081`、行番号の間違いは `ASM082`。色分け、定義へ移動、説明、候補、ブレークポイント、ステップも行番号の付いた行で使える（`src/asm/builtinSyntax.ts`。`docs/tools/33_BUILTIN_ASM.md`）
- 本体のアセンブラで組む: 設定 `pcG850.asm.assembler`、`launch.json` の `assembler`、`g850 run`・`g850 test` の `--assembler`、テストのファイルの `"assembler"` を `builtin` にすると、ソースを TEXT に入れ、`2ndF` `BASIC` → `A` → `A` で本体のアセンブラで組んでから動かす。`USER` はプログラムの大きさだけ確保する。本体のエラーは行のファイルと行で問題のビュー（出元「本体のアセンブラ」）に出し、本体が書いたバイトと PC で組んだバイトを比べて出力に出す（`src/emu/builtinAsm.ts`、本体の C と共通の `src/emu/textArea.ts`）。PC-G850V の ROM で確かめた
- サンプル `Samples/Assembler/BuiltinAsm`（`hello.asm`、`sum.asm`、`syntax.asm`、`keys.asm`。テストは本体のアセンブラで組む）と、テスト `builtinAsm.test.ts`（サンプルごとに本体のアセンブラのバイトと `g850asm --syntax builtin` のバイトが同じこと、間違いの行）、`builtinAsmDap.test.ts`（行番号の付いたソースのブレークポイントとステップ）
- SDCC の `sdasz80` の書式のソース（`.s`。または `.area`、`名前::`、`1$:`、`2(ix)` などの行があるもの、`; syntax: sdas`）: `F5`、「エミュレータで実行」、テストのエクスプローラー、`g850 run`、`g850 test` で、`sdasz80 -plosffw` と `sdldz80 -i -m -u -w -b _CODE=0x100` で組んで、できた Intel HEX を `0100h` から動かす。SDCC は設定 `pcG850.sdas.sdccPath`、環境変数 `G850_SDCC`、PATH、Program Files の `SDCC\bin` の順に探す（`g850` は `--sdcc` が先）。区域の置き場所は設定 `pcG850.sdas.linkOptions`。出力は OS の一時フォルダの `pc-g850-sdas` に置く。リンクしたあとのリスト（`.rst`）から行と番地の対応を読み、ソースの行のブレークポイント、ステップ、ラベルの名前のウォッチとテストが使える。sdasz80 と sdldz80 のエラーは、`.include` したファイルの中のものもそのファイルと行で問題のビュー（出元 `sdasz80`）に出す。SDCC がなければ `g850 test` とテストのエクスプローラーはそのテストを飛ばす。コマンド「アセンブル」は sdasz80 の書式のソースでは SDCC で組んで `.ihx` をソースの隣に作る（`src/asm/sdas.ts`。`docs/tools/34_SDAS.md`、`docs/design/14_SDAS.md`）
- sdasz80 の書式を拡張の中でも読む（`src/asm/sdasSyntax.ts`）: 打っているあいだの間違いの表示、`g850 lint`、`g850 bin`。`#` の要不要、`d(ix)`、`0x`・`0h`・`0b`・`'c`・`"ab`・`<`・`>` の式、ラベル `name::`・`1$:`、`.area` の並び（`_CODE` が先、ほかは出てきた順、`-b`、`(ABS)` と `.org`）、`.macro`（`?名前`）・`.rept`・`.irp`・`.irpc`・`.if` の仲間、`.include`、`.allow_undocumented`。範囲を超えた値は警告。sdasz80 と同じバイトと行の対応になることを SDCC 4.6.0 で確かめた。候補と説明に sdasz80 の疑似命令
- INCLUDE ファイル `inc/sdas/g850_sdas.inc`、`hardware_sdas.inc`、`keycode_sdas.inc`（`g850.inc`、`hardware.inc`、`keycode.inc` を sdasz80 の書式にしたもの。`scripts/sdas-includes.js` が作る）と、サンプル `Samples/Assembler/Sdas`（`hello.s`、`sum.s`。テスト付き）、テスト `sdas.test.ts`（SDCC がなければ sdasz80 と比べる部分を飛ばす）
- テスト `cDebug.test.ts`: `zcc` があれば、sccz80 と sdcc でビルドして読み、デバッグアダプターで止まる、進む、値を見ることを `g850dbg` の上で確かめる（`zcc` がなければ飛ばす）

- ASM の間違いの表示: ほかのソースが INCLUDE している `.inc` などを開くと、別のファイルのラベルがすべて「未定義のシンボル」になっていたのを直した。そのファイルを INCLUDE しているワークスペースのいちばん上のソース（`.asm` が先、次にパスの順）をエディタの中身でアセンブルし、開いたファイルの行の問題だけを、その正しい行と桁に出す。そのソースを書き換えると開いているファイルも調べ直す。見つからなければ今までどおりそのファイルだけを調べる（`src/asmCheck.ts`。`LintIssue` に元の場所 `origin` を足した。`g850 lint` の出力とアセンブルの結果は変わらない）
- `g850 run` と `g850 test` が Intel HEX（`.hex`、`.ihx`）の機械語を読む。書かれた番地にそのまま入れ、開始番地のレコード（種類 03、05）か、なければいちばん前の番地を `CALL` する。それまでは `.ihx` をアセンブリとして読んでいた。z88dk の `zcc +g800` の `.ihx` で確かめた（`docs/tools/30_Z88DK.md`）。テスト `z88dk.test.ts`（z88dk のテストは `zcc` がなければ飛ばす）
- 書き出す Intel HEX の既定の拡張子を `.hex` から `.ihx` にした（z88dk の出力と同じ）。`g850 asm -f hex` と `g850 bin -f hex` の `-o` を省いたときの名前と、「BIN を作成」の `名前.ihx`。読むほうは今までどおり `.ihx` も `.hex` も受け付ける
- PC-G850 の CPU の速さを 8 MHz にした（実機の PC-G850VS で曲を録音して測ると約 8.03 MHz。エミュレータのコアも 8 MHz にした）。`hardware.inc` の `CPU_KHZ` を 9000 から 8000 にし、`game_wait` は 8 MHz で約 10 ミリ秒（10 回で約 80 万サイクル）になる。`sound_tone` の周波数は 8,000,000 ÷ (52 × N + 110) Hz で、440 Hz は N = 348（9 MHz のときは 391）。スキル、スキーマ（`maxCycles` の既定は 5 秒 = 40,000,000）、テストの値も合わせた。PC-E200 / E220 と PC-G815 は 4 MHz のまま
- 文字を打つとき、8 MHz の PC-G850 でも 4 MHz の機種のように 1 文字ずつ待っていたのを直した（`hz >= 9000000` で分けていた）
- エクスプローラーのフォルダの右クリックの「新しいプログラムを作成」「新しいドット絵を作成」「INCLUDE ファイルをコピー」「AI 用のスキルを置く」を、サブメニュー「PC-G850」にまとめた（PC-E500 の拡張と並べて入れたとき、同じ名前の項目が 2 つずつ並んでいたため）
- INCLUDE ファイルを 6 つ足した: `hardware.inc`（ポートと液晶の命令の名前）、`keycode.inc`（キーコードの名前）、`text.inc`（ROM の字で仮想画面に文字と数を描く）、`screen_part.inc`（仮想画面の一部だけを送る）、`game.inc`（始まりと終わり、時間待ち、音）、`random.inc`（乱数）。`pad.inc` に `pad_key`（キーコードでどのキーでも読む）
- テンプレート「キャラクタを動かすゲーム」が `game.inc` と `random.inc` を使うようにした
- ASM の説明と候補: ラベルの行にコメントがなければ、すぐ上のコメントの行を出す（INCLUDE ファイルのルーチンの説明が出る）。2 つ目のオペランドのレジスタの候補を、アセンブラが受け付けるものだけにした（`ADD IX,` に `IY`、`LD H,` に `IXH` を出さない）
- BASIC の間違いの表示: コメントの中の本体にない文字も警告にした（F5 や `g850 run` ではその行を入れられないため）
- `g850 setup`: AI 用のスキルの入口をホームに置く
- `g850 asm -f hex --start-record`: `END 番地` を Intel HEX の開始番地のレコード（種類 05）として書く（`g850asm` と同じ。エミュレータはそこを実行する。本体のモニタの `R` は受け付けないので既定では書かない）
- BASIC: 省略形（`P.` など）を、本体で打つのと同じく ROM のキーワードの表の順で展開して RAM に入れる（それまでは展開せず、F5 や `g850 run` で `ERROR 10` になっていた）。文法チェックの省略形も同じ決まりにした（`RA.` は `RANDOMIZE`）
- BASIC の文法チェック: `LINE`、`PSET`、`PRESET` の後ろの引数で本体が断る形（`LINE …,PSET,BF`、`PSET (1,2),S` など）を `G850022` にした
- BASIC: PC-G850 にない、ほかの機種の命令を足した。`CLOAD`、`CSAVE`（PC-E200/E220、PC-G802、G813、G815、G850S）を文法チェックで間違いにせず（`CLOAD` は直接入力だけ）、`ROT`（PC-E220）とともに候補、説明、`g850 help`、色分けに出す。説明にはどの機種にあるかを書く。機種の切り替えはない。ROM のキーワードの表を読み比べ、書き方はエミュレータで打って確かめた（テープを使う働きは確かめていない。`docs/tools/23_BASIC.md` 23.9）
- BASIC の色分け: 文法の定義の正規表現で `\` が抜けていて、行番号、ラベル、数、`$` の付く関数、演算子が正しく色分けされていなかったのを直した
- `examples/`（F5 とテストを試す例）、`.vscode/launch.json`、ファイルと拡張のアイコン、`package-lock.json`
- `scripts/npm-package.js`（コマンド `g850` の npm のパッケージ、`npm run package:npm`）、`scripts/icons.js`
- 単体テストを足した: completion、definition、hover、invocation、linter、basicHelp、lcdEdit、noRom、samples（リポジトリの `Samples` のテスト 95 件を ROM で動かす）
- PC-E200 / E220 と PC-G815 の INCLUDE ファイルを足した: `e200.inc`、`g815.inc`（ROM の呼び出し口、ワークエリア、ポート、液晶の命令の名前。`Assembler/include` にも置いた）と、`screen_e200.inc`・`screen_g815.inc`（144 × 32 点の仮想画面）、`text_e200.inc`・`text_g815.inc`、`screen_part_e200.inc`・`screen_part_g815.inc`。`sprite.inc` は仮想画面の行の数（`screen_rows`）を、`game.inc` は CPU の速さ（`CPU_KHZ`）と画面の大きさを見るようにした（PC-G850 での動きは変わらない）。名前とルーチンは PC-E200、PC-E220、PC-G815 の ROM で確かめた（テスト「e200.inc and g815.inc」）
- INCLUDE から機種を決める: アセンブリのソースが `e200.inc` を INCLUDE していれば PC-E200 / E220 の ROM で、`g815.inc` なら PC-G815 の ROM で、F5、「エミュレータで実行」、テスト、`g850 run`、`g850 test` を動かす。`launch.json` の `rom`（`--rom`）があればそちらが先。ROM は設定 `pcG850.romPath` の ROM と同じフォルダとエミュレータの `rom` フォルダから中身で選び、起動した後にエミュレータの判定と合わせる。見つからないときは置くファイルを知らせる
- ASM の候補: `e200.inc` か `g815.inc` を INCLUDE しているソースでは、`CALL`・`JP` の後ろに `g850.inc` の名前を出さず、`INCLUDE "g850.inc"` も足さない
- サンプル `Samples/Assembler/E200`、`G815`（文字の表示と、仮想画面に枠と玉と字を描く例。テスト付き）

### 最初に作ったもの（2026-12-01）

- 言語: PC-G850 アセンブリ（`.asm`、`.s`、`.inc`）と PC-G850 BASIC（`.bas`）の色分け。ほかの拡張子のファイルを「PC-G850 BASIC として開く」「PC-G850 アセンブリとして開く」
- ASM の間違いの表示: `g850asm` を TypeScript に移した内蔵アセンブラで打つたびにアセンブルし、`g850asm` が断るものを全部出す。出力は `g850asm` と同じバイト列
- BASIC の間違いの表示: 行番号、括弧、文の形、本体にない文字、ない飛び先、`ON ERROR` など（`G850` で始まるコード）
- 候補と説明: Z80 の命令（形と変わるフラグ）、疑似命令、レジスタ、条件、ラベル、`EQU`、`g850.inc` の名前（入り口と出口）、BASIC の命令と関数。ASM のラベル・`EQU`・`INCLUDE` の定義へ移動、`INCBIN` のファイル名のリンク
- INCLUDE ファイル: `g850.inc`（ROM の番地の名前。`Assembler/include` と同じもの）、ゲーム用の `screen.inc`（仮想画面）、`sprite.inc`（キャラクタ）、`pad.inc`（キー）。コピーしなくても `INCLUDE` できる。「INCLUDE ファイルをコピー」
- テンプレート: BASIC のプログラム、キャラクタを動かすゲーム、絵を表示する、BASIC から呼ぶルーチン、文字を表示、最小。「新しいプログラムを作成」「新しいドット絵を作成」
- ドットエディタ: 液晶の絵（`.lcd`、`.pixels`）とキャラクタ（`.spr`、コマとマスク）。図形、選択、文字入れ、画像の読み込み、PNG への保存、`DB` や `GPRINT` としてのコピー
- PC-G850 エミュレータとの連携（Windows）: デバッグサーバー `g850dbg` が、エミュレータのコア `g850core.dll`（デバッグ用の関数があるもの）を実行時に読み込む。起動のとき RAM を消して BASIC の RUN モードにし、機械語の領域はモニタの `USER` で確保する
- ASM のデバッグ: 行と命令のブレークポイント、ステップイン／オーバー／アウト、呼び出し履歴（割り込みも）、レジスタとフラグの表示と書き換え、ラベル、ウォッチ式（`[番地]`、`(番地):2`）、メモリ、逆アセンブリ。BASIC の `CALL` で呼ぶ（`mode: "basic"`）か、レジスタを決めて直接呼ぶ（`mode: "direct"`）
- BASIC のデバッグ: プログラムを本体の形で RAM に直接入れて `RUN`。ROM が行を始める所を覚えて、行のブレークポイント、行ごとのステップ、次の行での一時停止、変数（数、文字列、配列）の表示と書き換え。PC-G850V・G850S・G815・G813・G802 の ROM で確かめた
- エミュレータのパネル（液晶、キー、速さ、液晶の文字のコピー、変数とウォッチ）と、エミュレータと同じデバッグ画面（レジスタ、メモリマップ、64 KB の HEX、BIN の読み書き）
- テスト: `*.g850test.json` をテストのエクスプローラーで実行・デバッグ。ルーチンの呼び出し、BASIC の行、BASIC のプログラムとサブルーチン。レジスタ、メモリ、画面の文字と絵、変数、終わり方を確かめる。JSON のスキーマ
- 「BIN を作成」: `名前.bin` と `名前.hex` と、実機で打つ `MON`、`USER…`、`CALL &H…`
- 「環境を確認」: アセンブラ、エミュレータのフォルダ、`g850core.dll`、ROM、`g850dbg`、.NET ランタイムを調べ、足りないものをその場で直す。設定が空なら PATH とインストール先から探す
- コマンド `g850`（`bin/g850`、`bin/g850.cmd`）: `asm`、`dis`、`lint`、`test`、`run`、`bin`、`help`、`new`、`skill`、`guide`、`check`。`--json`。VS Code のターミナルでは PATH に入る
- AI アシスタント向けのスキル `pc-g850`。「AI 用のスキルを置く」と `g850 skill` で `.claude/skills` と `.agents/skills` に置く。`g850 guide` で読める
- 日本語と英語（VS Code の表示言語で決まる）
