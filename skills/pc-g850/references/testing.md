# *.g850test.json

<!-- Copied from pc-e500_tools/skills/pc-e500/references/testing.md (2026-12-02) and made over for the PC-G850 (Z80). -->

プログラムの隣に `名前.g850test.json` を置き、`g850 test .` で実行します。`//` と `/* */` の注釈を書けます。VS Code ではテストのビューに並び、項目の候補も出ます。詳しくは pc-g850_tools の `docs/tools/18_TESTS.md` にあります。

```jsonc
{
  "program": "add.asm",
  "tests": [
    // ルーチンだけを、レジスタに値を入れて呼ぶ
    { "name": "MUL16: 300 × 200", "call": "MUL16",
      "registers": { "BC": 300, "DE": 200 },
      "expect": { "registers": { "HL": 60000, "DE": 0, "CY": 0 } } },
    // 受け渡しの場所（ラベル）にバイトを書いてから呼ぶ
    { "name": "START: 1000 × 1000", "call": "START",
      "memory": { "NUMA": [232, 3], "NUMB": [232, 3] },
      "expect": { "memory": { "RESULT": [64, 66, 15, 0] } } },
    // BASIC のプロンプトで打つ（CALL は行の最後に。1 行に 1 つの文）
    { "name": "BASIC から", "basic": "POKE &H102,7,0,6,0\nCALL &H100\nPRINT \"N=\";PEEK &H106",
      "expect": { "screen": "N=42." } }
  ]
}
```

| 項目 | 内容 |
|---|---|
| `program` | `.asm` か `.bas`（このファイルからの相対パス）。C の `.c` も（本体の C と z88dk。書ける項目が違う。[c.md](c.md)）。SDCC の sdasz80 の書式の `.s`（SDCC で組む。SDCC がなければ飛ばす。[assembly.md](assembly.md)）と、Intel HEX の `.ihx`・`.hex`（そのまま書き込む）も |
| `name` | 必須、重ならない名前 |
| `call` | 呼ぶルーチン（ラベル、番地、式）。`RET` で戻ること。省くと `END` の番地 → `START` → `MAIN` → 先頭 |
| `registers`、`memory` | 呼ぶ前に入れる値。`memory` のキーはラベルか式、値は `[1,2]`（下位が先）か `"ABC"` |
| `basic` | `call` の代わりに、プロンプトで打つ行（`\n` で複数行。1 行ずつ、前の行が終わってから打つ） |
| `type`、`keys` | `basic` の後に打つ文字、1 つずつ押すキー（0.2 秒押して 1 秒待つ。`"wait:1"` は 1 秒待つ） |
| `assembler` | `.asm` だけ。`"builtin"` なら、ソースを本体の TEXT に入れて本体の内蔵アセンブラで組んでから動かす（本体の書式のソース。[assembly.md](assembly.md)）。省くと `g850asm` と同じ規則で組んで書き込む |
| `maxCycles` | 使ってよいサイクル（8000000 = 1 秒。既定 5 秒の 40000000。行を打つ時間は含まない。`keys` があるときは、この分を動かしてからキーを押す）。終わらないゲームでは短くする |
| `expect` | `registers`、`memory`、`screen`（文字列か配列）、`picture`（`.lcd` / `.pixels`） |

レジスタの名前は `A` `F` `B` `C` `D` `E` `H` `L` `AF` `BC` `DE` `HL` `IX` `IY` `SP` `PC` `AF'` `BC'` `DE'` `HL'` `I` `R` `IXH` `IXL` `IYH` `IYL`、フラグは `CY` `Z` `S` `PV`（0 か 1）。値は 10 進の数か、`"&H100"`、`"$100"`、`"100h"`、ラベル、式（`"RESULT+2"`）。

## BASIC のテスト

```jsonc
{
  "program": "star.bas",
  "tests": [
    { "name": "始まる", "maxCycles": 18000000, "expect": { "state": "running", "screen": "SCORE0." } },
    { "name": "右へ動く", "call": 200, "variables": { "X": 15, "K$": "6" }, "expect": { "variables": { "X": 16 } } },
    { "name": "当たり判定", "call": 300, "variables": { "X": 10, "U": 10, "S": 2 }, "expect": { "variables": { "S": 3 } } },
    { "name": "やめる", "maxCycles": 8000000, "keys": ["Q", "wait:1"], "expect": { "state": "ended", "screen": "GAME OVER" } },
    { "name": "エラー", "basic": "GOTO 9999", "expect": { "state": "error", "error": "ERROR" } }
  ]
}
```

```jsonc
{
  "program": "gcd.bas",
  "tests": [
    { "name": "入力", "type": "12\n18\n", "expect": { "state": "ended", "screen": "GCD=6.", "variables": { "G": 6 } } }
  ]
}
```

| 項目 | 内容 |
|---|---|
| （`call` も `basic` もない） | `RUN` する |
| `call` | サブルーチンの行番号か `"*ラベル"`。`GOSUB` で呼ぶ行を拡張機能が足して呼ぶ。`RETURN` で戻らなければ失敗 |
| `basic` | 打つ行を変える（`RUN 100`、`GOTO 200` など）。`call` と一緒に書くと、呼ぶ前の準備（`DIM A$(0)*40` など） |
| `variables` | 始める前に入れる変数。`"A": 5`、`"B$": "HI"`、`"P(1)": 3` |
| `type` | `INPUT` などに打つ文字。`\n` は ENTER |
| `keys` | 押すキー。`"wait:1"` は 1 秒待つ |
| `expect` | `variables`、`screen`、`picture`、`memory`、`state`（`ended` `running` `error`）、`error`（エラーの文の一部。`ERROR 21 IN 20`、`BREAK IN 10` など） |

- `state` を書かなければ、**BASIC のエラーで止まると失敗**になります。動き続けているのは失敗にしません。BASIC の外に出た（暴走）のはいつも失敗です。`keys` で BREAK を押したときの `BREAK IN …` はエラーとみなしません。
- **`RUN` は `A`〜`Z` の外の変数を消す**ので、`variables` は `call` か `GOTO` のテストで使います。
- `RND` や `INKEY$` を使うものは、変数を入れて `call` で確かめます。
- `lint` のエラーがあると、テストは始まりません（`THEN` のすぐ後の代入に `LET` がない、なども止まる）。
- ASM のテストでは、`type`、`keys`、`variables` は `basic` と一緒に使います。BASIC のテストでは `registers` は使えません。

## 気を付けること

- テストは 1 件ずつ、書き込んだ直後の状態から始まります。前のテストの書き換えは残りません。エミュレータの起動はファイルごとに 1 回なので、テストは同じファイルにまとめます（1 件 0.1 秒ほど）。
- `screen` は、画面のどこかにあればよい（部分一致）です。**打った行の文字にも一致する**ので、`PRINT "N=";PEEK …` のように目印を付けて、`"N=42."` を期待します。
- 数は `PRINT` の形で出ます（`55` ではなく `55.`）。先に `g850 run` で画面の文字を確かめてから書きます。
- RUN モードで直接打つ行は `:` で文を続けられません。`basic` は 1 行に 1 つの文にし、`\n` で分けます。
- 端の値を入れます: 0、255、65535、繰り上がり、空の文字列、画面の端。
- 失敗すると、期待した値と実際の値、戻らないときは止まっている番地とラベル（`PC=… LABEL+3h`）が出ます。
- 綴りを間違えた項目は「知らない項目があります」で断られます。
- VS Code のテストのビューの「デバッグ」で、ASM のテストを 1 つ、そのレジスタとメモリで直接呼んでデバッグできます（BASIC のテストはできない）。
