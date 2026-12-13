# C で書く（本体の C と z88dk）

PC-G850 の C には 2 つの作り方があります。

| | 本体の C（内蔵の C） | z88dk |
|---|---|---|
| 要るもの | 何も要らない | 利用者が入れた z88dk の `zcc` |
| 動き | 本体が機械語ではない中間の形にコンパイルして動かす | Z80 の機械語 |
| 実機 | ソースを TEXT に入れて、本体でコンパイルして動かす | 機械語を送って `CALL &H200` |
| デバッグ | 動かすだけ（画面と `*EXIT` で確かめる） | VS Code で C の行で止める |
| 書き方 | `#include "…"` だけ、`//` の注釈なし、全角の文字なし | 普通の C（`#include <stdio.h>`） |

利用者が決めていなければ、z88dk が入っていない、本体で直したい、本体の C のソースを直すときは本体の C、速さが要るときは z88dk をすすめます。`g850 run` と `g850 test` は、`--compiler builtin|z88dk`、利用者の設定 `pcG850.c.compiler`、ソースの中身（行番号、`#include "…"`、`getch` などの本体の関数があれば本体の C、`#include <…>`、`#pragma`、`#asm` があれば z88dk、どちらでもなければ z88dk）で決めます。**本体の C のソースは `#include <…>` を書かないので、`#include "…"` か本体の関数で見分けられるようにします**（決まらないときは `--compiler builtin`）。

## 本体の C

```text
g850 new prog.c --kind cbuiltin
g850 run prog.c --keys A
```

- 開いた `.c` が TEXT に、`#include "名前"` のファイル（その中の `#include "…"` も）が RAM ディスクに同じ名前で入ります。`2ndF` `TEXT` で C のメニューを出し、`G` でコンパイルして動かします。
- 行番号は書かなくてよい（増分 10 ずつ付く。空の行は入らない）。全部の行に行番号を書けばそのまま使う。
- `#include` の名前は 8 文字 + 拡張子 3 文字まで、大文字と小文字を区別、フォルダなし。
- 本体にある文字は ASCII、`¥`、半角カナ、タブだけ。**注釈も本体に入るので、全角の文字（日本語）は注釈にも書きません**（`g850 run` が間違いにする）。半角カナの文字列は使えます。
- `//` は `syntax error`。`/* */` を使います。`#pragma` と `#include <…>` も間違いです。本体の関数（`printf`、`getch`、`gotoxy`、`clrscr` など）は `#include` なしで使えます。
- 行の終わりの `;` を忘れると、次の行の間違いとして出ます。
- コンパイルの間違いは `ファイル:行:1: error: 文` の形で出て、終了コード 1。`#include` したファイルの中の間違いも、そのファイルの行で出ます。
- 終わると `*EXIT (TEXT の行番号) → ファイル(行)`、実行中のエラーは `*DIVISION BY 0 (…)` などで、`state: error`。
- テストは `"program": "prog.c"` で書きます。プログラムを 1 度コンパイルして動かした所から各テストが始まります。使えるのは `type`、`keys`、`memory`、`maxCycles` と、`expect` の `state`（`running`、`ended`、`error`）、`error`、`screen`、`picture`、`memory`。`call`、`basic`、`registers`、`variables` は使えません。

```json
{
  "program": "prog.c",
  "tests": [
    { "name": "表", "expect": { "state": "running", "screen": ["4*4=16", "PRESS A KEY"] } },
    { "name": "キーで終わる", "keys": ["A"], "expect": { "state": "ended", "screen": "*EXIT" } }
  ]
}
```

詳しくは pc-g850_tools の `docs/tools/32_BUILTIN_C.md`、言語は `docs/manual/07_C_LANGUAGE.md`。

## z88dk

z88dk（https://github.com/z88dk/z88dk）の `zcc +g800` で C から PC-G850 の機械語を作ります。**z88dk はこのリポジトリにも拡張にも入っていません。** 利用者が入れたものを使います。勝手に落として入れず、入っていなければ利用者に頼みます（入れ方は pc-g850_tools の `docs/tools/30_Z88DK.md`）。C を選ぶのは、利用者が C で書くように頼んだときです。

### 動くか確かめる

```text
g850 new prog.c
g850 run prog.c
```

`g850` は `zcc` を `--zcc`、環境変数 `G850_ZCC`、VS Code の利用者の設定 `pcG850.c.zccPath`、PATH の順に探します。見つからなければ終了コード 2 で「z88dk の zcc が見つかりません」と出ます。そのときは C で書くのをやめ、利用者に z88dk の場所を聞きます。

`g850 run`、`g850 test` は、次の形でビルドしてから動かします（ビルドの出力は OS の一時フォルダの `pc-g850-c` の下。そのパスに日本語があれば `%ProgramData%\pc-g850-c` などの下）。

```text
zcc +g800 -create-app -clib=g850b -pragma-define:CRT_ORG_CODE=0x200 -pragma-define:REGISTER_SP=0x200 -lm -m -o名前.ihx 名前.c
```

- 機械語は `0200h` から、スタックはその下の `0100h`〜`01FFh`（256 バイト）。BASIC からは **`CALL &H200`**。
- 実機に送るファイルは、このコマンドを利用者のフォルダで動かして作ります（`-o` で `.ihx` の場所を決める）。送り方は `docs/tools/30_Z88DK.md` §30.6（モニタの `USER` で場所を取り、`R` で受けて `G200`）。
- オプションを変えるのは、利用者の設定 `pcG850.c.options` です（書くと既定は全部消える）。

### 間違えやすいこと

- **`zcc` の間違い**は `ファイル:行:桁: error: …` の形で出ます。`g850 run` は間違いがあれば動かしません（終了コード 1）。
- `int` は 16 ビット、`long` は 32 ビットです。`int` の掛け算はすぐあふれます（`200 * 200` は負の数）。大きくなる計算は `(long)` を付けます。
- スタックは 256 バイトです。**大きな配列は局所変数にせず、大域変数にします。** 深い再帰もさけます。足りないときは `REGISTER_SP` と `CRT_ORG_CODE` を `0x400` にすると 768 バイトになります（`CALL &H400`）。
- `printf` は画面の左上から書きます（ROM のカーソルに関係なく、24 桁 × 6 行）。BASIC に戻ると `CALL &H200` の行の次の行に `>` が出て、2 行目の頭を上書きします。結果は 1 行目に出すか、キーを待ってから戻ります。
- `getk()` はキーを待たず、`getch()` は待ちます。`ENTER` は 10（`'\n'`）です（`#include <conio.h>`）。
- `printf` を使うプログラムは 4 KB を超えます（`Samples/C/sum.c` は `0200h`〜`1420h` の 4641 バイト）。機械語に使えるのは `0100h`〜`76FFh`（30 KB 足らず）です。
- 数学の関数（`sin` など）は `-lm`（既定で付いている）。
- 文字は英数字と記号だけ。漢字は出せません。ソースのコメントは日本語でもビルドできます。

### テスト

`*.g850test.json` の `"program"` に `.c` を書きます。`main` から動かすので `"basic": "CALL &H200"` で呼び、**結果を大域変数に置いて `memory` で確かめます**。`memory` の番地には C の大域変数の名前がそのまま使えます（`.map` の `_answer` が `answer`）。

```json
{
  "program": "sum.c",
  "tests": [
    { "name": "3+1+4+1+5 = 14", "basic": "CALL &H200",
      "expect": { "memory": { "answer": [14, 0, 5, 196, 0, 0, 0], "calls": [5, 0] }, "screen": "SUM=14 MAX=5" } },
    { "name": "表を書き換えて 150", "basic": "CALL &H200", "memory": { "table": [10, 20, 30, 40, 50] },
      "expect": { "memory": { "answer": [150, 0, 50, 228, 87, 0, 0] } } }
  ]
}
```

- 値は下位のバイトが先です（`int` 14 は `[14, 0]`、`long` 196 は `[196, 0, 0, 0]`）。構造体はメンバーの順に詰めて並びます。
- 入力は `"memory"` で大域変数に書いてから `CALL &H200` します（上の 2 つ目）。キーを待つプログラムは `"keys"` と `"state"` で確かめます。
- `"call"` で C の関数を引数付きで直接呼ぶ形は確かめていません。`main` から呼びます。
- `zcc` がないと、`g850 test` は C のテストのファイルを飛ばします（失敗にはならない）。飛ばしたことを報告に書きます。

### デバッグ

VS Code の拡張で `.c` を開いて `F5` を押すと、`-debug` でビルドして C の行で止まり、`F10`、`F11`、`Shift+F11` で行ごとに進み、変数のビューで局所変数、大域変数、構造体、配列を見られます。sdcc（`-compiler=sdcc`）はレジスタに置いた変数を見せられないので、既定の sccz80 のままにします。詳しくは `docs/tools/31_C_DEBUG.md`。

### 例

pc-g850_tools の `Samples/C`（`hello.c`: `printf` と `getch`、`sum.c`: 関数、配列、構造体。テスト付き）。
