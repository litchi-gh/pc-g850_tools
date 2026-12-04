# sdasz80 のサンプル

SDCC のアセンブラ sdasz80 の書式（拡張子 `.s`）で書いた 2 本です。拡張は sdasz80 と sdldz80 でアセンブルとリンクをして、`0100h` から置きます（リンカのオプション `-b _CODE=0x100`）。SDCC はこのリポジトリにも拡張にも入っていないので、自分で入れてください（[34 章](../../../docs/tools/34_SDAS.md)）。

| ソース | 内容 | BASIC での試し方 |
|---|---|---|
| [hello.s](hello.s) | ROM の `PRINT` と `PUTCHR` で 4 行目に `HELLO SDAS!` を出す（[Basics/hello.asm](../Basics/hello.asm) を sdasz80 の書式にしたもの） | `CALL &H100` |
| [sum.s](sum.s) | 表の 5 つの数を足して `total` に、いちばん大きい数を `biggest` に置く。`.area` で命令とデータを分け、`.macro` と `1$:` のラベルを使う | `CALL &H100` |

sdasz80 の書式では、すぐ値（イミディエイト）に `#` を付けます（`ld a,#'!`、`ld hl,#msg`）。`jp`、`call`、`jr`、`djnz` の飛び先には付けません。ROM の番地の名前は `g850_sdas.inc`（拡張の `inc/sdas`）から読みます。

| テスト | 確かめること |
|---|---|
| [hello.g850test.json](hello.g850test.json) | 4 行目の文字、BASIC の `CALL` から |
| [sum.g850test.json](sum.g850test.json) | 3+1+4+1+5 = 14 といちばん大きい 5、表をテストで書き換えたときの 350（`5Eh`、`01h`）と 250、BASIC から戻ること |

テストの `call` と `memory` の `start`、`table`、`total`、`biggest` は、ソースのラベルの名前です。リンクしたあとの番地を、sdldz80 が作るリスト（`.rst`）から読みます。sdasz80 がないと、`g850 test` もテストのエクスプローラーも、この 2 つのファイルを飛ばします。

`sum.s` はデバッガーを試すのにも使えます。`1$:` の行に止めて `F10` で進め、レジスタの `B`（残りの個数）と `DE`（合計）が変わるのを見てください。マクロ `add_byte` の中の命令を進むあいだは、マクロを呼んだ行に止まったままです（マクロが作った命令は、呼んだ行のものになります）。
