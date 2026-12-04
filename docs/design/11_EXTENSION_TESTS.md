# 11. テストの実行（*.g850test.json）

この章は、`*.g850test.json` に書いたテストを、エミュレータで動かして確かめるしくみの作りです。テストのエクスプローラー（`src/emu/testController.ts`）と、コマンド `g850 test`（`src/cli/main.ts`）の両方が、同じ `runTests`（`src/emu/testfile.ts`）を使います。書き方は[ツール 18 章](../tools/18_TESTS.md)にあります。

[目次へ戻る](README.md)

## この章で分かること

- テストのファイルの読み方と、断る書き方
- 1 つのファイル、1 つのテストの流れ
- ASM のルーチンの呼び方と、BASIC のサブルーチンの呼び方
- 結果の確かめ方（レジスタ、メモリ、画面、絵、変数、終わり方）
- テストのエクスプローラーとの関係

特に断りのないことは、`src/emu/testfile.ts`、`testController.ts`、`schemas/g850test.schema.json` を読んで確かめました。

## 11.1 ファイルを読む

`parseTestFile` は、`//` と `/* */` のコメントを除いて（`src/jsonc.ts`）、JSON として読みます。スキーマ（`schemas/g850test.schema.json`）はエディタの補完と下線のためのもので、実行するときは `parseTestFile` が自分で確かめます。

| 断るもの | 理由 |
|---|---|
| `program` がない、`tests` が配列でない | 何を動かすか分からない |
| 知らない項目（綴りの間違いなど） | 調べないまま通ってしまう |
| 同じ名前のテスト | エクスプローラーで区別できない |
| ASM で `basic` と `call` を一緒に、`type` や `variables` や `keys` を `basic` なしで | 意味が決まらない |
| ASM の `basic` なしのテストで `expect` の `variables`、`state`、`error` | BASIC を動かしていないので調べられない |
| BASIC のプログラムで `registers`、`expect.registers` | ルーチンを呼ばないので、戻ったときのレジスタがない |
| BASIC の `call` が行番号か `*ラベル` でない | サブルーチンしか呼べない |
| 変数の名前の形、`$` の変数に数、ほかに文字列 | BASIC の型と合わない |
| メモリの値が −128〜255 の数の配列でも文字列でもない | バイトにできない |
| `assembler` が `builtin`、`g850asm` 以外。BASIC、C、Intel HEX のテストの `assembler` | アセンブリのソースにしか使えない |

`program` が `.bas`、`.basic`、`.g850` で終われば BASIC（`BASIC_FILE`）、`.c` なら C（本体の C か z88dk。`C_FILE`）、`.hex`、`.ihx` なら Intel HEX の機械語（`HEX_FILE`）、それ以外は ASM です（sdasz80 の書式のソースは SDCC で組む。[14 章](14_SDAS.md)）。テストの前に、ASM はアセンブルし、C はビルドし、BASIC は文法チェック（行番号と飛び先も調べる）をして、エラーがあればどのテストも動かさずに失敗にします（`testTarget`）。本体の C のプログラムでは、テストに書けるのは `type`、`keys`、`memory`、`maxCycles` と、`expect` の `screen`、`picture`、`memory`、`state`、`error` だけです。

## 11.2 1 つのファイルの流れ

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  A["parseTestFile"] --> B["testTarget<br>アセンブル / 文法チェック"]
  B --> C["startMachine<br>open、boot"]
  C --> D{"ASM か"}
  D -->|ASM| E["loadProgram<br>reserve、write"]
  D -->|BASIC| F["withCalls で呼ぶ行を足し<br>BasicSession.load"]
  F --> G["placeMarks<br>印の番地を POKE に入れる"]
  E --> H["state.save<br>（base）"]
  G --> H
  H --> I["テストごとに<br>state.load(base) から"]
```

`startMachine` の前に、`program` がアセンブリなら INCLUDE したファイル（`Program.inputFiles`）を見て、`e200.inc` があれば PC-E200 / E220、`g815.inc` があれば PC-G815 の ROM を選びます（`machineOfFiles`、`src/emu/machineGuess.ts`。[7.6](07_VSCODE_EXTENSION.md#76-設定と探す順番)）。テストのファイルに機種を書く項目はありません。

マシンはファイル 1 つに 1 台です。プログラムを入れた直後の状態を `base` として取っておき、テストのたびに戻します（`runEach`）。そのため、前のテストが RAM を書き換えても、次のテストには残りません。

## 11.3 1 つのテストの流れ

### ASM のルーチンを呼ぶ（`basic` がないとき）

1. `memory` を書く（番地はラベル、式、数）。
2. `call` のラベル（省くと `END` の番地、`START`、`MAIN`、先頭）を `call` で呼ぶ準備をする。戻り先は 0066h（[8.8](08_DEBUG_SERVER.md#88-起動機械語の領域直接呼び出し)）。
3. `registers` を設定する。フラグ `CY`、`Z`、`S`、`PV` は F のそのビットだけを変える。
4. `run` で最高速で動かす。`maxCycles`（既定は 5 秒分 = 8 MHz で 40000000）を使い切れば「… サイクル以内に戻りませんでした（PC=…）」、ブレークポイントで止まれば失敗。
5. 戻ったときのレジスタとメモリを `expect` と比べる。

### BASIC の行を打つ（`basic` があるとき、BASIC のプログラム）

1. `memory` を書く。
2. `CLS` を押す。BASIC のプログラムで `call` があるときは、先に `basic` の行を打って終わるのを待つ（`DIM` などの準備）。
3. `variables` があれば、`A=12:B$="HI"` のような代入の行を打ち、入ったかを読み直して確かめる。
4. 打つ行を決める。

| 場合 | 打つ行 |
|---|---|
| ASM で `basic` あり | `basic` の行（改行で何行でも。1 行ずつ、前の行が終わってから） |
| BASIC で `call` あり | `GOTO 呼ぶ行`（11.4） |
| BASIC で `basic` あり | `basic` の行 |
| BASIC でどちらもない | `RUN` |

5. BUSY が消えるまで（`maxCycles` まで）動かす。エラーの文字が出るまで、さらに 0.25 秒動かす。
6. `type` を改行で分けて、1 行ずつ打つ（`INPUT` への答え）。
7. `keys` を 1 つずつ押す。押して 0.2 秒、離して 1 秒動かす。`wait:秒` はその秒だけ動かす。
8. `expect` と比べる。

キーの名前は `g850dbg` の名前です（[8.7](08_DEBUG_SERVER.md#87-キーの入力)）。行を打つ時間は `maxCycles` に数えません。

## 11.4 BASIC のサブルーチンを呼ぶ

BASIC の `call` は、`GOSUB` で呼んで `RETURN` で戻ってきたかを確かめます。そのために、プログラムの最後の行の後に行を足します（`withCalls`）。

```text
（元のプログラム。最後が 110 行なら）
111 END
112 GOSUB 100:POKE 00000,165:END:REM X
```

- `111 END` は、プログラムが最後の行を過ぎて、足した行に入り込まないためです。
- `call` の値ごとに、`GOSUB` の行を 1 つ足します。行番号が 65279 を超えるなら足せません。
- RAM に入れたあと、`REM` のトークン（FEh 59h）の次のバイトを「印」の番地とし、その番地を 5 桁の 10 進で `00000` の所に書き込みます（`placeMarks`）。行の長さは変わりません。
- テストの前に印を 0 にし、`GOTO 112` を打ちます。サブルーチンが `RETURN` すれば `POKE` が印を 165 にします。終わったあと印が 165 でなければ「RETURN で戻りませんでした（サブルーチンの中で終わっています）。」です。

`call` に `*ラベル` を書くと、`GOSUB *ラベル` になります。[ツール 18 章](../tools/18_TESTS.md)の例 `"call": 100` は、この方法で 100 行のサブルーチンだけを動かします（実験）。

## 11.5 確かめるもの

| `expect` | 比べ方 |
|---|---|
| `registers` | 戻ったときのレジスタ。名前は A F B C D E H L AF BC DE HL IX IY SP PC AF' BC' DE' HL' I R IXH IXL IYH IYL と、フラグ CY Z S PV（0 か 1）。値はラベルや式でもよい |
| `memory` | 番地からのバイト列。文字列なら文字の符号 |
| `screen` | 画面の文字（ROM のフォントと照らしたもの）に、その文字列が含まれるか。配列なら全部 |
| `picture` | `.lcd` か `.pixels` の絵と、液晶の点が全部同じか。違えば数と最初の点を出す。字の升の液晶（144 × 32）は絵の上の部分と比べる |
| `variables` | BASIC の変数。数は 10⁻⁹ の割合までの違いを同じとみなす。文字列は本体の文字の符号で比べる |
| `state` | `ended`（プロンプトに戻った）、`running`（動き続けている、`INPUT` で待っている）、`error` |
| `error` | 画面のエラー（`ERROR 21 IN 20`、`BREAK IN 10` など）に、その文字列が含まれるか |

「BASIC の外」は、RUN と PRO のどちらの表示シンボルも消えているか、電源が切れているか、画面に `MEMORY CLEAR O.K.?` か `RUN MODE` だけの行があるとき（起動し直したとき）です（`src/emu/basicState.ts` の `look`、`crashed`）。そのため、テストの中でモニタ（`MON`）から `BASIC` キーで戻ると、画面に残る `RUN MODE` を暴走とみなします。`Samples/BASIC/MachineCode` のテストは、`BASIC` キーのあとに `CLS` キーを押して画面を消してから `RUN` を打っています（2026-12-02、実験）。

`state` を書かないときは、`basic` の行やプログラムが BASIC の外に出た（暴走した）ら失敗です。BASIC のプログラムでは、エラーで終わっても失敗です。`call` のテストで、まだ動いているのも失敗です。BREAK を `keys` で押したときの `BREAK IN …` は、エラーとみなしません（[9.4](09_DEBUGGER.md#94-basic) の `errorOnScreen`）。

失敗の文は、期待と実際を並べます。

```text
A: 期待 12、実際 0
画面に「SUM= 55」がありません。画面:
RUN
N=10
SUM=55.
>
```

これは[ツール 18 章](../tools/18_TESTS.md)の例を書いている途中で、`screen` の文字を間違えたときの実際の出力です（実験）。

## 11.6 テストのエクスプローラー

`registerTests`（`src/emu/testController.ts`）は、コントローラー `pcG850.tests`（表示名 PC-G850）を作ります。

| 動き | 内容 |
|---|---|
| 見つけ方 | ワークスペースの `**/*.g850test.json`。ファイルの作成、変更、削除を見張る |
| 項目 | ファイルが親、テストが子。子の位置は、ファイルの中の `"name"` の行（`testLine`） |
| 実行 | 選んだファイルごとに、ソースをエディタの文字で作り（保存していなくてよい）、マシンを起動して `runTests`。結果を 1 件ずつ出し、失敗の文を `"name"` の行に付ける |
| デバッグ | 1 つの ASM のテストだけ。`mode: "direct"`、`entry`、`registers`、`memory` をテストから取り、`stopOnEntry` と `stopOnReturn` を付けてデバッグを始める。BASIC のテストはデバッグできない |
| 取り消し | 次のテストに進む前に見る |

マシンを起動できないとき（設定が足りないなど）は、そのファイルのテストを全部 `errored` にし、[7.6](07_VSCODE_EXTENSION.md#76-設定と探す順番) と同じ知らせを出します。

## 11.7 コマンドで動かす

`g850 test ファイルかフォルダ…`（`testCommand`）は、フォルダなら中の `*.g850test.json` を探し（何も書かなければ今のフォルダ）、ファイルごとに同じ `runTests` を動かします。ソースはディスクから読みます。`tests` が空のファイルは失敗にします。`--only 名前` で 1 つだけ、`--json` で結果を JSON にします。機種はファイルごとに INCLUDE から決め（`--rom` があればそちら）、決めたときはファイル名の次の行に知らせます。1 つでも失敗すれば終了コード 1 です（[ツール 19 章](../tools/19_COMMAND_LINE_G850.md)）。

## 11.8 時間

| 項目 | 値 |
|---|---|
| `maxCycles` の既定 | 5 秒分（`cpuHz × 5`。PC-G850 シリーズは 40000000、4 MHz の機種は 20000000） |
| 行を打つ時間 | 数えない |
| キー 1 つ | 押して 0.2 秒、離して 1 秒 |
| 1 件にかかる実時間 | 例の 5 件で 0.1 秒ほど（`durationMs` 97、117。実験） |

マシンの起動（`boot`）はファイルごとに 1 回なので、テストを増やすなら、同じファイルにまとめるほうが速く終わります。

## 11.9 変更の手順

### `expect` の項目を足す

1. `Expectations`（`testfile.ts`）に足し、`parseTestFile` の `known` の一覧と型の確かめに足す。
2. `runEach` で比べる。
3. `schemas/g850test.schema.json` に足す（`additionalProperties: false` なので、足さないとエディタが下線を引く）。
4. [ツール 18 章](../tools/18_TESTS.md)に足す。
5. `src/test/emulator.test.ts` の「runs the tests of a test file」か、`cli.test.ts` の「runs the tests of a folder」に例を足す。

### 気をつけること

- 項目の綴りの間違いを黙って通さないことが、この作りのいちばんの決まりです。新しい項目も必ず `known` に入れてください。
- 失敗の文には、期待と実際の両方と、必要なら画面を付けてください。

## まとめ

| 覚えること | 内容 |
|---|---|
| 共通 | エクスプローラーも `g850 test` も `runTests` |
| 1 ファイル | 1 台のマシン。入れた直後の状態に毎回戻す |
| ASM | `call` で 0066h へ戻す。`maxCycles` まで |
| BASIC | `RUN`、行を打つ、または足した `GOSUB` の行と印で呼ぶ |
| 確かめる | レジスタ、メモリ、画面の文字、絵、変数、終わり方 |

## 次に読むもの

- [テスト、ビルド、配布（拡張）](12_EXTENSION_BUILD_TEST_RELEASE.md)
- [ツール 18 章](../tools/18_TESTS.md): 書き方と例
- [ツール 27 章](../tools/27_SAMPLES.md): `Samples` のテスト 127 件（ルーチン、BASIC の行、キー、絵、BASIC のプログラム、C、本体のアセンブラ、sdasz80 の例。2026-12-04 に `g850 test Samples` で確かめた）
