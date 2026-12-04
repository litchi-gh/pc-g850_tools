# 14. sdasz80 の書式（拡張）

この章は、VS Code 拡張が SDCC の `sdasz80` の書式のソースを扱うしくみです。SDCC の `sdasz80` と `sdldz80` を動かして機械語を作る部分と、エディタで間違いを出すために拡張の中で同じ書式を読むアセンブラの 2 つがあります。使い方は [sdasz80 で書く](../tools/34_SDAS.md) にあります。

[目次へ戻る](README.md)

## この章で分かること

- ファイルと、ソースがエミュレータで動くまでの流れ
- `sdasz80` と `sdldz80` の動かし方と、リスト（`.rst`）から行と番地の対応を作るしくみ
- エラーのメッセージをファイルの行に直すしくみ
- 拡張の中のアセンブラ（`sdasSyntax.ts`）の作り
- INCLUDE ファイルの作り方、テスト、変更の手順

この章の内容は、拡張のソースと、SDCC 4.6.0（`sdas Assembler V05.50`）で試した結果（2026-12-04、実験）によります。SDCC の説明書の写しは載せていません。

## 14.1 ファイル

| ファイル | 中身 |
|---|---|
| `src/asm/sdas.ts` | SDCC を探す（`findSdas`）、`sdasz80` と `sdldz80` の引数、動かす（`buildSdas`、`buildSdasSync`）、リストを読む（`readSdasListing`）、メッセージを読む（`sdasIssues`）、`Program` を作る（`sdasProgram`） |
| `src/asm/sdasSyntax.ts` | 拡張の中のアセンブラ（`assembleSdas`）。式（`evaluateSdas`）、行の読み方（`parseSdasLine`）、オペランドの直し方（`sdasOperands`）、疑似命令の説明（`SDAS_DIRECTIVES`） |
| `src/asm/builtinSyntax.ts` | 書式の決め方（`detectSyntax`、`chooseSyntax`、`sdasLine`）。`builtin` と共通 |
| `src/asm/assembler.ts` | `assemble()` が書式 `sdas` のとき `assembleSdas` へ回す。`AsmOptions.linkOptions` |
| `src/emu/config.ts` | `sdasOptions`（設定から SDCC と INCLUDE のフォルダ）、`isSdasSource` |
| `src/debug/adapter.ts` | `launch` で sdasz80 の書式なら `buildSdas` で作る |
| `src/emu/testController.ts` | テストのエクスプローラーで同じことをする |
| `src/cli/main.ts`、`src/cli/options.ts` | `g850 run`、`g850 test` の sdasz80 の書式、`--sdcc` |
| `src/extension.ts` | コマンド「アセンブル」で `.ihx` をソースの隣に作る |
| `src/completionProvider.ts`、`src/asmHover.ts`、`src/asm/completion.ts` | 疑似命令の候補と説明、`inc/sdas` の候補、`name::` と `1$:` のラベル |
| `scripts/sdas-includes.js` | `inc/sdas/*_sdas.inc` を作る |
| `src/test/sdas.test.ts` | テスト（14.7） |

## 14.2 流れ

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart LR
  A["ソース name.s"] --> B{"書式"}
  B -- "sdas" --> C["sdasz80<br>.rel .lst .sym"]
  C --> D["sdldz80<br>.ihx .map .rst"]
  D --> E["sdasProgram<br>Program"]
  E --> F["エミュレータ<br>F5、g850 run、g850 test"]
  A --> G["assembleSdas<br>（拡張の中）"]
  G --> H["問題のビュー、候補、g850 lint、g850 bin"]
```

機械語を動かすときは、いつも SDCC の `sdasz80` と `sdldz80` を使います。拡張の中のアセンブラは、エディタの検査（打っているあいだ）、`g850 lint`、`g850 bin` にだけ使います。SDCC がないときに拡張の中のアセンブラで代わりに動かすことはしません。動かしたものが SDCC で作ったものと違う、ということが起きないようにするためです。

`Program`（`src/emu/program.ts`）は `Program.fromHex` で Intel HEX から作り、`HexDebug` にソースの行（`lines`）、ラベル（`labels`）、名前（`symbols`）、読んだファイル（`inputFiles`）を渡します。ブレークポイント、ステップ、シンボルのビュー、テストの `call` と `memory` は、g850asm のソースと同じ `Program` の情報を使うので、デバッガーとテストの側には sdasz80 のための分かれ道がありません。

## 14.3 動かし方

`buildSdas` は、ソースごとに `%TEMP%/pc-g850-sdas/名前-番号`（番号はパスの SHA-1 の頭 12 文字）を作り、前の出力を消してから動かします。

```text
sdasz80 -plosffw -I<dir>... <folder>/name.rel name.s        cwd = ソースのフォルダ
sdldz80 -i -m -u -w <linkOptions> <folder>/name.ihx <folder>/name.rel
```

- `-plosffw`: `-l` リスト、`-o` オブジェクト、`-s` シンボル、`-p` 頁に区切らない、`-ff` 区域の中の番地を使う所にリストで印を付ける、`-w` シンボルの表を広い形に（`sdasz80` を引数なしで動かすと出る使い方の表示で確かめた）。
- `sdasz80` はソースのフォルダで動かし、ソースはファイル名だけで渡す。`.include` の探し方を、ソースのフォルダからにするため。
- `-u` で、リンクしたあとの番地を入れたリスト（`.rst`）ができる。行と番地の対応はこれから読む。`.rst` がなければ `.lst` を読む。
- 出力は `latin1` で読む。ソースも `latin1` で読み、リストの行と 1 バイトずつ比べる（UTF-8 の注釈も同じバイトになる）。
- `-g`（決めていない名前をほかのモジュールのものとする）は付けない。1 つのソースでは、決めていない名前をアセンブルのときに間違いにしたいため。

### リストの形（実験）

| 桁 | 中身 |
|---|---|
| 0〜3 | エラーの文字（`a`、`u` など） |
| 4〜11 | 番地（8 桁の 16 進） |
| 13〜 | バイト（3 つまで。多いときは次の行に続く。続きの行には行番号がない） |
| 25〜32 | `=` で付けた値（番地の代わり） |
| 30〜33 | ステート数 `[ 7]` |
| 〜38 | 行番号（右寄せ） |
| 40〜 | ソースの行（200 バイトほどで切れる） |

- `.include` したファイルの行は、行番号が 1 からになる。マクロの展開の行も、マクロの本文の中の番号になる。
- `.rept`、`.irp`、`.irpc` が作った行は、`.endm` の行の後ろに並ぶ。
- 行の終わりは CR LF。

### readSdasListing

リストの 1 行ずつを、どのファイルの何行目かに割り当てます。

1. ファイルの積み重ね（初めはソース 1 つ）と、それぞれの次の行を持つ。
2. リストの行の行番号とソースの文字が、いま見ているファイルの n 行目と同じなら、その行とする。比べるときは行の終わりの空白を除き、リストの行が 60 文字以上なら頭が同じならよい（切れているため）。
3. その行が `.include` なら、読み込んだファイル（`resolveSdasInclude` で、ソースのフォルダ、`-I` の順に探す）を積む。ファイルの終わりまで来たら降ろす。
4. どのファイルの行とも合わない行は、直前の行が作ったもの（マクロの展開）とし、その行に付ける。
5. ファイルごとに、開いている `.macro`、`.rept`、`.irp`、`.irpc` を数え、その中の行が作ったバイトは、ブロックを開いた行に付ける。

`sdasProgram` は、同じ行に続けて付いたバイトを 1 つの行の範囲にまとめ、ラベル（`name:`、`name::`）、`=` で付けた名前、`.map` の大域の名前を、大文字にして `labels` と `symbols` に入れます。

## 14.4 メッセージ

`sdasz80` は `file:line: Error: <x> message` の形で出します。`sdasIssues` は次のように読みます。

| 出力 | 直し方 |
|---|---|
| ソースの名前と行 | そのまま。リストの中に、その行番号でエラーの文字のある行があれば、そのファイルと行（`.include` したファイルの行は、番号だけではどのファイルか分からないため） |
| ソースでない名前（`.sym` など） | `.include` したファイルの中の間違いを、sdasz80 はこう出す（実験）。リストの中で、その番号でエラーの文字のある行を探す。なければ `.include` の行 |
| `?ASlink-Warning-Undefined Global NAME` | NAME を最初に使った行 |
| 何も出さずに止まった（終了コードが 0 でない） | 1 行目に「何も言わずに止まりました」。`1FH`、`10.`、`[ ]`、`in (c)` などで止まる（実験） |

問題のビューの出どころは `sdasz80` です。拡張の中のアセンブラの印（出どころ `pc-g850`）と並んで出ます。

## 14.5 拡張の中のアセンブラ（sdasSyntax.ts）

g850asm の書式のアセンブラ（`assembler.ts`）とは別に作り、命令の符号化だけを `InstructionEncoder`（`encoder.ts`）と共通にしています。

| 部分 | 作り |
|---|---|
| 行 | `parseSdasLine`: ラベル（`name:`、`name::`、`1$:`、いくつでも）、代入（`=`、`==`、`=:`、`.equ` など）、命令か疑似命令と残り。注釈は、文字定数（`'c`、`"ab`）と、`.ascii` と `.include` の区切り文字の中を除いた `;` から |
| 式 | `evaluateSdas`: C と同じ優先順位、単項 `< >`、`0x 0h 0b 0o 0q 0d`、`'c`、`"ab`、`.`。32 ビットの整数で計算する |
| オペランド | `sdasOperands`: `#` の要不要を調べて外し、`d(ix)` を `(ix+(d))` に、`(#n)` を `(n)` にして `InstructionEncoder` に渡す。sdasz80 が受け付けない形（`in (c)`、3 つのオペランドの `res` など）、`.allow_undocumented` のない隠し命令はここで間違いにする |
| パス | `runPass` を、名前の値と区域の大きさが前のパスと同じになるまでくり返す（最大 8 回）。最後のパスだけ、範囲を超えた値を警告にする（`strict` でない符号化をもう一度して、下のビットのバイトを出す） |
| 区域 | 区域ごとに番地を数え、終わりに `linkBases`（`-b` の値）と出てきた順で頭の番地を決める。`_CODE` はいつも最初。`(ABS)` の区域は `.org` の番地 |
| マクロなど | `.macro`（`?名前` の引数は省くと `10000$` から番号のラベル）、`.rept`、`.irp`、`.irpc`、`.if` の仲間、`.iif`。作った行は呼んだ行の `Place` を持つので、バイトも間違いも呼んだ行に付く |
| `.include` | ソースのフォルダ、`includeDirectories` の順。中の間違いは `origin` に元のファイルと行を入れ、メッセージの頭に `名前(行): ` を付ける（g850asm の書式と同じ） |
| 扱わないもの | `NOT_FOLLOWED`（`.radix`、`.incbin` など）はお知らせ、`IGNORED`（`.module`、`.title` など）は何もしない、`OTHER_CPUS` はお知らせを出して Z80 として続ける |

間違いのメッセージには、sdasz80 が出すエラーの文字を付けます（例: `値には # を付けます: #5（sdasz80: <a> Invalid Addressing Mode）`）。F5 で sdasz80 が出すものと見比べられるようにするためです。

結果は g850asm の書式と同じ `AsmResult` で、`syntax: "sdas"` を持ちます。`labels` と `symbols` は大文字にしています（デバッガーとテストが大文字で引くため）。

## 14.6 INCLUDE ファイル

`inc/sdas/g850_sdas.inc`、`hardware_sdas.inc`、`keycode_sdas.inc` は、`scripts/sdas-includes.js` が `inc/g850.inc`、`hardware.inc`、`keycode.inc` から作ります。

- 元のファイルの頭の注釈は捨て、sdasz80 での使い方を書いた注釈と `; syntax: sdas` を置く。
- `名前 EQU 値` を `名前 = 値` に。値は `$BC01`、`0BC01H`、`0x1F` を `0xBC01` の形に、`%101`、`101B` を `0b101` に。それ以外の形があれば止まる。
- 行の注釈と、名前の間の空白はそのまま。

元のファイルを直したら、拡張のフォルダで `node scripts/sdas-includes.js` を動かして作り直します。`--check` を付けると、作り直しが要るファイルを出して終了コード 1 で終わります。テスト「sdas include files」も同じことを確かめます。

## 14.7 テスト

`src/test/sdas.test.ts` は、SDCC がなくても動く部分と、SDCC がないと飛ぶ部分に分かれています。SDCC はリポジトリに入れず、SDCC の出力も残しません（ソースはテストの中で作り、一時フォルダで組む）。

| describe | 確かめること | SDCC | エミュレータ |
|---|---|---|---|
| sdas: which syntax a source is in | 書式の決め方（拡張子、行、注釈、設定） | 要らない | 要らない |
| sdas: the extension's assembler | 式、オペランド、注釈、区域の並び、`.include` の中の間違い | 要らない | 要らない |
| sdas: what sdasz80 and sdldz80 write, read back | 形を合わせて作ったリストの読み方、メッセージの読み方、引数、SDCC の探し方 | 要らない | 要らない |
| sdas include files | `inc/sdas` が作り直したものと同じ。全部の名前が組める | 要らない | 要らない |
| sdas samples | `Samples/Assembler/Sdas` が拡張の中のアセンブラで組める | 要らない | 要らない |
| sdas: parity with sdasz80 and sdldz80 | 広い範囲のソース 2 つ、サンプル、INCLUDE ファイルの全部の名前で、バイトと行の対応が同じ。間違い 14 種が同じ行。何も言わずに止まるとき | 要る | 要らない |
| sdas: g850 with SDCC | `g850 run`、`g850 test`（ラベルの名前で） | 要る | 要る |
| sdas: the debug adapter | ブレークポイント、マクロの行のステップ、ウォッチ、間違いのあるソースを動かさないこと | 要る | 要る |

## 14.8 変更の手順

| 変えること | 手順 |
|---|---|
| sdasz80 の書き方を足す、直す | SDCC で小さなソースを組んで、バイトとリストとメッセージを見る。`sdasSyntax.ts` を直し、`sdas.test.ts` の比べるソース（`WIDE`、`MORE`、`MISTAKES`）に足す |
| SDCC の版が変わった | テスト「sdas: parity with sdasz80 and sdldz80」と「sdas: the debug adapter」を動かす。リストの桁が変わると `readSdasListing` が行を割り当てられなくなる |
| リンクのオプション | `DEFAULT_LINK_OPTIONS`（`sdas.ts`）と `package.json` の `pcG850.sdas.linkOptions` の既定を一緒に |
| INCLUDE ファイル | 元の `inc/*.inc` を直して `node scripts/sdas-includes.js`。[10 章](10_EXTENSION_INCLUDE_FILES.md) と [ツール 26 章](../tools/26_INCLUDE_FILES.md) も見る |
| 疑似命令の説明 | `SDAS_DIRECTIVES`（`sdasSyntax.ts`）。日本語と英語の両方 |

C# の `g850asm` には sdasz80 の書式を入れていません。sdasz80 そのものがコマンドとして使えるためです。そのため、テスト「parity with g850asm」は sdasz80 の書式を比べません。拡張の中のアセンブラは、テスト「sdas: parity with sdasz80 and sdldz80」で sdasz80 と比べます。

## まとめ

- 機械語はいつも SDCC の `sdasz80` と `sdldz80` で作り、`.rst` から行と番地の対応を読む。
- 拡張の中のアセンブラは、エディタの検査と `g850 lint`、`g850 bin` のため。命令の符号化は g850asm の書式と共通。
- `inc/sdas` は `scripts/sdas-includes.js` が作る。手で直さない。
- SDCC がないと、SDCC を使うテストは飛ぶ。

## 次に読むもの

- [sdasz80 で書く](../tools/34_SDAS.md): 使い方
- [VS Code 拡張の全体](06_EXTENSION_ARCHITECTURE.md): モジュールの全体
- [デバッガー](09_DEBUGGER.md): `Program` の行とラベルの使われ方
- [テスト、ビルド、配布（拡張）](12_EXTENSION_BUILD_TEST_RELEASE.md): テストの一覧
