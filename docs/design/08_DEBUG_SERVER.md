# 8. デバッグサーバー

この章はデバッグサーバー `g850dbg` の中身です。VS Code の拡張は JavaScript、エミュレータのコアは C++ の DLL なので、直接はつなげません。間に立って、1 行ずつの JSON の会話をコアの関数の呼び出しに変えるのがこのプログラムです（C#、`VSCodeExtensions/pc-g850-devtools/server/`）。PC-E500 の `e500dbg` を写して、Z80 と PC-G850 向けに作り直したものです（各ファイルの 1 行目）。

実際の会話の記録を載せているので、同じ行を手で打ち込んで試すこともできます。

[目次へ戻る](README.md)

## この章で分かること

- なぜ別のプロセスにしたか、どんな形で会話するか
- すべてのコマンドと通知、実際のやり取りの例
- 実時間で動かしながら要求に答えるループ
- 使っているコアの関数、レジスタの番号
- キー入力、起動、機械語の領域の確保、ルーチンの直接呼び出し
- コマンドを足す手順

例の記録は、PC-G850V の ROM で `g850dbg` を起動し、Node.js から要求を送って取ったものです（2026-12-01 に取り、エミュレータを 8 MHz にした後の 2026-12-04 に同じ要求を送り直して数を取り直した。実験）。`frame` の通知は省き、長い行は `…` で切っています。

## 8.1 なぜ別のプロセスか

| 要件 | 作りへの影響 |
|---|---|
| コア（`g850core.dll`、GPL-2.0-or-later）と ROM を拡張に入れず、利用者のものを使う | 実行するときに `--core` のパスから読み込む（`Native.Load`） |
| コアが落ちても VS Code を巻き込まない | 別のプロセスにする |
| ネイティブの DLL を Node.js から直接呼ばない | .NET の `DllImport` で呼ぶ |
| 実機の速さで動かし、キーと画面が自然 | 時計に合わせて短い区間ずつ動かす |
| 動いている間もメモリや変数を読める | 区間の合間に要求を処理する。コアに触るのは 1 つのスレッドだけ |
| テストを速く | 時計を見ずに動かす `run` |
| 拡張が異常終了しても残らない | 標準入力が閉じたら終わる |
| 古いコアで気づかないうちに誤動作しない | 起動のときにデバッグ用の関数があるか調べる |

## 8.2 構成

| ファイル | 行数 | 内容 |
|---|---|---|
| `Program.cs` | 575 | 要求の受付、実時間の実行、画面の送信、コマンドの処理 |
| `Machine.cs` | 310 | 1 台の本体。系統の判定、キーの列、画面の文字の読み取り、機械語の領域、状態 |
| `Native.cs` | 60 | `g850core.dll` の関数。デバッグ用の関数があるかも調べる |
| `Lang.cs` | 11 | 日本語と英語 |
| `G850DebugServer.csproj` | − | `net10.0` の `Exe`、名前 `g850dbg`。`G850Disassembler.Core` を参照する |

起動の引数は 2 つです。

| 引数 | 内容 | 省略時 |
|---|---|---|
| `--core パス` | `g850core.dll` | 実行ファイルと同じフォルダの `g850core.dll` |
| `--lang ja\|en` | メッセージの言語 | `ja` 以外を渡すと英語。省くと日本語 |

コアを読めなかったとき、デバッグ用の関数がなかったときは、`fatal` の通知を送って終了コード 2 で終わります。標準入力が閉じたら、コアを片付けて 0 で終わります。

### スレッド

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  IN["標準入力"] --> T1["読み取りスレッド<br>1 行を JSON にする"]
  T1 --> Q["BlockingCollection<br>要求の列"]
  Q --> T2["メインスレッド<br>要求の処理と実行"]
  T2 --> OUT["標準出力<br>（lock して 1 行ずつ）"]
```

空の行は読み飛ばします。JSON として読めない行には `output` の通知（`bad request: …`）を返して、次の行に進みます。入力が終わると列に終わりの印（`null`）を入れ、メインスレッドがコアを片付けて終わります。

## 8.3 通信

標準入出力に、1 行 1 つの JSON を流します（UTF-8）。

| 向き | 形 |
|---|---|
| 要求 | `{"id": 1, "cmd": "read", "args": {…}}` |
| 応答 | `{"id": 1, "ok": true, "body": {…}}`、`{"id": 1, "ok": false, "error": "…"}` |
| 通知 | `{"event": "stopped", "body": {…}}` |

| 通知 | いつ | 中身 |
|---|---|---|
| `ready` | 起動してコアを読めたとき | `{"version": 1}` |
| `fatal` | コアを読めなかったとき（このあと終わる） | `message` |
| `frame` | 画面が変わったとき（1 秒に 60 回まで）、止まったとき、書き込みや RESET のあと | `pixels`、`width`、`height`、`symbols`。`lcd` で残像を選んでいれば、動いている間の `frame` には `shades` も |
| `continued` | 実時間で動き始めたとき | なし |
| `stopped` | 止まったとき | `reason`、`pc`。`return` なら `registers`、`read` なら `address` |
| `output` | 読めない要求が来たとき | `text` |

```mermaid
%%{init: {"htmlLabels": false}}%%
sequenceDiagram
  participant V as 拡張
  participant D as g850dbg
  participant C as g850core.dll
  D-->>V: event ready
  V->>D: open（rom）
  D->>C: g850_create
  D-->>V: 系統、ROM の大きさ、液晶
  V->>D: boot
  D->>C: RAM を消して RESET、キーを打って RUN モードへ
  V->>D: reserve、write、breakpoints、call
  V->>D: continue
  loop 実時間
    D->>C: g850_debug_run（短い区間）
    D-->>V: event frame（変わったときだけ）
    D->>D: たまった要求を処理
  end
  D-->>V: event stopped
```

### 値の書き方

| 値 | 形 |
|---|---|
| アドレス、数 | 数（10 進）。文字列なら `"&H100"`、`"0x100"`、`"$100"` と 10 進も読む（`Int`） |
| バイト列 | base64 |
| 画面の点 | 144 × 高さ（48、字の升の液晶では 32）の点を 8 点ずつ 1 バイトに詰めたもの（base64）。行ごとに左から、最上位ビットが左。48 行なら 864 バイト |
| 画面の文字 | `screen` の `text`。ROM の 5 × 7 のフォントと照らした 24 桁の行を `\n` でつないだもの |

JSON の中の日本語は、実際には `か` のような形で出ます（実験）。

### 実際のやり取り

4 バイトのルーチン（`LD A,5`、`INC A`、`RET`）を 0100h に置き、0102h で止める例です。`>` が拡張から、`<` が `g850dbg` からです。アドレスは 10 進です（256 = 0100h、258 = 0102h、102 = 0066h）。

```text
< {"event":"ready","body":{"version":1}}
> {"id":1,"cmd":"open","args":{"rom":"…/PC-G850V.ROM"}}
< {"id":1,"ok":true,"body":{"family":"G850V/VS","romKB":352,"pages":22,"cpuHz":8000000,"width":144,"height":48,"basicKey":"BASIC"}}
> {"id":2,"cmd":"boot","args":{}}
< {"id":2,"ok":true,"body":{"run":true,"pro":false,"screen":"RUN MODE\n>","log":"[0]  /  / MEMORY CLEAR O.K.? (Y/N)\r\n[1] …"}}
> {"id":3,"cmd":"area","args":{}}
< {"id":3,"ok":true,"body":{"start":256,"size":0}}
> {"id":4,"cmd":"reserve","args":{"size":64}}
< {"id":4,"ok":true,"body":{"start":256,"size":64,"screen":"RUN MODE\n>"}}
> {"id":5,"cmd":"write","args":{"address":256,"data":"PgU8yQ=="}}
< {"id":5,"ok":true,"body":null}
> {"id":6,"cmd":"breakpoints","args":{"addresses":[258]}}
< {"id":6,"ok":true,"body":null}
> {"id":7,"cmd":"call","args":{"entry":256,"registers":{"A":1}}}
< {"id":7,"ok":true,"body":{"returnAddress":102}}
> {"id":8,"cmd":"continue","args":{"speed":1}}
< {"event":"continued"}
< {"id":8,"ok":true,"body":null}
< {"event":"stopped","body":{"reason":"breakpoint","pc":258}}
> {"id":9,"cmd":"registers","args":{}}
< {"id":9,"ok":true,"body":{"A":5,"F":36,"BC":33,…,"SP":32738,"PC":258,"AF'":0,…,"IFF1":0,"IM":1,"HALT":0,"PAGE":1,"off":false,"halt":false,"cycles":45600066}}
> {"id":11,"cmd":"disassemble","args":{"address":258,"count":2,"before":1}}
< {"id":11,"ok":true,"body":[{"address":256,"bytes":"3E05","text":"LD A,$05","target":null},{"address":258,"bytes":"3C","text":"INC A","target":null},{"address":259,"bytes":"C9","text":"RET","target":null}]}
> {"id":12,"cmd":"step","args":{}}
< {"event":"stopped","body":{"reason":"step","pc":259}}
< {"id":12,"ok":true,"body":null}
> {"id":13,"cmd":"continue","args":{}}
< {"event":"continued"}
< {"id":13,"ok":true,"body":null}
< {"event":"stopped","body":{"reason":"return","pc":102,"registers":{"A":6,"F":0,…}}}
```

`reserve` の前の `area` は `size` が 0 で、機械語の領域がまだないことが分かります。`call` で渡した `A` = 1 は、`LD A,5` で上書きされています。`return` の `registers` は、ルーチンが戻ったときのレジスタです。このあと CPU は `call` の前の状態に戻り、BASIC のプロンプトのまま動き続けます。

エラーの例です。

```text
> {"id":18,"cmd":"write","args":{"address":32768,"data":"AA=="}}
< {"id":18,"ok":false,"error":"8000h から 1 バイトは RAM（0000h〜7FFFh）ではないため書き込めません。"}
> {"id":19,"cmd":"setRegister","args":{"name":"PAGE","value":1}}
< {"id":19,"ok":false,"error":"レジスタ PAGE は書き換えられません。"}
> {"id":20,"cmd":"nothing","args":{}}
< {"id":20,"ok":false,"error":"不明なコマンド: nothing"}
```

打った文字を最高速で動かして、画面を読む例です。

```text
> {"id":15,"cmd":"type","args":{"text":"PRINT 1+2\n"}}
< {"id":15,"ok":true,"body":{"skipped":""}}
> {"id":16,"cmd":"run","args":{"cycles":8000000,"untilTyped":true,"settle":400000}}
< {"id":16,"ok":true,"body":{"reason":"idle","cycles":6800030,"pc":35364}}
> {"id":17,"cmd":"screen","args":{}}
< {"id":17,"ok":true,"body":{"pixels":"8iiAic8+…","width":144,"height":48,"symbols":["RUN","CAPS","DE","G"],"text":"RUN MODE\nPRINT 1+2\n                      3.\n>"}}
```

`idle` は、キーを全部打ち終え、そのあと `settle`（400000 サイクル = 8 MHz で 0.05 秒）が過ぎたことを示します。

## 8.4 コマンド

| コマンド | 引数 | 応答の `body` | 内容 |
|---|---|---|---|
| `open` | `rom` | `info` と同じ | 前のマシンを捨て、ROM から本体を作る。ブレークポイントも消える |
| `info` | − | `family` `romKB` `pages` `cpuHz` `width` `height` `basicKey` `lcdModes` | 系統、ROM の KB と頁の数、1 秒のサイクル数、液晶、BASIC に入るキー、`lcd` に渡せる残像 |
| `boot` | − | `run` `pro` `screen` `log` | RAM を消して RESET し、BASIC の RUN モードのプロンプトまで動かす（8.8） |
| `reset` | `clear` | なし | RESET。`clear` なら RAM を消してから。動いていたマシンは、初めから動き続ける |
| `continue` | `speed` | なし | 実時間で動かす。`speed` は 1 で実機、0 で最高速 |
| `speed` | `speed` | なし | 速さだけを変える |
| `pause` | − | なし | 止める（`stopped` の `pause`） |
| `step` | − | なし | 1 命令 |
| `stepOver` | − | なし | `CALL`、`CALL cc`、`RST` なら戻るまで動かす。ほかは 1 命令 |
| `stepOut` | − | なし | 今の呼び出しから戻るまで。呼び出しの記録がなければ 1 命令 |
| `breakpoints` | `addresses` | なし | ブレークポイントを置き直す（16 ビットに切る） |
| `watchReads` | `addresses` `after` | なし | その番地を読む命令があったら止める。`after` が −1 以外なら、読んだ命令のあとの PC がその番地のときだけ |
| `registers` | − | レジスタ、`off` `halt` `cycles` | A F BC DE HL IX IY SP PC AF' BC' DE' HL' I R と、読むだけの IFF1 IM HALT PAGE |
| `setRegister` | `name` `value` | `registers` と同じ | レジスタに書く。IFF1 IM HALT PAGE は書けない |
| `read` | `address` `length` | `data` | メモリを読む（64 KB のどこでも） |
| `write` | `address` `data` | なし | RAM（0000h〜7FFFh）に書く。はみ出せばエラー |
| `callstack` | − | `site` `target` `sp` `interrupt` の配列 | 呼び出しの記録。古いほうから |
| `disassemble` | `address` `count` `before` | `address` `bytes` `text` `target` の配列 | 逆アセンブル（8.9） |
| `key` | `name` `down` | なし | キーを今押す、離す |
| `tap` | `name` | なし | 押して離すのを列に積む |
| `type` | `text` | `skipped` | 文字を押して離すのを列に積む。キーのない文字は `skipped` に返す |
| `releaseKeys` | − | なし | 列を捨て、全部のキーを離す |
| `screen` | − | `pixels` `width` `height` `symbols` `text` | 画面 |
| `frames.on` | `on` | なし | `frame` の通知を送るか |
| `lcd` | `mode` | `mode` `modes` | `frame` に `shades` を付けるか。`none`（付けない。始めはこれ）、`smooth`、`real`。コアが出せないものはエラー |
| `mode` | − | `busy` `run` `pro` | 表示シンボルの BUSY、RUN、PRO |
| `area` | − | `start` `size`、または `null` | 機械語の領域。0100h から [7FFEh] − 1 まで。[7FFEh] が 0100h 未満か 7700h 以上なら `null` |
| `reserve` | `size` | `start` `size` `screen` | モニタの `USER` で領域を確保する（8.8） |
| `call` | `entry` `registers` | `returnAddress` | ルーチンを呼ぶ準備。戻り先は 0066h（8.8） |
| `run` | `cycles` `settle` `untilTyped` | `reason` `cycles` `pc`、`registers`、`address` | 時計を見ずに最高速で動かす。`cycles` の既定は 10 秒分 |
| `state.save` | − | `data` | RAM を含む全体の状態 |
| `state.load` | `data` | なし | 状態を戻す。キーと呼び出しの記録は消す |
| `state.loadFile` | `path` | `info` と同じ | PC-G850 エミュレータの状態ファイル（`*.g850state`）。JSON の `Data` にある状態を読む |
| `audio` | − | `samples` `data` | ブザーの音。前に取り出してからの分（48 kHz、モノラル、16 ビット） |
| `status` | − | `running` `cycles` | 実行中か、サイクル数 |

`open`、`state.load`、`state.loadFile`、`call`、`run`、`boot`、`reserve` は、実時間で動いていれば先に止めて `stopped`（`pause`）を送ります（`Halt`）。要求が黙ってマシンを止めることはありません。

### 系統の判定

`Machine` は ROM の中の文字と頁の数で系統を決めます。エミュレータと同じ決め方です（`Machine.cs` の説明）。

| 条件 | `family` | コアの種類 | `cpuHz` |
|---|---|---|---|
| ROM に `PC-G815` | `G815` | 2 | 4000000 |
| ROM に `PC-G813` | `G813` | 1 | 4000000 |
| 16 頁以下、8 頁より多い | `G802` | 1 | 4000000 |
| 8 頁以下 | `E200/E220` | 1 | 4000000 |
| 22 頁以上 | `G850V/VS` | 0 | 8000000 |
| そのほか（18 頁、19 頁） | `G850/G850S` | 0 | 8000000 |

拡張は、INCLUDE から機種を決めたとき（`e200.inc`、`g815.inc`）、この表と同じ決め方で ROM を選び（`romFamily`、`src/emu/machineGuess.ts`）、`open` が返す `family` で確かめます（[7.6](07_VSCODE_EXTENSION.md#76-設定と探す順番)）。

速さはコアの `g850_clock` が返す値です。PC-G850 シリーズの 8 MHz と、ほかの 4 MHz は、エミュレータの README の値と同じです（PC-G850 シリーズは 2026-12-03 に 9 MHz から 8 MHz になった。実機の PC-G850VS で約 8.03 MHz と測ったため）。2026-12-04 に PC-G850V の ROM で `open` すると `cpuHz` は 8000000 でした（実験）。手元の ROM で `open` すると、PC-G850V・G850VS は `G850V/VS`（22 頁）、PC-G850S は `G850/G850S`（19 頁）、PC-G802・G813・G815 はそれぞれの名前（16 頁、液晶の高さ 32、4000000）になりました（実験）。BASIC に入るキーは、ROM に `<CAL>` があれば `TEXT`（PC-E220 では PC-G850 の TEXT の位置にある）、なければ `BASIC` です。

### 止まった理由

| `reason` | 意味 |
|---|---|
| `breakpoint` | ブレークポイントの番地に来た |
| `return` | `call` で呼んだルーチンが 0066h に戻った |
| `step` | `step`、`stepOver`、`stepOut` が終わった |
| `pause` | `pause` か、要求が止めた |
| `read` | `watchReads` の番地を読んだ。`address` に読んだ番地、`pc` は読んだ命令のあと |
| `timeout` | `run` の `cycles` を使い切った（`run` だけ） |
| `idle` | `run` の `untilTyped` で、打ち終えて `settle` が過ぎた（`run` だけ） |

`watchReads` の例です。0100h に `LD A,(6000H)`、`RET` を置き、6000h を見張ります（実験）。

```text
> watchReads {"addresses":[24576]}、call {"entry":256}、run {"cycles":1000000}
< {"reason":"read","cycles":13,"pc":259,"address":24576}
```

`pc` の 259 = 0103h は、3 バイトの `LD A,(6000H)` のあとです。

## 8.5 実行のループ

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  L["ループ"] --> T{"要求があるか<br>（止まっていれば 50 ms 待つ）"}
  T -->|ある| H["Handle"] --> L
  T -->|ない| R{"running"}
  R -->|いいえ| L
  R -->|はい| S["Slice<br>決めたサイクルだけ動かす"]
  S --> W{"止まったか"}
  W -->|はい| ST["Stop<br>frame と stopped"] --> L
  W -->|いいえ| F["SendFrame<br>16 ms 以上たち、変わっていれば"] --> L
```

1 区間で動かすサイクル数（`budget`）は次のように決めます（`Slice`）。

| 速さ | 決め方 |
|---|---|
| 0（最高速） | `cpuHz / 30` |
| 1 など | 時計が進んだぶん（経過秒 × `cpuHz` × 速さ − これまで動かした数）。2000 サイクルに満たなければ 2 ms 寝る。多くても `cpuHz / 20` |

遅れが `cpuHz / 5`（0.2 秒分）を超えたら、追いつくのをあきらめて時計を合わせ直します。デバッガーで止めていた間や、PC が遅いときに、まとめて速く動かないようにするためです。

### 1 区間の中（Machine.Run）

`Machine.Run` は、列に積んだキーを決めた時間だけ押してから離すように、区間をキーの切れ目で分けて `g850_debug_run` を呼びます。最初の 1 命令でブレークポイントに掛からないようにするのが `resume` です。止まった所から続けるときに、同じブレークポイントですぐ止まらないためです。`call` の直後の最初の 1 命令は、ブレークポイントを効かせます（`called`）。

### ステップ

`stepOver` は、今の命令が `CALL nn`（CDh）、`CALL cc,nn`（`op & C7h` = C4h）、`RST n`（`op & C7h` = C7h）かを見ます。1 命令動かして呼び出しの記録が増えたら、その深さより浅くなるまで動かします（`g850_debug_run` の `depth`）。

戻り先を取り出して、`CALL` のあとのデータを飛ばすルーチンもあります。そのため、深さで止まったあと、`SP` が `CALL` の前より下か、戻り先がまだスタックの上にあるうちは、続けて動かします（`Inside`）。この途中のブレークポイントでも止まります。

`call` の戻り先（0066h）に着いたステップは、`step` ではなく `return` として知らせます（`StepReason`）。

### 画面

`SendFrame` は、前に送ってから 16 ms 以上たち、点か表示シンボルが変わったときだけ `frame` を送ります。止まったとき、`write`、`reset`、`state.load` のあとは必ず送ります。`frames.on` に `false` を渡すと送りません（テストやコマンド `g850` では要らないため）。

**残像の濃さ（`shades`）。** 拡張のパネルは液晶の残像を描きます（[7.5](07_VSCODE_EXTENSION.md#75-エミュレータのパネル)）。そのために `lcd` で残像を選ぶと、`frame` に `shades` が付きます。144 × `height` バイトを base64 にしたもので、1 バイトが 1 ドット、前の `frame` からの間にそのドットが点いていた割合を 0（ずっと消えていた）〜255（ずっと点いていた）で表します。`smooth` はコアの `g850_pixels_duty`（時間で数えた割合）、`real` は `g850_pixels_scan`（液晶がその行を走査したときに点いていた割合）の値です。どちらもコアは呼ぶたびに数え直すので、`lcd` で選んだときと `open` のあとに 1 回呼んで、それまでの分を捨てます。止まっているとき（止まったとき、ステップ、`run`、書き込み、`state.load` などのあと）の `frame` には `shades` を付けず、数えた分を捨てます。止まっている間は次の `frame` が来ないので、直前の割合を送るとパネルの絵がその濃さのまま残り、液晶の中身と違ってしまうからです。パネルは `pixels` の点・消へ残像を薄れさせながら近づけます。`shades` が変わったときも `frame` を送ります。`info` の `lcdModes` は、コアにこの 2 つの関数があるかで決まります（`none` はいつもある）。始めは `none` なので、テストやコマンド `g850` の `frame` には付きません（ソース）。

## 8.6 コアの関数

ふつうの関数（`Native.cs`）です。

| 関数 | 使う所 |
|---|---|
| `g850_create(rom, size, kind)`、`g850_destroy` | `open`、終わり |
| `g850_reset`、`g850_clock`、`g850_cycles`、`g850_rom_banks` | RESET、速さ、サイクル数、頁の数 |
| `g850_key`、`g850_release_keys` | キー |
| `g850_lcd_height`、`g850_pixels`、`g850_symbols`、`g850_symbol_count`、`g850_symbol_name` | 画面と表示シンボル |
| `g850_pixels_duty`、`g850_pixels_scan` | 残像の濃さ（`lcd`）。なくても動く（下） |
| `g850_audio` | ブザーの音 |
| `g850_reg`、`g850_dump`、`g850_write`、`g850_memory` | レジスタ、メモリ。`g850_memory` は RAM 全体を書く（`boot` で消す） |
| `g850_state_size`、`g850_save`、`g850_load` | 状態 |

デバッグ用の関数です。どれも PokeComG850 のコア（`src/native/api.cpp`）にあります（`server/README.md`）。

| 関数 | 内容 |
|---|---|
| `g850_debug_run(m, cycles, flags, depth)` | ブレークポイントか、決めたサイクルまで動かす。`flags` の 1 は最初の命令でブレークポイントを見ない。呼び出しの記録が `depth` より少なくなったら止まる。返す値は 0（止まらず）、2（ブレークポイント）、3（深さ）、4（読み出し） |
| `g850_debug_step` | 1 命令 |
| `g850_debug_breakpoints` | ブレークポイント |
| `g850_debug_watch_reads`、`g850_debug_read_hit` | 読み出しで止める。止めた番地 |
| `g850_debug_frames`、`g850_debug_clear_frames` | 呼び出しの記録。1 つが 4 つの数（呼んだ所、行き先、積んだあとの SP、割り込みか） |
| `g850_debug_call(m, entry, return)` | 戻り先を積んで飛ぶ。電源 OFF なら 0 |
| `g850_debug_halt`、`g850_debug_status` | HALT を設定する。状態のビット（1 = 電源 OFF、2 = HALT） |
| `g850_set_reg` | レジスタに書く |

`g850_pixels_duty(m, out)` と `g850_pixels_scan(m, out)` は、残像の濃さ（144 × 48 バイト）を返します。`Native.Load` は、この 2 つがあるかを調べて覚えるだけで、なくても止まりません。`g850_pixels_duty` はエミュレータ 0.1.0 から、`g850_pixels_scan` は 0.3.0 からあります（エミュレータのソース `src/native/api.cpp`。v0.3.0 のタグで確かめた。0.2.0 の `g850core.dll` では `lcdModes` が `none`、`smooth` だけになることを、2026-12-17 に確かめた。実験）。

`Native.Load` は、`g850_debug_run`、`g850_debug_step`、`g850_debug_frames`、`g850_debug_call`、`g850_debug_halt`、`g850_debug_watch_reads`、`g850_debug_status`、`g850_set_reg` があるかを調べ、1 つでもなければ「この g850core.dll にはデバッグ用の関数 … がありません」で止まります。拡張の「環境を確認」は、DLL の中に `g850_debug_run` の文字があるかだけを見ます（[7.6](07_VSCODE_EXTENSION.md#76-設定と探す順番)）。

### レジスタの番号

| 番号 | レジスタ | 番号 | レジスタ |
|---|---|---|---|
| 0 | A | 10 | BC' |
| 1 | F | 11 | DE' |
| 2 | BC | 12 | HL' |
| 3 | DE | 13 | I |
| 4 | HL | 14 | R |
| 5 | IX | 15 | IFF1（読むだけ） |
| 6 | IY | 16 | IM（読むだけ） |
| 7 | SP | 17 | HALT（読むだけ） |
| 8 | PC | 18 | PAGE（ROM の頁。読むだけ） |
| 9 | AF' | | |

8 ビットの B、C、H、L などは、拡張が組のレジスタから切り出します（`src/emu/asmValues.ts`）。フラグは F のビットで、CY = 01h、PV = 04h、Z = 40h、S = 80h です。

## 8.7 キーの入力

キーの名前と番号は、エミュレータのコア（g800 の `GKEY_*`）の順です。1〜80 がキーの行列、81 が ON/BRK、82 が SHIFT です（`Machine.Names`）。

| 名前の例 | キー |
|---|---|
| `A`〜`Z`、`0`〜`9`、`,` `.` `=` `+` `-` `*` `/` `)` `(` `;` | 同じ文字のキー |
| `ENTER`（`RETURN` でもよい）、`SPACE`、`BS`、`INS`、`CLS`、`TAB`、`CAPS`、`KANA` | 同じ名前のキー |
| `UP` `DOWN` `LEFT` `RIGHT` | 矢印 |
| `BASIC` `TEXT` `SHIFT` `2ndF` `ANS` `CONST` `M+` `R-CM` | 同じ名前のキー |
| `ON/BRK`（`BREAK`、`BRK`、`ON` でもよい）、`OFF` | 電源のキー |
| `SIN` `COS` `TAN` `LN` `LOG` `PI` `SQRT` `x²` `^` `1/x` `NPR` `DEG` `MDF` `FSE` | 関数のキー |

`type` は、英字を大文字にし、改行を `ENTER`、空白を `SPACE` にします。`! " # $ % & ' < > @ [ ] { } \ | ~ _ : ?` は、ケースに印刷されている下のキーを SHIFT と一緒に押します（`!` は `Q`、`:` は `;`、`?` は `,` など）。それ以外の文字（小文字のかななど）は打たずに `skipped` に返します。

| 押す時間 | サイクル数 | 8 MHz での時間 |
|---|---|---|
| 押している | 270000 | 約 34 ms |
| 離したあと | 270000 | 約 34 ms |
| SHIFT の前後 | 180000 | 約 23 ms |
| `BASIC`、`TEXT` を離したあと | 1800000 | 約 0.23 秒（モードが切り替わるのを待つ） |
| `ENTER` を離したあと、さらに | 900000 | 約 0.11 秒（ROM が行をしまう間に押したキーを、4 MHz の機種が取りこぼすため） |

押す時間は秒ではなくサイクル数で決めています（`Machine.cs` の `KeyDownCycles` など）。ROM は命令の数でキーを見るので、4 MHz の機種でも 8 MHz の機種と同じサイクル数だけ押します（`Machine.cs` の説明）。

拡張の `EmulatorClient.typeAndRun` は、4 MHz の機種（`cpuHz` が 4000000 以下。PC-E220、G815 など）では文字を 1 つずつ送り、それぞれのあと 10 ms 動かします。PC-G850 シリーズ（8 MHz）はまとめて送ります。`g850dbg` が打つ速さでは、続けて押したキーを ROM が取りこぼした（`PRINT` が `PRNT` になった）ためです（`src/emu/client.ts` の説明）。エミュレータ 0.2.0 のコアでは、4 MHz の機種で ROM が割り込みを止めている間に押されたキーを捨てていた不具合が直りました（エミュレータの CHANGELOG 0.2.0）。拡張は今も 1 つずつ送ります。0.2.0 のコアならまとめて送れるかは、確かめていません。

## 8.8 起動、機械語の領域、直接呼び出し

### 起動（boot）

人が打つのと同じ順で、RUN モードのプロンプトまで進めます。

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  A["キーを離す、RAM を全部 0 にする、RESET"] --> B["2 秒分動かす"]
  B --> C{"RUN で BUSY でなく<br>プロンプトが出たか"}
  C -->|はい| E["終わり"]
  C -->|いいえ| D{"画面"}
  D -->|MEMORY CLEAR| Y["Y を打つ"]
  D -->|RUN で BUSY でない| K["CLS を押す"]
  D -->|そのほか| M["BASIC キー（E220 は TEXT）を押す"]
  Y --> R["打ち終えて 0.5 秒まで動かす"]
  K --> R
  M --> R
  R --> C
```

10 回までくり返します。それでも RUN モードにならなければ、画面の文字を付けてエラーにします。応答の `log` に、毎回の画面の文字が入ります。RAM を 0 にすると、ROM は起動のときに「MEMORY CLEAR O.K.?」と聞きます（実験）。

### 機械語の領域の確保（reserve）

機械語の領域は、0100h から [7FFEh] − 1 までです。モニタの `USER` で終わりの番地を決めると、ROM がファイルと BASIC のプログラムを上へずらします（[解析 10 章](../analysis/10_WORK_AREA.md)、[マニュアル 9 章](../manual/09_MONITOR.md)）。`reserve` は人と同じように打ちます。

1. BASIC の RUN か PRO モードで、プログラムが動いていないことを確かめる。0100h + `size` が 7700h を超えればエラー。
2. `CLS` を押し、`MON` `ENTER`、`USER` と終わりの番地（4 桁の 16 進）`ENTER` を打つ。
3. BASIC キーで戻る。
4. `area` が `size` と同じでなければ、モニタの画面を付けてエラーにする。

`size` が 0 なら、領域を返すことになります。

### 直接呼び出し（call）

BASIC の `CALL` と同じように、ルーチンは `RET` で戻ります。戻り先には、実機が使わない NMI の番地 0066h を積みます（`Program.cs` の説明）。

1. 今のレジスタと HALT を覚える（`beforeCall`）。
2. `g850_debug_call` で 0066h を積んで `entry` に飛ぶ。
3. `registers` があれば、飛んだあとで設定する（PC と SP は除く）。
4. 0066h を隠れたブレークポイントにする。
5. 0066h に着いたら `return` として止まり、そのときのレジスタを返す。それから 1. で覚えたレジスタと HALT に戻す。CPU は呼ぶ前の所（BASIC のプロンプトの待ちなど）から何もなかったように続く。

### 状態

`state.save` と `state.load` は、コアの状態（RAM を含む）をそのまま base64 にしたものです。テストは、準備のできた状態を 1 つ取っておき、テストごとに戻します（[11 章](11_EXTENSION_TESTS.md)）。`state.loadFile` は、エミュレータが保存する `*.g850state`（JSON）の `Data` を読みます。別の ROM の状態は読めません。

## 8.9 逆アセンブル

`disassemble` は、`G850Disassembler.Core` で逆アセンブルします。ラベルは作りません。読んだ範囲の最後の行は途中で切れているかもしれないので捨てます。

`before` があるときは、前の命令がどこから始まるかを推し量ります。`address` から `before × 4` バイト前までの各位置から逆アセンブルし、ちょうど `address` で終わる並びのうち、行がいちばん多いものを使います。`count` は 1〜2000 に収めます。

## 8.10 安全と限界

| 項目 | 内容 |
|---|---|
| 書けるメモリ | RAM の 0000h〜7FFFh だけ。ROM には書けない |
| 書けるレジスタ | IFF1、IM、HALT、PAGE は書けない |
| 速さ | 実機の速さは、エミュレータの決めた値（PC-G850 シリーズは 8 MHz、ほかは 4 MHz）による |
| 音 | コアがためるのは 1 秒分まで（`Program.cs` の説明） |
| 11 ピン | `g850dbg` には 11 ピンの口（SIO）のコマンドがないので、拡張からは試せない。エミュレータ（ウィンドウと `pokecom-g850`）には 11 ピン通信があり、PC の COM ポートを通して実機ともやり取りできる（実機で確かめた。エミュレータの README）。プリンタ（CE-126P）はエミュレータにもない |
| OS | `g850core.dll` は Windows の DLL。拡張も Windows だけで使う |

## 8.11 変更の手順

### コマンドを足す

1. `Program.cs` の `Execute` に `case` を足す。実時間で動いているときに困る処理なら、先に `Halt(M)` を呼ぶ。
2. 拡張の `src/emu/client.ts` に、型の付いたメソッドを足す。
3. `server/README.md` のコマンドの表と、この章の表に足す。
4. `src/test/emulator.test.ts` に、実際に送って確かめるテストを足す。

### コアの関数を足す

1. `Native.cs` に `DllImport` を足す。新しいコアにしかない関数なら、`Native.Load` の調べる名前にも足す。
2. 古いコアでも動くようにするなら、`NativeLibrary.TryGetExport` で調べてから呼ぶ。

### 気をつけること

- コアに触るのはメインスレッドだけです。読み取りスレッドからコアを呼ばないでください。
- 応答は要求 1 つにつき 1 つです。通知は応答の前にも後にも来ます（`step` では `stopped` が応答より先）。
- 新しい通知を足したら、`EmulatorClient` が知らない通知をどう扱うか（`emit` するだけ）を確かめます。

## まとめ

| 覚えること | 内容 |
|---|---|
| 形 | 標準入出力に 1 行 1 JSON。要求、応答、通知 |
| ループ | 時計に合わせた区間。合間に要求を処理する |
| 止まり方 | `breakpoint`、`return`、`step`、`pause`、`read`（と `run` の `timeout`、`idle`） |
| 起動と領域 | `boot` は人の手順をまねる。`reserve` はモニタの `USER` を打つ |
| 呼び出し | 戻り先 0066h。戻ったら CPU を元に戻す |

## 次に読むもの

- [デバッガー](09_DEBUGGER.md): このコマンドを使う DAP のアダプター
- [テストの実行](11_EXTENSION_TESTS.md): `state.save` と `run` の使い方
- `VSCodeExtensions/pc-g850-devtools/server/README.md`: コマンドの短い一覧
