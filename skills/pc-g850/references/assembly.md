# 機械語（Z80、g850asm）

<!-- Copied from pc-e500_tools/skills/pc-e500/references/assembly.md (2026-12-01, updated 2026-12-02) and made over for the PC-G850 (Z80). -->

## 形

```asm
; hello: 3 行目に文字を出して BASIC に戻る
        INCLUDE "g850.inc"      ; ROM の呼び出し口の名前
        ORG     0100H           ; 機械語エリアの始め

START:  LD      HL,MSG          ; 文字列
        LD      B,MSGEND-MSG    ; 文字数
        LD      D,3             ; 行（0〜5）
        LD      E,0             ; 桁（0〜23）
        CALL    PRINT           ; BFF1h
        RET
MSG:    DB      "HELLO, G850!"
MSGEND:
        END
```

- 1 行は「ラベル: 命令 オペランド ; コメント」。ラベルには `:` を付けます。命令、レジスタ、名前の大文字と小文字は区別しません。
- 疑似命令は `ORG`、`EQU`、`DB`（`DEFB`、`DEFM`）、`DW`（`DEFW`）、`DS`（`DEFS`）、`ALIGN`、`INCLUDE`、`INCBIN`、`ASSERT`、`END`。マクロと条件アセンブル（`IF` など）はありません。
- 数: `0100H`、`0BE62H`（文字で始まる 16 進は前に `0`）、`$BE62`、`&BE62`、`0xBE62`、`0b1010`。`$` だけは今の行の番地。
- 始める番地は `END` に書いた番地、`START`、`MAIN`、先頭の順に決まります（`g850 run`、`g850 bin`、F5 で同じ）。
- `INCLUDE` と `INCBIN` は、ソースの隣、`-I` の場所、拡張機能の `inc` の順に探します。

## アセンブル

```text
g850 asm prog.asm -l prog.lst -s prog.sym       # prog.bin（g850asm と同じ）
g850 asm prog.asm -f hex                        # prog.ihx（Intel HEX）
g850asm prog.asm -I <拡張機能の inc>            # g850asm で screen.inc などを使うとき
```

リストの最後が `C9`（`RET`）になっているかを見ます。`RET` を忘れると暴走します。命令の形とフラグは `g850 help LD DJNZ` で確かめます。

## 本体の内蔵アセンブラの書式

本体の TEXT に入れて内蔵アセンブラ（`2ndF` `BASIC` → `A` → `A`）で組むソースは、書式が違います。**本体で組むと頼まれたときだけ**この書式で書き、ほかは上の `g850asm` の書式で書きます。

```asm
10 ORG 0100H
20START: LD B,10
30 XOR A
40LOOP: ADD A,B
50 DJNZ LOOP
60 LD (RESULT),A
70 RET
80RESULT: DB 0
90 END
```

- 全部の行に行番号（1〜65279、増えていく）。ラベルは行番号のすぐ後ろ、命令は行番号の後ろに空白。行番号を書かないときは 1 行目に `; syntax: builtin`。
- ラベルは 6 文字まで（`A`〜`Z`、`0`〜`9`、`@ ? [ ] _`）。`EQU` の行は `:` なし（`10LEN EQU 3`）。
- 数は `123`、`0FFH`、`1010B`、`'A'`、`'AB'`。式は `+ - * /` を左から順（`2+3*4` は 20）、括弧と `$` は使えない。文字列は `DB 'ABC'`（`'` は `''`）。
- 疑似命令は `ORG`、`EQU`、`DB`/`DEFB`/`DM`/`DEFM`、`DW`/`DEFW`、`DS`/`DEFS`、`END` だけ。`INCLUDE` がないので `g850.inc` の名前は使えない（`EQU` で書く）。`END` にアドレスを書かない。`ORG` で戻らない。`EQU`、`ORG`、`DS` に後ろのラベルを書かない。
- 公表されていない命令（`IXH`、`SLL` など）は使えない。`ADD`、`ADC`、`SBC` は 2 つ、`SUB`、`AND`、`XOR`、`OR`、`CP` は 1 つのオペランド。注釈は ASCII だけ。

```text
g850 asm prog.asm -l prog.lst                  # 書式はソースから決まる（--syntax builtin で決めてもよい）。本体と同じバイト
g850 run prog.asm --assembler builtin          # 本体のアセンブラで組んでから動かす。本体のエラーは行番号とソースの行で出る
g850 test .                                    # テストのファイルに "assembler": "builtin" を書くと本体で組む
```

`ASM080`（本体が断る書き方）、`ASM081`（警告。後ろのラベルを `EQU` などに書いた）、`ASM082`（行番号）を直してから動かします。例は `Samples/Assembler/BuiltinAsm`、詳しくは `docs/tools/33_BUILTIN_ASM.md`。

## SDCC の sdasz80 の書式

**利用者が sdasz80（SDCC）で書くと決めているときか、既にある `.s` を直すときだけ**この書式で書きます。ファイルは `.s`。`F5`、`g850 run`、`g850 test` は、利用者が入れた SDCC の `sdasz80` と `sdldz80` で組みます（SDCC がないと `g850 test` は飛ばす）。

```asm
	.module	sum
	.include "g850_sdas.inc"	; ROM の名前（拡張の inc/sdas）
	.area	_CODE			; 0100h から
start::
	ld	hl,#table		; すぐ値には #
	ld	b,#3
	xor	a
1$:	add	a,(hl)
	inc	hl
	djnz	1$			; 飛び先には # を付けない
	ld	(total),a
	ret
	.area	_DATA			; _CODE の後ろに続く
table:	.db	1, 2, 3
total:	.db	0
```

- すぐ値は `#`（`ld a,#5`。`ld a,5` は間違い）。`jp`、`call`、`jr`、`djnz` の飛び先には付けない。インデックスは `2(ix)` か `(ix+2)`。
- 数は `0x1F`、`0h1F`、`0b101`、`'A`。`1FH` と `$1F` は使えない。`<x`、`>x` で下と上のバイト。式の優先順位は C と同じ。
- 名前は大文字と小文字を区別する。ROM の名前は大文字（`PRINT`、`PUTCHR`）。`1$:` は次のラベルまでで使い回せるラベル。
- 文字列は `.ascii "…"`（`.db "AB"` は 1 バイトだけ）。`.end` はない。隠し命令は `.allow_undocumented` の後だけ。

```text
g850 lint prog.s                               # 拡張の中のアセンブラで調べる（SDCC は要らない）
g850 run prog.s --memory total:1               # sdasz80 と sdldz80 で組んで動かす（--sdcc で SDCC の bin を指定できる）
```

例は `Samples/Assembler/Sdas`、詳しくは `docs/tools/34_SDAS.md`。

## レジスタ

| 名前 | 幅 | 使い方 |
|---|---|---|
| `A` | 8 | 計算の中心。`ADD`、`SUB`、`AND`、`CP` などの左は A だけ |
| `B` `C` `D` `E` `H` `L` | 8 | 組で `BC` `DE` `HL`（16）。`B` は `DJNZ` の回数、`HL` は 16 ビットの計算とメモリの指し先 |
| `IX` `IY` | 16 | `(IX+d)` で表を引く（d は −128〜127）。遅いので繰り返しの中では `HL` を使う |
| `SP` | 16 | スタック。BASIC の `CALL` から入ると `7FF8h` 付近で、下に使えるのはおよそ 170 バイト |
| `F` | 8 | フラグ。`CY`（キャリー）、`Z`、`S`、`PV` |
| `AF'` `BC'` `DE'` `HL'` | − | 裏のレジスタ。`EX AF,AF'`、`EXX` で入れ替える |

BASIC の `CALL` から入ったときは、AF、BC、DE、HL、IX、IY、裏のレジスタは壊してよいです（`docs/analysis/11_MACHINE_CODE.md` §11.5）。**SP は入ったときと同じ値で `RET`** します。ROM の頁（ポート `69h`）を変えたら、戻る前に入ったときの頁に戻します。

## よく使う形

```asm
; B 回くり返す（B = 0 だと 256 回）
        LD      B,10
LOOP:   …
        DJNZ    LOOP

; 比べる（A と n）。CY = 1: A < n、Z = 1: 等しい
        CP      n
        JR      C,LESS
        JR      Z,SAME

; メモリを写す（HL から DE へ BC バイト）
        LD      HL,SRC
        LD      DE,DST
        LD      BC,LEN
        LDIR

; 16 ビットの足し算と引き算（引き算は先に CY を 0 に）
        LD      HL,(NUMA)
        LD      DE,(NUMB)
        ADD     HL,DE
        OR      A               ; CY = 0
        SBC     HL,DE

; 表を引く（A 番目の 1 バイト）
        LD      HL,TABLE
        LD      E,A
        LD      D,0
        ADD     HL,DE
        LD      A,(HL)
```

掛け算、割り算、10 進の表示などの短いルーチンは `docs/tools/13_RECIPES.md` と `docs/course/08_NUMBERS.md` にあります。

## 機械語の決まり

| 項目 | 決まり |
|---|---|
| 置く所 | `0100h` から。モニタの `USER` で確保した所まで（終わり + 1 は `7FFEh`〜`7FFFh`、下位が先） |
| 確保 | RUN モードで `MON`、`USER03FF`（`0100h`〜`03FFh`）、`BASIC` で戻る。オールリセットまで残る |
| 呼ぶ | RUN モードで `CALL &H100`（直接打つときは `:` でほかの文とつながず、1 行に `CALL` だけ）。モニタなら `G0100` |
| 戻る | `RET` |
| 割り込み | BASIC の `CALL` から入ったときは止まっている。戻るときも止めておく |
| 値の受け渡し | `CALL` には引数も戻り値もない。機械語エリアの決まった番地に `POKE` で置き、`PEEK` で読む |
| 触らない所 | `0000h`〜`00FFh`（特に `0038h` を壊すと次のキー待ちで暴走する）、`[7FFEh]` から上（ファイル、BASIC、変数）、`7700h`〜`7FFFh`（ROM のワーク、スタック） |

## よく使う ROM のルーチン（g850.inc の名前）

| 名前 | 番地 | 渡す | 働き |
|---|---|---|---|
| `PRINT` | `BFF1h` | HL = 文字列、B = 文字数、D = 行、E = 桁 | 文字列を表示。AF、BC、DE、HL が壊れる（IX、IY は残る） |
| `PUTCHR` | `BE62h` | A = 文字、D = 行、E = 桁 | 1 文字表示。AF、BC、HL が壊れる |
| `PUTCHRS` | `BFEEh` | A = 文字、B = 個数、D、E | 同じ文字を並べる（空白 144 個で画面を消せる） |
| `WRPSTR` | `BFD0h` | HL = データ、B = バイト数、D = 行、E = 桁 | 点の並び（1 バイト = 縦 8 ドット、ビット 0 が上）を E × 6 ドット目から書く |
| `INKEY` | `BE53h` | − | 押されているキー（待たない）。あればキャリー = 1、A = キーコード |
| `GETCHR` | `BCFDh` | − | キーを待って A = キーコード |
| `BRKCHK` | `BFB5h` | − | BREAK が押されていれば Z = 0 |

キーコードは「どのキーか」の番号で、文字のコードではありません（`A` は `09h`、`SPACE` は `1Eh`、`BREAK` は `51h`）。表は `docs/analysis/06_KEYBOARD.md` §6.6 にあります。

ほかのルーチン、壊すレジスタ、ワークエリアの名前は `g850 help 名前`（拡張機能ではホバー）と `docs/analysis/09_ROM_ENTRIES.md`、`docs/analysis/17_ROM_ROUTINES.md` にあります。

## BASIC から呼ぶルーチン

テンプレートの `routine` の形です。機械語の先頭で受け渡しの場所を飛び越し、決まった番地に置きます。

```asm
        ORG     0100H
        JR      START
NUMA:   DW      0               ; 0102h
NUMB:   DW      0               ; 0104h
RESULT: DW      0,0             ; 0106h
START:  …
        RET
```

```basic
20 IF PEEK &H7FFE+256*PEEK &H7FFF<&H200 THEN PRINT "USER?":END
50 POKE &H102,A-256*INT (A/256),INT (A/256)
70 CALL &H100
80 PRINT PEEK &H106+256*PEEK &H107+65536*PEEK &H108+16777216*PEEK &H109
```

20 行は、機械語エリアが確保されているかを調べます。

## ハードウェア

液晶はポート `40h` / `41h`、キーは `10h`〜`12h`、`1Fh`、ブザーは `18h`。直接書くときの決まりは [hardware.md](hardware.md)、ゲーム用の部品（`screen.inc`、`sprite.inc`、`pad.inc`）は [game.md](game.md) にあります。エミュレータは、実機と同じ 1 秒 8,000,000 サイクルです。
