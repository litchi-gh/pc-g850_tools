# 基本のサンプル

機械語の置き方、呼び方、値の受け渡しを確かめる 3 本です。どれも `0100h` に置きます。

| ソース | 内容 | BASIC での試し方 |
|---|---|---|
| [hello.asm](hello.asm) | ROM の `PRINT` と `PUTCHR` で 4 行目に `HELLO G850!` を出す（[機械語を実機で動かす](../../../docs/analysis/11_MACHINE_CODE.md) §11.9 の例） | `CALL &H100` |
| [add.asm](add.asm) | `0100h` と `0101h` の 2 つの数を足して `0102h` に置く | `POKE &H100,3,4`、`CALL &H104`、`PRINT PEEK &H102` |
| [bcd.asm](bcd.asm) | 4 桁の 10 進数（BCD）を `DAA` で足す | `POKE &H100,&H34,&H12,&H78,&H56`、`CALL &H107`、`PRINT HEX$ PEEK &H105;HEX$ PEEK &H104` |

RUN モードで直接打つときは、`CALL` を行の最後に置き、1 行ずつ打ちます（`CALL &H104:PRINT …` は `ERROR 10` になります。[機械語を実機で動かす](../../../docs/analysis/11_MACHINE_CODE.md) §11.4.1）。

| テスト | 確かめること |
|---|---|
| [hello.g850test.json](hello.g850test.json) | 4 行目の文字、BASIC の `CALL` から |
| [add.g850test.json](add.g850test.json) | 3 + 4、200 + 100（桁上がり）、BASIC の `POKE` と `PEEK` |
| [bcd.g850test.json](bcd.g850test.json) | 1234 + 5678 = 6912、9999 + 1（5 桁目へ繰り上がる）、0049 + 0051 = 0100、BASIC から |

`bcd.asm` の `DAA` は、2 進で足した結果を 10 進の 2 桁に直す命令です。下の 2 桁から繰り上がったキャリーを、上の 2 桁の `ADC` で足しています。
