# レシピ集

[逆引きレシピ](../../../docs/tools/13_RECIPES.md)のルーチンを 1 つのソースにまとめ、1 つずつテストを付けたものです。

| ファイル | 内容 |
|---|---|
| [recipes.asm](recipes.asm) | ルーチン。`;@名前` の行が区切り。各ルーチンの頭に、渡すもの、返るもの、壊すレジスタを書いた |
| [recipes.g850test.json](recipes.g850test.json) | テスト 23 件 |
| blank.lcd、draw.lcd | テストで比べる絵（何もない画面と、点、横線、ハートの画面） |

| 区切り | ルーチン | 内容（レシピの節） |
|---|---|---|
| `puts`、`cls`、`puthex`、`putdec`、`div10` | `PUTS`、`CLS`、`PUTHEX`、`PUTDEC`、`DIV10` | 文字列、画面を消す、16 進、10 進（13.4〜13.7） |
| `getkey`、`waitup`、`inkey`、`brkchk` | `KEYCHR`、`WAITUP`、`WAITKEY`、`COUNTUP` | キーを待つ、離されるのを待つ、待たずに調べる、BREAK で止める（13.8〜13.10） |
| `pset`、`hline`、`pattern` | `PSET`、`PRESET`、`HLINE`、`HEARTAT` | 点、横線、8 ドットの並び（13.11〜13.13） |
| `tone` | `TONE` | 音（13.14） |
| `args`、`farcall` | `ADDARGS`、`RDPT14` | BASIC と値を渡す、ROM の別の頁を呼ぶ（13.16、13.17） |
| `fill`、`rand`、`mul8`、`div8` | `FILL`、`RAND`、`MUL8`、`DIV8` | 埋める、乱数、掛け算、割り算（13.18〜13.20） |

`CALL &H100` は、`12*34=408` を 2 行目に出して短い音を鳴らします。キーを使うルーチンは、BASIC から次の番地で試せます。

| 打つもの | 動き |
|---|---|
| `CALL &H103` | キーを待って文字のコードを `KEYGOT` に置く（`KEYCHR`） |
| `CALL &H106` | キーが押されるまで数え、キーコードを `KEYGOT` に置く（`WAITKEY`） |
| `CALL &H109` | BREAK を押すまで数える（`COUNTUP`） |

ルーチンの名前 `GETKEY` は `g850.inc` の名前（`BFCDh`）とぶつかるので、ここでは `KEYCHR` にしました。
