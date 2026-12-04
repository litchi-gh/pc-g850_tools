# アプリを作る

<!-- Copied from pc-e500_tools/skills/pc-e500/references/app.md (2026-12-02) and made over for the PC-G850 (Z80). -->

ふつうのアプリ（計算、換算、一覧、記録、ツール）の作り方です。ゲームは [game.md](game.md)。

| テンプレート | 言語 | 入っているもの |
|---|---|---|
| `g850 new 名前 --kind basic` | BASIC | 数当て（`INPUT`、`RND`、`IF`、`GOTO`） |
| `g850 new 名前 --kind routine` | 機械語 + BASIC | `POKE` / `PEEK` で値を受け渡す計算のルーチンと、`CALL &H100` で呼ぶ BASIC |
| `g850 new 名前 --kind text` | 機械語 | ROM の `PRINT` で 1 行出す |

種類は増えることがあるので、`g850 new --help` で確かめます。作るときは、まず画面（24 桁 × 6 行）の案を利用者に見せ、入力の項目、保存するか、件数を確かめます。

## 形

1. **メニュー** → 選ぶ → **入力** → **計算** → **結果** → キーを待つ → メニューへ戻る。`Q` か BREAK で終わる道を必ず作ります。
2. 計算、変換、検査は、画面とキーを使わないサブルーチンに分けます。テストで 1 つずつ呼べます。
3. 入力は必ず検査します: 空、数でない、範囲の外、長すぎる、0 での割り算、件数の上限。**`ON ERROR` がない**ので、エラーで止まる前に `IF` で調べます。

## 画面

- 24 桁 × 6 行。1 行目は題や件数、2〜5 行目は中身、6 行目は案内か入力。
- 一覧は 4〜5 行ずつ出して、キーを待ってから消します。数は右、名前は左にそろえます（`RIGHT$("     "+STR$ N,6)`、`LEFT$(A$+"          ",8)`）。`STR$ 12` は `12`（`.` は付かない）。
- 6 行目で `;` なしの `PRINT` をするとスクロールします。プロンプトに戻ると画面の下が流れるので、結果のあとはキーを待ちます。
- 日本語は半角カナです。

## BASIC の部品

単位を換える例です（`g850 test` で、メニュー、計算、入力、空の入力、終わり方を確かめた）。

```basic
10 CLS:WAIT 0
20 IF INKEY$<>"" THEN 20
30 CLS:PRINT "*** UNIT ***"
40 PRINT "1:CM->INCH"
50 PRINT "2:KG->LB"
60 PRINT "Q:QUIT"
70 K$=INKEY$:IF K$="" THEN 70
80 IF K$="Q" THEN CLS:END
90 K=VAL K$:IF K<1 OR K>2 THEN 70
100 RESTORE 900:FOR I=1 TO K:READ NA$,R:NEXT I
110 GOSUB 200
120 GOTO 30
200 CLS:PRINT NA$
210 V$="":INPUT "VALUE=";V$
220 IF V$="" THEN RETURN
230 V=VAL V$:GOSUB 300
240 PRINT "=";W
250 PRINT "PUSH ANY KEY"
255 IF INKEY$<>"" THEN 255
260 IF INKEY$="" THEN 260
270 RETURN
300 W=V*R:RETURN
900 DATA "CM->INCH",.3937
910 DATA "KG->LB",2.2046
```

- **キーを待つ前に、前のキーが離されるのを待ちます**（20 行、255 行）。`RUN` の ENTER や `INPUT` の ENTER がまだ押されていると、`INKEY$` がそれを拾って次へ進んでしまいます（255 行がないと、結果が出てすぐメニューに戻った）。
- `INPUT` は、ENTER だけだと**前の値のまま**です。先に空にします（210 行）。数は文字で受けて検査してから `VAL` します。`VAL "X"` は 0、`VAL "12A"` は 12 です。
- 名前などの文字列は 2 文字の変数（`NA$`、16 文字まで）か、長さを決めた配列（`DIM NA$(20)*12`）に入れます。`N$` のような 1 文字の変数は 7 文字で切れます（`CM->INCH` が `CM->INC` になった）。
- 表、単価、問題、単位の倍率、メニューの文言は、最後の `DATA` にまとめて `RESTORE 行` と `READ` で読みます（[basic.md](basic.md) の「データは DATA に寄せる」）。
- 配列は始めに `DIM` します。`CLEAR` は始めに 1 回。`FOR`、`WHILE` の中で `DIM`、`CLEAR` をしません。
- ファイル: データファイルは BASIC では作れません。利用者が TEXT モードの `Rfile` の `Init` で先に作ります（説明書に手順を書く。[manual.md](manual.md)）。`OPEN "E:DATA.DAT" FOR OUTPUT AS #2`、`PRINT #2,A$`、`INPUT #2,A$`、`CLOSE #2`。ないファイルは `ERROR 94` で止まります。`PRINT #` で書いた文字列の `,` は `INPUT #` で区切りになるので、書く前に置き換えます。
- 印刷: `LPRINT`（CE-126P など）。シリアル: `OPEN "COM:"`（設定は TEXT の `Sio` → `Format`）。
- 変数 `A`〜`Z` は `RUN` で消えません。始めに値を入れます。

## 機械語の部品

ROM のルーチンだけで作れます。キーは「どのキーか」の番号（キーコード）で返るので、名前は拡張機能の `keycode.inc`（`KEY_1`、`KEY_RETURN`、`KEY_BREAK` など）を使い、文字が要るときは `KEY2CHR`（`BE56h`）で文字のコードに直します。

```asm
; menu: 1 か 2 を押すと文字を出し、BREAK で BASIC に戻る
        INCLUDE "g850.inc"
        INCLUDE "keycode.inc"
        ORG     0100H

START:  LD      HL,TITLE        ; 1 行目に案内
        LD      B,TITLEEND-TITLE
        LD      DE,0100H        ; D = 行 1、E = 桁 0
        CALL    PRINT
KEY:    CALL    GETCHR          ; キーを待つ（A = キーコード）
        CP      KEY_BREAK
        JR      Z,QUIT
        LD      HL,MSG1
        CP      KEY_1
        JR      Z,SHOW
        LD      HL,MSG2
        CP      KEY_2
        JR      NZ,KEY          ; ほかのキーは見ない
SHOW:   LD      B,5
        LD      DE,0300H        ; 行 3
        CALL    PRINT
        JR      KEY
QUIT:   CALL    INKEY           ; キー（BREAK も 51h で返る）が離されるまで待つ
        JR      C,QUIT
        RET

TITLE:  DB      "1/2:SHOW BREAK:END"
TITLEEND:
MSG1:   DB      "ONE  "
MSG2:   DB      "TWO  "
        END
```

| 呼ぶもの | 働き |
|---|---|
| `PRINT`、`PUTCHR`、`PUTCHRS` | 文字列、1 文字、同じ文字の並び（空白 144 個で画面を消せる） |
| `GETCHR` | キーを待つ（A = キーコード） |
| `INKEY` | 押されているキー（待たない）。あればキャリー = 1 |
| `KEY2CHR` | キーコード → 文字のコード |
| `BRKCHK` | BREAK が押されていれば Z = 0（長い計算の途中で見る） |

- `INKEY` で待つときは、始めに `CALL` を打った ENTER が離されるのを待ちます（離さないうちに読むと `KEY_RETURN` を拾った）。
- 自分の変数は、プログラムの後ろの `DB`、`DW`、`DS` に置きます（機械語エリアの中）。
- 掛け算、割り算、10 進の表示は `docs/tools/13_RECIPES.md`、`docs/course/08_NUMBERS.md`。計算はルーチンにして BASIC から `CALL` で呼び、入力と表示は BASIC にする形（テンプレートの `routine`）がいちばん楽です。

## 確かめ方

- `g850 test` に、計算の端の値（0、負、最大、空、桁あふれ）、メニュー、1 つの操作の最初から最後まで、間違った入力、終わり方を入れます（[testing.md](testing.md)）。
- `g850 run … --keys` で一通り操作し、画面の文字を見ます。メニューの後の `INPUT` に答えるときは、数字も `--keys 1,1,0,ENTER` のようにキーで押します（`--type` は `--keys` より前に打たれる）。
- 保存するものは、保存 → `Q` → もう一度 `RUN` → 読み込みまでを、エミュレータの画面のあるアプリで試します（データファイルは TEXT モードで作ってから）。
- PC-G850S の ROM などでも動くかを `--rom G850S` で見ます。
