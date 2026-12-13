# 9. デバッガー

この章は、VS Code のデバッグ（F5、ブレークポイント、ステップ、変数）を PC-G850 のエミュレータにつなぐデバッグアダプターの作りです。ASM 用の `G850DebugAdapter`（`src/debug/adapter.ts`）と、BASIC 用の `BasicDebugAdapter`（`src/debug/basicAdapter.ts`）が中心です。本体の C で動かすときだけ、実行だけの `BuiltinCDebugAdapter`（`src/debug/builtinCAdapter.ts`。[7.11](07_VSCODE_EXTENSION.md#711-本体の-c)）を使います。どちらも [8 章](08_DEBUG_SERVER.md)の `g850dbg` を `EmulatorClient` で動かします。

いちばんの工夫は BASIC の行で止めるしくみです。ROM には BASIC 用のデバッガーがないので、インタプリタが行を始めるときの「行の最初のトークンを読む」動きを、メモリの読み出しの見張りで捕まえます（9.4）。

[目次へ戻る](README.md)

## この章で分かること

- どちらのアダプターが選ばれるか、どの DAP の要求に答えるか
- ASM のブレークポイントが番地になるまでと、F5 から止まるまでのやり取り
- `basic` と `direct` の 2 つの呼び方
- BASIC の行で止めるしくみ（行の始まりの番地を覚える、2 回読む ROM）
- BASIC の変数の読み方と書き換え
- C のビルド、`.map` から行と変数を読むこと、C の行のステップ
- 足すときの手順

例の値は 2026-12-01 に動かして確かめたものです（実験）。

## 9.1 デバッグアダプター

アダプターは拡張と同じプロセスで動きます（`DebugAdapterInlineImplementation`、`src/extension.ts`）。DAP のメッセージを受け取って、`EmulatorClient` の要求に変えます。

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart LR
  VS["VS Code の<br>デバッグ UI"] <-->|DAP| A["G850DebugAdapter<br>BasicDebugAdapter"]
  A <-->|EmulatorClient| S["g850dbg"]
  A --> H["MachineHub<br>（パネルに映す）"]
```

### 選び方

| `program` の拡張子 | アダプター | スレッドの名前 |
|---|---|---|
| `.bas`、`.basic`、`.g850` | `BasicDebugAdapter` | `BASIC` |
| `.c` で、コンパイラが本体の C（`builtin`） | `BuiltinCDebugAdapter`（実行だけ。7.11） | `本体の C` |
| `.c` で、コンパイラが z88dk | `G850DebugAdapter`（`zcc` でビルドしてから。9.5） | `Z80` |
| `.s` など sdasz80 の書式のソース | `G850DebugAdapter`（SDCC の `sdasz80`・`sdldz80` で組んでから。[14 章](14_SDAS.md)） | `Z80` |
| `.ihx`、`.hex` | `G850DebugAdapter`（Intel HEX をそのまま書き込む） | `Z80` |
| それ以外（`.asm` など） | `G850DebugAdapter` | `Z80` |

BASIC かどうかは `isBasicProgram` が `program` の名前だけで決めます。本体の C かどうかは `isBuiltinCProgram` が `launch.json` の `compiler`、設定 `pcG850.c.compiler`、ソースから決めます（`src/extension.ts` のファクトリー）。F5 を押したときに `launch.json` がなければ、`G850ConfigurationProvider` が開いているファイルで構成を作ります。始める前に `ensureSetup` が設定を確かめ、エミュレータのフォルダが分からなければ選ばせます。

| `launch` の項目 | ASM | BASIC | 内容 |
|---|---|---|---|
| `program` | ○ | ○ | ソース |
| `entry` | ○ | − | 始めるラベルか番地。省くと `END` の番地、`START`、`MAIN`、先頭の順 |
| `mode` | ○ | − | `basic`（既定）か `direct` |
| `registers` | ○ | − | `direct` で呼ぶ前のレジスタ（`{"A": 3, "HL": "&H7000", "CY": 1}`） |
| `memory` | ○ | − | 始める前に書くメモリ（番地 → バイトの配列か文字列） |
| `stopOnEntry` | ○ | ○ | 入口（BASIC は最初の行）で止める |
| `stopOnReturn` | ○ | − | `direct` のルーチンが戻ったら止める |
| `rom` | ○ | ○ | ROM（省くと `pcG850.romPath`。ASM は、`e200.inc` か `g815.inc` を INCLUDE していればその機種の ROM が先。[7.6](07_VSCODE_EXTENSION.md#76-設定と探す順番)） |
| `state` | ○ | ○ | 起動の代わりに読む `*.g850state` |
| `speed` | ○ | ○ | 速さ（省くと `pcG850.speed`） |
| `compiler` | ○（`.c`） | − | `auto`、`builtin`、`z88dk`（省くと `pcG850.c.compiler`） |
| `syntax` | ○ | − | ASM の書式。`auto`、`builtin`、`g850asm`、`sdas`（省くと `pcG850.asm.syntax`） |
| `assembler` | ○ | − | `g850asm` か `builtin`（本体のアセンブラで組む。省くと `pcG850.asm.assembler`。[7.12](07_VSCODE_EXTENSION.md#712-本体のアセンブラ)） |

`package.json` の `configurationAttributes` は ASM の項目を全部並べています。BASIC のアダプターは、そのうち `program`、`stopOnEntry`、`rom`、`state`、`speed` だけを読みます（`BasicLaunchArguments`）。

### 答える DAP の要求

| 要求 | ASM | BASIC |
|---|---|---|
| `initialize`、`launch`、`configurationDone`、`threads`、`terminate`、`disconnect` | ○ | ○ |
| `setBreakpoints` | ○（ソースの行 → 番地） | ○（エディタの行 → BASIC の行番号） |
| `setInstructionBreakpoints` | ○（逆アセンブリの番地） | − |
| `setExceptionBreakpoints` | 空で答える | 空で答える |
| `stackTrace` | ○（呼び出しの記録） | ○（今の行の 1 つだけ） |
| `scopes`、`variables`、`setVariable`、`setExpression`、`evaluate` | ○（レジスタ、シンボル） | ○（BASIC の変数） |
| `readMemory`、`writeMemory`、`disassemble` | ○ | − |
| `continue`、`next`、`stepIn`、`stepOut`、`pause` | ○ | ○（`next` と `stepIn` は次の行まで、`stepOut` は次のブレークポイントまで） |

知らない要求には「… には対応していません。」で失敗を返します。

## 9.2 ASM

### アドレスと行

アセンブルした `Program`（`src/emu/program.ts`）は、行ごとに、ファイル、行番号、番地、バイト数、命令かどうかを持っています。

| 向き | 関数 | 使う所 |
|---|---|---|
| 行 → 番地 | `codeAtOrAfter(file, line)` | ブレークポイント。その行か、それより後の最初の命令。同じファイルを 2 回 `INCLUDE` していれば、両方の番地 |
| 番地 → 行 | `lineAt(address)` | 止まった所、呼び出し履歴、逆アセンブリの行の印 |
| 番地 → 名前 | `symbolFor(address)` | `START`、`LOOP+3h` のような名前。プログラムの外なら 8000h 以上は `ROM 8ABE` |
| 文字 → 番地 | `resolve(text)` | `entry`、`memory`、ウォッチ。ラベル、数（`&H100`、`$100`、`0x100`、`100h`）、式 |

ブレークポイントの行に命令がなければ、その後の最初の命令に移して `verified` を返します。デバッグ中のプログラムに入っていないファイルの行は「デバッグ中のプログラムに含まれないファイルです。」で `verified: false` にします。

### F5 から止まるまで

```mermaid
%%{init: {"htmlLabels": false}}%%
sequenceDiagram
  participant V as VS Code
  participant A as G850DebugAdapter
  participant S as g850dbg
  V->>A: initialize
  A-->>V: 機能、initialized
  V->>A: launch
  A->>A: エディタの文字をアセンブル
  A->>A: INCLUDE から機種を決める（rom がないとき）
  A->>S: 起動、open、boot
  A->>S: area、reserve、write
  V->>A: setBreakpoints（launch の途中でも受ける）
  V->>A: configurationDone
  A->>S: breakpoints
  A-->>V: launch の応答
  A->>S: CLS、CALL 256 を打つ（mode basic）
  A->>S: continue
  S-->>A: stopped breakpoint
  A-->>V: stopped
  V->>A: stackTrace、scopes、variables
  A->>S: registers、callstack、read
```

`setBreakpoints` は `launch` が `Program` を作るのを待ってから答えます（`programReady`）。アセンブルに失敗しても、待っている `setBreakpoints` には答えてから終わります（テスト「fails the launch on an assembly error and still answers the breakpoints」）。

`launch` の中で `g850dbg` が起動している間にデバッグが止められたら、起動し終わったマシンをすぐ捨てます（`ended`）。

### 2 つの呼び方

| `mode` | すること | 戻ったとき |
|---|---|---|
| `basic`（既定） | BASIC の RUN モードで `CLS` を押し、`CALL 番地`（10 進）を打って `ENTER` | BASIC のプロンプトに戻る。マシンは動き続ける |
| `direct` | `call` で戻り先 0066h を積んで飛ぶ。`registers` を設定する | 「ルーチンから戻りました: A=… BC=… DE=… HL=… CY=… Z=…」をデバッグコンソールに出す。`stopOnReturn` なら止める |

`basic` で RUN モードでないとき（状態ファイルから始めて別のモードだったときなど）は、`CALL` を打たずに知らせます。`CALL` の番地を 10 進で打つのは、数字だけなら SHIFT なしで打てるからです（`basicCall`、`src/emu/prepare.ts`）。

`direct` の `registers` のフラグ（`CY`、`Z`、`S`、`PV`）は、F のそのビットだけを変えます。

### 呼び出し履歴

`stackTrace` は、今の PC と、`callstack` の呼んだ所（新しいほうから）を並べます。割り込みで積んだものには「（割り込み）」を付けます。ソースの行が分からない番地（ROM の中など）は `subtle` にして、行を出しません。

### 変数とウォッチ

| スコープ | 中身 |
|---|---|
| レジスタ | A F BC DE HL IX IY SP PC AF' BC' DE' HL' I R（16 進と 10 進）、フラグ CY PV Z S、状態（HALT、電源 OFF、IFF1、IM、ROM の頁）、サイクル数 |
| シンボル | ラベル（番地と、そこからの 4 バイト）、`EQU` の値 |

16 ビットのレジスタとラベルには `memoryReference` を付けるので、VS Code のメモリの表示で開けます。ウォッチと `evaluate` は次のものを読みます（`src/emu/asmValues.ts`）。

| 書き方 | 意味 |
|---|---|
| `A`、`HL`、`IXH`、`AF'` | レジスタ（8 ビットの半分も） |
| `CY`、`Z`、`S`、`PV` | フラグ |
| `[番地]`、`(番地)` | メモリの 1 バイト。`:2` で 2 バイト |
| `LABEL+2`、`&H100` | 数、シンボル、式（BASIC の `&H` も読む） |

`setVariable` と `setExpression` で、レジスタ、フラグ、ラベルの所のバイト、`[番地]` を書き換えられます。書いたあとは `invalidated` を送って、一覧を読み直させます。

### 逆アセンブリ

`disassemble` は `g850dbg` の `disassemble` を使います。前へ戻る（`instructionOffset` が負）ときは `before` で頼み、見つからなかった分は `??` で埋めて数を合わせます。プログラムの行の番地にはソースの場所を、ラベルの番地には `symbol` を付けます。

## 9.3 終わり方

| 終わり方 | すること |
|---|---|
| `terminate`、`disconnect` | `MachineHub` から外し、`g850dbg` を閉じる。`terminate` は `terminated` を送る |
| `g850dbg` が終わった（`exit`） | `terminated` を送る |
| 起動の途中で失敗 | `launch` に失敗を返し、`terminated` を送る |

`noDebug`（「エミュレータで実行」）では、ブレークポイントを置かず、`stopOnEntry` も効かせません。

## 9.4 BASIC

### 読み込み

`BasicSession.load`（`src/emu/basicSession.ts`）は、ソースを中間コードにして RAM に書きます。

1. マシンの ROM ファイルからキーワードの表を読む（`romKeywords`）。古い機種はキーワードが少なく（PC-E220 に `ELSE` はない）、自分だけのもの（`CLOAD`、`CSAVE`）もあります（`src/emu/basic.ts` の説明）。
2. 行番号のない行を省き（何行省いたかを知らせる）、行番号の順に並べ、最後に FFh を付ける（`buildProgram`）。
3. BASIC の RUN か PRO モードで、プログラムが動いていないことを確かめる。
4. [79E1h] からの今のプログラムの代わりに書く（`writeProgram`）。変数はそのまま。
5. RAM から行を読み直し（`readProgram`）、各行の最初のトークンの番地 `first` を覚える。ソースの行番号が全部入ったかを確かめる。

RAM の中の形は[解析 18 章](../analysis/18_BASIC_INTERNALS.md)のとおりです。

| 部分 | 形 |
|---|---|
| 行 | 行番号 2 バイト（上位が先）、残りの長さ 1 バイト、トークン、0Dh |
| キーワード | FEh と符号 |
| `GOTO` などの後の行番号 | 1Fh と 2 バイト（上位が先） |
| プログラム | [79E1h] の FFh の次から、[79E3h] の FFh まで |

例えば `10 PRINT "HI"` と `20 END` は、`00 0A 07 FE 60 22 48 49 22 0D`、`00 14 03 FE 5A 0D`、`FF` になります（テスト「BASIC programs in the machine's form」）。

### 行で止める

インタプリタは、行を始めるとき、まず行の最初のトークンを読みます。読むのはいつも ROM の同じ所、`NXTCHR`（頁 0 の A620h。`INC IX`、`LD A,(IX+0)`）です（[解析 19 章](../analysis/19_BASIC_INTERPRETER.md) §19.2.1、[解析 17 章](../analysis/17_ROM_ROUTINES.md)）。そこで、その行の `first` の番地を `watchReads` で見張れば、行の始まりで止められます。プログラムは 1 バイトも変えません。

ただし、同じバイトは別の時にも読まれます。`READ` が `DATA` を探すとき、`GOTO` が行を探すとき、`LIST` のときなどです。そこで、最初の行で「読んだ命令のあとの PC」を覚え、以後はその PC で読んだときだけ止めます（`watchReads` の `after`）。

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  A["watchReads 最初の行の first<br>（after なし）"] --> B["CLS、RUN を打つ"]
  B --> C["run 20 秒分"]
  C --> D{"reason read で<br>address が first か"}
  D -->|いいえ| E["画面を付けてエラー"]
  D -->|はい| F["dispatch = pc<br>（行の始まり）"]
  F --> G["状態を保存し、after = dispatch で<br>3000 サイクルだけ動かす"]
  G --> H{"同じ所でもう一度読んだか"}
  H -->|はい| I["twice = true"]
  H -->|いいえ| J["twice = false"]
  I --> K["状態を戻す。最初の行で止まったまま"]
  J --> K
  K --> L["ブレークポイントの行の first を<br>after = dispatch で見張る"]
```

ROM ごとの行の始まり（`dispatch`、読んだ命令のあとの PC）と、2 回読むかどうかです。8 行のプログラムを 1 行ずつステップして確かめました（実験）。

| ROM | `family` | 行の始まり | 最初のトークンを読む回数 |
|---|---|---|---|
| PC-G850V、PC-G850VS | `G850V/VS` | A625h | 2 回 |
| PC-G850S | `G850/G850S` | A5DEh | 2 回 |
| PC-G815 | `G815` | A823h | 1 回 |
| PC-G813 | `G813` | A447h | 1 回 |
| PC-G802 | `G802` | A436h | 1 回 |

PC-G850 の ROM は A625h、PC-E220 の ROM は A4A2h で 1 回です。この 2 つは、この拡張を作った人たちが確かめた値で、この文書のためには手元で動かしていません。A625h は `NXTCHR`（A620h）の 2 バイトの `INC IX` と 3 バイトの `LD A,(IX+0)` のあとにあたります（解析 17 章の `NXTCHR` と、[解析 15 章](../analysis/15_Z80_OPCODES.md)の命令の長さから）。

PC-G850 シリーズは、行を実行する前に最初のトークンを 2 回読みます（PC-G850V で約 135 サイクル離れている）。1 回目で止まったあと、そのまま続けると 2 回目でまた止まってしまいます。そこで、続けるとき（`continue`、`step`）は、止まっている行の `first` だけを見張って 3000 サイクル動かし、2 回目の読み出しをやり過ごしてから本当の見張りに戻します（`passRepeat`）。

### ステップと一時停止

| 操作 | 見張る行 |
|---|---|
| 続行（`continue`） | ブレークポイントの行だけ |
| ステップ（`next`、`stepIn`） | 全部の行。次に始まった行で止まり、見張りをブレークポイントの行に戻す |
| ステップアウト（`stepOut`） | `GOSUB` の戻りは追わず、続行と同じ |
| 一時停止（`pause`） | 全部の行。次の行の始まりで止まる |

ステップで止まる順の例です。`FOR` と `NEXT` で 30 行に戻るたびに、30 行の始まりで止まります。

```text
10 A=0:B$="HI"
20 FOR I=1 TO 3
30 A=A+I
40 NEXT I
50 GOSUB 100
60 END
100 A=A*2
110 RETURN

止まった順: 10, 20, 30, 40, 30, 40, 30, 40, 50, 100, 110, 60
60 行での変数: A=12  B$="HI"  I=4
```

5 つの ROM（9.4 の表）のどれでも、この順と変数になりました（実験）。テスト「BASIC debugging on PC-G850V.ROM」なども、`65 C=C+1:IF C<3 THEN 65` のように自分の行へ飛ぶと、その行の始まりで毎回止まることを確かめています。

一時停止は、プログラムが動いている（BUSY が点いている。長い `BEEP`、`WAIT`、`INPUT` の間も）なら次の行の始まりを待ちます。200 ms ごとに BUSY を見て、2 回続けて消えていたら、行の外（プロンプトなど）にいるとみなして、その場で CPU を止めます。待っている間にもう一度一時停止を押すと、行の途中でもすぐ止めます（`BasicSession.pause`）。

パネルの一時停止も、BASIC のデバッグ中はこの方法で止めます（`Attached.pause`）。

### 止まった後

`stopped` の `read` の `address` から行を探し、VS Code に止まった理由（`breakpoint`、`step`、`pause`、`entry`）を伝えます。呼び出し履歴は「20 行」のような 1 つだけで、ソースの行は、その行番号で始まるエディタの行です。行の外で止まったときは「BASIC の行の外（プロンプトや入力待ちなど）」と出します。

ブレークポイントは、エディタの行かその下にある、最初の BASIC の行番号に置きます。プログラムにない行番号は `verified: false` です。

### 変数

`readBasicVariables`（`src/emu/basic.ts`）が RAM から読みます。

| 変数 | 場所 | 形 |
|---|---|---|
| A〜Z、A$〜Z$ | 7800h〜78CFh。A が 78C8h、B がその 8 バイト下、Z が 7800h | 8 バイト。数か、F5h と 7 文字の文字列（A と A$ は同じ 8 バイト） |
| 2 文字の名前、配列 | [79FCh] から上へ、7700h（PC-G850 シリーズ）か 7800h（PC-E220、G815 など）の下まで | 名前 2 バイト（2 バイト目に種類）、残りの長さ、添字の最大、要素の大きさ、要素 |
| 数 | − | 指数 3 桁（BCD、10 の補数）、符号（8 が負）、仮数 10 桁（BCD）、00h |

変数の領域の上の端は、`g850dbg` の `family` が `G850` で始まれば 7700h、それ以外は 7800h です（`variableTop`）。PC-E220 と G815 の ROM で 7800h であることは、動かして確かめてあります（実験。`src/emu/basic.ts` の説明）。

A〜Z の 26 個は、ROM がいつも場所を取っているので、あるだけでは使っているとは限りません。一覧には、プログラムの中に出てくる文字（トークンから拾う。`usedLetters`）と、0 でないものだけを出します（`isShown`）。配列は要素を子にして、多いときは VS Code が分けて読みます（`indexedVariables`）。

`evaluate` は `A`、`XY`、`B$`、`P(1)`、`S(1,2)` のような名前で値を返します。まだない変数は「… という変数はまだありません。」です。

書き換え（`setVariable`、`setExpression`、パネルの変数の一覧）は、BASIC の行の始まりで止まっているときだけ許します。行の途中ではインタプリタが変数を使っている最中かもしれないからです（`canEdit`）。数は 10 桁に丸め、文字列は場所に入る長さ（固定の変数は 7 文字）までです。

### INPUT の待ちと、終わり方

BUSY が消えていても、`INPUT` で待っているときはプログラムの途中です。7F35h のビット 4 がプログラムを続けられる印、ビット 0 が `BREAK IN` で止まった印で、`INPUT` の待ちでは 12h になります（PC-G850V、G815、E220 の ROM で同じ。`src/emu/basicState.ts`）。`(7F35h AND 11h) = 10h` なら待ちとみなします（`waiting`）。

| 値 | 状態 |
|---|---|
| 12h | `INPUT` で待っている |
| 10h | 実行中 |
| 11h | `BREAK` のあと |
| 00h | `END` かエラーのあと |

エラーは画面から読みます。`ERROR 21 IN 20`（プロンプトで打った行なら `ERROR 21`）、`STOP` と BREAK キーは `BREAK IN 10` と出て、その下にプロンプトの `>` は出ません（`errorOnScreen`）。「MEMORY CLEAR O.K.?」や `RUN MODE` だけの行が出たら、暴走して ROM が起動し直したとみなします（`crashed`）。

## 9.5 C

z88dk の C（`.c`）は、ASM と同じ `G850DebugAdapter` で動かします。違うのは、プログラムを `zcc` でビルドすること、行と変数を z88dk の `.map` から読むこと、ステップを C の行の単位にすることです。z88dk は拡張に入れないので、拡張は `zcc` を外のプログラムとして呼ぶだけです。使い方は [31 章](../tools/31_C_DEBUG.md)にあります。

| ファイル | 役目 |
|---|---|
| `src/c/zcc.ts` | `zcc` を探す、呼ぶ、出力の文を間違いにする。できた `.ihx` と `.map` から `Program` を作る（`cProgram`） |
| `src/c/debugInfo.ts` | `.map` の行（`__C_LINE_`）、関数、変数と型（CDB の記録）を読む（`readDebugInfo`、`CDebugInfo`） |
| `src/c/values.ts` | 変数の値を読んで文字にする、C の式を読む、呼び出しの段ごとの局所変数の元の番地を決める（`CValues`、`cFrames`） |
| `src/debug/adapter.ts` | `launch` でビルドし、`scopes`、`variables`、`evaluate`、`setVariable`、`next`、`stepIn`、`stepOut` を C に合わせる |

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart LR
  C["名前.c"] -->|"zcc +g800 -m -debug"| H["名前.ihx<br>名前.map"]
  H --> P["Program<br>（行、ラベル、CDebugInfo）"]
  P --> A["G850DebugAdapter"]
  A <-->|EmulatorClient| S["g850dbg"]
```

### ビルド

`buildC`（拡張。`execFile` で待つ）と `buildCSync`（`g850` とテストの `testTarget`。`spawnSync`）は同じ手順です。

1. `zcc` を設定 `pcG850.c.zccPath`、`G850_ZCC`、`PATH` の順に探す（`findZcc`）。
2. 出力のフォルダ（`zccTemp` が返すフォルダの下の `名前-パスのハッシュ`。デバッグなら `-debug` 付き）の中を消す。前のビルドの `.ihx` を今のものと取り違えないためです。`zccTemp` は OS の一時フォルダの下の `pc-g850-c` を返す。そのパスに ASCII でない文字があれば、`%ProgramData%`、`%PUBLIC%`、`C:\` の下の `pc-g850-c` のうち、作れて書ける最初の所を返す（`zcc` の `TEMP`、`TMP` もそこにする。z88dk v2.5 はパスに日本語があるとファイルを開けない。実験）。
3. `.c` のフォルダで `zcc +g800 -create-app [オプション] -m [-debug] -o<出力>/名前.ihx 名前.c` を動かす。`PATH` の前に `zcc` の `bin` を、`ZCCCFG` がなければ `bin/../lib/config` を入れる。
4. 出力を `zccIssues` で読み、終了コードが 0 で `.ihx` があれば `cProgram` で `Program` を作る。

`zccIssues` が読む形です（z88dk v2.5 の出力で確かめた。実験）。

| 形 | 例 |
|---|---|
| sccz80 | `prog.c:6:5: error: Missing token, expecting ; got t` |
| sdcc の警告 | `prog.c:4: warning 154: converting integral to pointer without a cast` と、続く `from type …` の行 |
| リンク | `prog.c::main::0::1:3: error: undefined symbol: _nothere` と、続く `  ^---- _nothere` の行 |

字下げした行と、`from `、`to ` で始まる行は、前の間違いの続きとしてつなぎます。ほかの行（`Compilation aborted` など）は捨てます。行がファイルの行数より大きいとき（sdcc のリンクの間違い）は、最後の行にします。

### .map を読む

`-m` の `.map` は 1 行に 1 つの名前です。

```text
_add                            = $02EB ; addr, public, , sum_c, code_compiler, sum.c::add::0::0:16
__C_LINE_12_sum_2ec             = $02EB ; addr, local, , sum_c, code_compiler, sum.c:12
```

`; ` の後ろは、種類（`addr` か `const`）、`public` か `local`、モジュール、セクション、作られた所（`ファイル::関数::深さ::ブロック:行` か `ファイル:行`）です。ファイルは、`zcc` に渡した名前（`sum.c`）のことも、絶対パスのことも、`zcc` が作った一時ファイル（`zcc1.i` など）のこともあります（実験）。

| 読むもの | 決め方 |
|---|---|
| 自分のファイル | 作られた所のファイルが、`.c` のフォルダの下にあって z88dk のフォルダの下にないもの |
| 自分のモジュール | 自分のファイルで作られた名前のあるモジュール（`prog_c` など） |
| 関数 | 自分のモジュールの `code` のセクションにある `_英字…` の名前。終わりは、次の自分の関数か、ほかのモジュールのコードの始まり（`i_10`、`l_main_00102` のような中のラベルでは終わらない） |
| 行 | 自分のファイルの `__C_LINE_` で、セクションが `code_compiler`、行が 1 以上のもの。同じ番地に行が並べば、いちばん後ろの行を取る |
| 大域変数 | CDB の記録の `G` と `F`（ファイルの中の `static`）。型のない `_名前` も、`data`、`bss`、`rodata` のセクションにあれば型なしで足す。sdcc の文字列の定数（`__str_0` など）は足さない |

sccz80 は、関数の終わりの行を次の関数の始まりの番地に、前の関数の名前で置きます。作られた所の関数の名前と、その番地を持つ関数の名前が違う行は捨てます。ヘッダーの行は自分のファイルではないので使いません。

### 型（CDB）

`-debug` を付けると、`.map` に `__CDBINFO__` で始まる名前があり、その名前に SDCC の CDB の記録が入っています。名前に使えない文字は `_xx` の 16 進です。たとえば `__CDBINFO__S_3aG_24calls_24_30_5f_30_24_30_28_7b_32_7dSI_3aS_29_2cE_2c_30_2c_30` は `S:G$calls$0_0$0({2}SI:S),E,0,0`（2 バイトの符号付きの `int` の大域変数 `calls`）です（実験）。

| 記録 | 例 | 中身 |
|---|---|---|
| `S:G$名前$0_0$0(型),E,0,0` | 大域変数 | 型 |
| `S:F名前$…` | ファイルの中の `static` | 型 |
| `S:Lファイル.関数$名前$…(型),B,1,オフセット` | 局所変数（スタック） | 元の番地からのオフセット |
| `S:Lファイル.関数$名前$…(型),R,0,0,[e,d]` | 局所変数（レジスタ） | 置かれたレジスタ（値は読めない） |
| `T:Fファイル$名前[({オフセット}S:S$メンバー$…(型),Z,0,0)…]` | 構造体 | メンバーのオフセットと型 |
| `F:G$名前…` | 関数 | − |

型は `({大きさ}並び:S|U)` の形です。並びは前から、`DA数x`（配列）、`DG`、`DD`、`DC`、`DX`、`DI`、`DP`（ポインタ）、`DF`（関数）、`SC`、`SS`、`SI`、`SL`（`char`、`short`、`int`、`long`）、`SF`（`float`）、`SV`（`void`）、`ST名前`（構造体）で、最後の `S` か `U` が符号の有無です（`parseType`）。sdcc の作業用の `sloc数` は局所変数に入れません。

局所変数の名前の後ろの `$深さ_副番号$ブロック` は、`{ }` の深さ（関数の中が 1）とブロックの番号です。ブロックの番号はブロックの始まる順に増えます（実験）。

| 読むもの | 決め方 |
|---|---|
| sdcc の `static` の局所変数 | `_関数_名前_{深さ×10000+副番号}_ブロック`（`_f_s_30000_11` など）。その名前がなければ、`_関数_名前_数_数` が 1 つだけのときにそれ |
| sdcc の行の深さ | `ファイル::x::20000::10:9` のように 10000 倍で書かれるので、10000 で割る。ブロックの最初の行は 1 つ深く書かれることがある（実験） |
| 見える局所変数（`localsAt`） | 深さ 1 以下（引数と関数の中）はいつも。深さ 2 以上はそのブロックと中のブロックの行の番地の範囲に PC があるときだけ。中のブロックは、番号が後ろで、同じ深さかそれより浅いブロックの手前までのもの。自分の行がないブロック（`for` の変数のブロック）は、すぐ前の外側のブロックの行（`for` の行）も範囲に入れる。行がないブロックの変数は、ほかに同じ名前がなければ出す |
| 同じ名前が見えるとき | いちばん深いもの。深さが同じか、どれかの範囲が分からないときは出さない（別の変数の場所に書き込まないため） |
| sdcc の `sloc` がスタックにある関数 | 深さ 2 以上のスタックの変数を「見られない」にする。記録のオフセットが実際より `sloc` の分ずれていた（z88dk v2.5 の sdcc。実験） |

### 局所変数の元の番地

局所変数の番地は「元の番地 + オフセット」です。元の番地の決め方は、関数の頭の命令で 3 つに分けます（`readDebugInfo` が関数ごとに `frame` を決め、`cFrames` が段ごとに番地を出す）。

| 種類 | 関数の頭 | 元の番地 |
|---|---|---|
| `fp`（sccz80 の `-debug`） | `CALL l_debug_push_frame`（3 バイト） | `[__debug_framepointer]`。そこに前の値、+2 に戻り先がある |
| `ix`（sdcc） | `PUSH IX`、`LD IX,0`、`ADD IX,SP`（8 バイト） | `IX` |
| `none`（sdcc で `IX` を使わない関数） | なし | 関数に入ったときの `SP` − 2。`g850dbg` の `callstack` のその関数を呼んだ段の `SP`（戻り先の所）から求める。C の行の頭で止めたときでも、`SP` はほかの関数に渡す引数を積んだ後のことがあるので、今の `SP` からは求めない（sdcc の `long` の掛け算の行。実験）。呼んだ段がなければ今の `SP` − 2 |

いちばん上の段（今の PC）で、まだ頭の命令を実行していないときは、元の番地を `SP` − 2 とし、次の段の元の番地は今の `[__debug_framepointer]` か `IX` のままにします。そのため、関数の最初の行でも引数が見えます。下の段は、`g850dbg` の `callstack`（古い順に、呼んだ所、行き先、積んだ後の `SP`、割り込みか）から、段ごとに前の元の番地をたどります。たどれない段の局所変数は「見られない（関数のフレームが分からない）」にします。

### ステップ

C の行の単位のステップは、`g850dbg` の 1 命令の `step` を重ねるのではなく、止まってよい行の番地に一時のブレークポイントを置いて `continue` します（`stepC`）。ライブラリの関数を 1 命令ずつ進めると遅いためです。

| 要求 | 一時のブレークポイント | 止まってよいとき |
|---|---|---|
| `next` | 今の関数と、呼び出し履歴にある関数の行 | 呼び出しの深さが始めの深さ以下 |
| `stepIn` | すべての C の行 | いつでも |
| `stepOut` | 呼び出し履歴にある（今の関数を呼んだ）関数の行 | 深さが始めより浅い |

`onStopped` は、止まった所が条件に合わなければ黙って `continue` し、合えば `stopped`（`reason: "step"`）を送ります。自分のブレークポイントに当たったときは、条件に合わなくても `breakpoint` で止まります。

深さだけでは、関数から戻ったあとに同じ関数がまた呼ばれたときに、新しい呼び出しの行で止まってしまいます（深さが同じなので）。そこで `next` と `stepOut` では、今の関数の戻り先（`callstack` のいちばん新しい段の `SP` の所の 2 バイト）にもブレークポイントを置きます。戻り先に、戻った後の `SP` で着いたら、その深さを新しい始めの深さにして `next` として続けます。

逆アセンブリのビューで進めたとき（`granularity: "instruction"`）と、`.map` に C の行がないとき（`-debug` なし）は、ASM と同じ 1 命令の `step` です。

### 変数とウォッチ

`scopes` は段ごとに「ローカル（関数の名前）」「グローバル」「レジスタ」を返します。開ける値（配列、構造体、ポインタ）には `variablesReference` を付け、番号ごとに中を読む関数を覚えます。覚えた番号は止まるたびに忘れます（`forget`）。

| 型 | 文字にする方法（`CValues.text`） |
|---|---|
| 整数 | 大きさと符号で 10 進。1 バイトなら文字も |
| ポインタ | 番地。`char *` は指す先の文字列も（32 バイトまで、表示できる文字のとき） |
| 配列 | `char` の配列で表示できる文字なら文字列。ほかは先頭の 10 個。開くと 256 個まで |
| 構造体 | メンバー 8 つまで |

`evaluate` は、止まっているときは先に C の式として読み（`CValues.evaluate`。名前、`[数]`、`.`、`->`、`*`、`&`、かっこ）、C の式でなければ ASM の書き方（9.2）で読みます。`setVariable` と `setExpression` は、整数とポインタだけを書きます（`encode`）。

## 9.6 限界

| 項目 | 内容 |
|---|---|
| BASIC のステップの単位 | 行。1 行の中の文ごとには止まれない |
| BASIC のステップアウト | `GOSUB` の戻りを追わない |
| BASIC の書き換え | 行の始まりで止まっているときだけ |
| BASIC のテストのデバッグ | テストのエクスプローラーの「デバッグ」は ASM のテストだけ（[11 章](11_EXTENSION_TESTS.md)） |
| ASM の `basic` の呼び方 | BASIC の RUN モードのときだけ `CALL` を打てる |
| ROM の中 | ソースがないので、逆アセンブリで追う |
| C のプログラム | 開いている `.c` 1 つだけをビルドする |
| C のレジスタの変数 | sdcc がレジスタに置いた変数は、どのレジスタかが `.map` に書かれないので見られない |
| C の `float`、共用体 | `float` はバイトで出す。共用体、ビットフィールドは確かめていない |

## 9.7 変更の手順

### DAP の要求に答える

1. `initialize` の応答の機能（`supports…`）を足す。
2. `dispatch` に `case` を足す。`g850dbg` に足りない働きがあれば、先に [8.11](08_DEBUG_SERVER.md#811-変更の手順) の手順でコマンドを足す。
3. `src/test/dap.test.ts`（ASM）か `basicDap.test.ts`（BASIC）に、DAP のメッセージで確かめるテストを足す。テストは `src/test/fakeVscode.ts` の偽の `vscode` で動きます。

### C の型を足す

`src/c/debugInfo.ts` の `parseType` と `CType` に足し、`src/c/values.ts` の `scalarText`、`children`、`encode` で読み書きを決めます。`src/test/cDebug.test.ts` の C のソースにその型の変数を足して、`zcc` のあるところで確かめます（`G850_ZCC`。[12 章](12_EXTENSION_BUILD_TEST_RELEASE.md)）。

### z88dk の版が変わったら

`.map` の形（`__C_LINE_`、`__CDBINFO__`、作られた所の書き方）と、関数の頭の命令（`l_debug_push_frame`、`PUSH IX`）に頼っています。新しい版で `src/test/cDebug.test.ts` を動かし、行、関数、変数、ステップを確かめます。

### 変数の一覧に項目を足す

ASM はアダプターの `variables` と、パネルの `src/emu/inspector.ts` の両方に足します。BASIC の変数の形を足すときは `src/emu/basic.ts` の `parseFixed`、`parseArea`、`encodeValue` を直します。

### 新しい ROM で確かめる

1. `G850_ROM` にその ROM を指定して `node --test "out/test/**/*.test.js"` を動かす（[12 章](12_EXTENSION_BUILD_TEST_RELEASE.md)）。
2. 「BASIC debugging on …」が通れば、行の始まりを覚えるしくみがその ROM でも働いています。
3. 変数の領域の上の端が違う系統なら、`variableTop` を直します。

### 気をつけること

- 行の始まりの番地は、ROM の版ごとに違います。番地を決め打ちせず、最初の行で覚える作りを保ってください。
- `watchReads` は 1 組しか持てません。BASIC のデバッグ中に、ほかの目的で `watchReads` を使わないでください。

## まとめ

| 覚えること | 内容 |
|---|---|
| アダプター | `program` の拡張子で ASM か BASIC |
| ASM | 行 ↔ 番地は `Program`。`basic` は `CALL` を打ち、`direct` は 0066h に戻す |
| BASIC の行 | 最初の行で行の始まりの PC を覚え、`watchReads` の `after` で見張る |
| 2 回読む ROM | PC-G850 シリーズ。続けるときに 2 回目をやり過ごす |
| 変数 | A〜Z は 7800h から、ほかは [79FCh] から 7700h（古い機種は 7800h）まで |
| C | `zcc -m -debug` の `.map` の `__C_LINE_` と CDB の記録。ステップは C の行の番地に一時のブレークポイント |

## 次に読むもの

- [INCLUDE ファイル（ゲーム用）](10_EXTENSION_INCLUDE_FILES.md)
- [テストの実行](11_EXTENSION_TESTS.md): 同じしくみで BASIC のサブルーチンを呼ぶ
- [解析 19 章](../analysis/19_BASIC_INTERPRETER.md): インタプリタの流れ
