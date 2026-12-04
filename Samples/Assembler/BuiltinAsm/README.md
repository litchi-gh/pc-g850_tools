# 内蔵アセンブラのサンプル

本体の内蔵アセンブラ（`ASMBL`）のために書いた 4 本です。本体の TEXT に入れてそのままアセンブルでき、PC の `g850asm` でも `--syntax builtin` で同じバイトになります（[本体のアセンブラのソースを扱う](../../../docs/tools/33_BUILTIN_ASM.md)）。どれも `0100h` に置きます。

| ソース | 書き方 | 内容 | BASIC での試し方 |
|---|---|---|---|
| [hello.asm](hello.asm) | 行番号あり | 画面を空白で消し、2 行目に `HELLO, BUILT-IN!` を出す（ROM の `PUTCHRS` と `PRINT`） | `CALL &H100` |
| [sum.asm](sum.asm) | 行番号なし（1 行目の `; syntax: builtin`） | `NUM`（`0114h`）の N について 1 + 2 + … + N を求め、`SUM`（`0115h`）に 16 ビットで置く | `POKE &H114,100`、`CALL &H100`、`PRINT PEEK &H115+256*PEEK &H116` |
| [syntax.asm](syntax.asm) | 行番号あり | 内蔵アセンブラの数（`123`、`0FFH`、`1010B`、`'A'`）、左から順の式（`2+3*4` は 20）、`EQU`、`DB`、`DW`、`DS`、文字列（`'IT''S OK'`）を並べ、表の和を求める | `CALL &H100`、`PRINT PEEK &H130` |
| [keys.asm](keys.asm) | 行番号あり | キーを 3 つ待ち、押した文字を 3 行目に出して `BUF` に置く（ROM の `GETCHR`、`KEY2CHR`、`PUTCHR`） | `CALL &H100` を打ち、キーを 3 つ押す |

注釈は英語で書いてあります。本体の TEXT には ASCII と半角カナしか入らないためです。

## 動かし方

VS Code で開いて `F5` を押すと、`g850asm` と同じ規則で組んだバイトを書き込んで動かします。どのテスト（`*.g850test.json`）にも `"assembler": "builtin"` が書いてあるので、テストではソースを本体の TEXT に入れ、本体のアセンブラで組んでから動かします。`F5` でも本体のアセンブラで組むときは、`launch.json` に `"assembler": "builtin"` を書くか、設定 `pcG850.asm.assembler` を `builtin` にします。

```text
g850 run Samples/Assembler/BuiltinAsm/hello.asm --assembler builtin
g850 test Samples/Assembler/BuiltinAsm
g850 asm Samples/Assembler/BuiltinAsm/syntax.asm -l syntax.lst
```

本体では次のように動かします（[マニュアル 10 章](../../../docs/manual/10_ASSEMBLER.md)）。

1. `MON` で `USER01FF` を打って機械語の領域を確保し、`BASIC` で戻る。
2. `TEXT` の `Edit` でソースを打つ（`sum.asm` のように行番号のないファイルは、TEXT の `Sio` の `Load` で受けると番号が付く）。
3. `2ndF` `BASIC` → `A`（Assembler）→ `A`（Asm）でアセンブルする。`complete !` が出たら `CLS`。
4. `BASIC` で RUN モードに戻り、上の表の試し方を打つ。

## テスト

| テスト | 確かめること |
|---|---|
| [hello.g850test.json](hello.g850test.json) | 2 行目の文字、BASIC の `CALL` から |
| [sum.g850test.json](sum.g850test.json) | N = 10、100、255、0 の和、BASIC の `CALL` と `PEEK` |
| [syntax.g850test.json](syntax.g850test.json) | 本体のアセンブラが書いた数、式、文字列、`DS`、`DW` の値、表の和 |
| [keys.g850test.json](keys.g850test.json) | キーを待つこと、`A` `B` `C` と `1` `2` `3` を押したときの画面と `BUF` |

4 本とも、PC-G850V の ROM のエミュレータで、本体のアセンブラが書いたバイトと `g850asm --syntax builtin` のバイトが同じことを確かめました（拡張のテスト「assembles each sample into the bytes g850asm makes」。2026-12-03、実験）。
