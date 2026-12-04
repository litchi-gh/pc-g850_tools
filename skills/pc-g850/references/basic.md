# BASIC

<!-- Copied from pc-e500_tools/skills/pc-e500/references/basic.md (2026-12-01, updated 2026-12-02) and made over for the PC-G850 (Z80). -->

命令と関数の書き方は、`g850 help 命令`（拡張機能ではホバーと補完）、pc-g850_tools の `docs/manual/13_BASIC_COMMANDS.md`、`docs/manual/12_BASIC_FUNCTIONS.md` で確かめてから使います。ほかの BASIC と似ていても、引数の順や範囲が違います。エラーの番号は `docs/manual/15_CODES_ERRORS.md` にあります。

## 決まり

- すべての行に行番号。文字は英数字、記号、半角カナだけ（漢字は使えません）。
- RUN モードで直接打つ行は、`:` で文を続けられません（最初の文を実行してから `ERROR 10`）。プログラムの中なら続けられます。
- `PEEK 番地`、`POKE 番地,バイト,…`、`CALL 番地`（機械語は `RET` で戻る）。

## 画面とキー

- 画面は 24 桁 × 6 行。`LOCATE 桁,行` は桁 0〜23、行 0〜5。ドットは 144 × 48（左上が 0,0）。
- `PRINT` の数は、正の数の前に空白が付かず、後ろに `.` が付きます（`PRINT "N=";10` は `N=10.`）。`PRINT 10` だけだと右に寄ります。
- 画面の最後の行で `;` なしの `PRINT` をするとスクロールします。最後の行では `PRINT …;` と `;` で終えます。
- `INPUT "プロンプト";変数`。何も打たずに `ENTER` を押すと、変数は前の値のままです（先に空にする）。`INPUT` は RUN モードで直接は打てません（`ERROR 12`）。
- `INKEY$` は待ちません。キーを待つ: `10 K$=INKEY$:IF K$="" THEN 10`。
- `WAIT` は `PRINT` の後に止まる時間（1/64 秒単位）。
- 止まった画面を見せて終わるなら、最後にキーを待ちます（終わるとプロンプト `>` が出る）。

## 数と文字列

- 数は 10 桁（BCD）。`9.999999999E+99` まで。整数型はありません。比較の結果は真 −1、偽 0。
- 16 進は `&HFF`。`VAL("&H30")` で 16 進の文字列を数にできます。
- 文字列の変数に入るのは、`A$`〜`Z$`（固定変数）で 7 文字、2 文字の名前（`AB$`）で 16 文字まで。長い文字列は `DIM A$(0)*40` のように長さを決めた配列にします（長さは 1〜255、省くと 16）。超えた分はエラーにならずに切り捨てられます。
- `A` と `A$` は同じ場所です。数を入れた後に `A$` として読むと `ERROR 91`。
- 変数の名前は先頭 2 文字だけが区別されます（`ABC` と `ABD` は同じ `AB`）。命令の名前は使えません。
- **`RUN` は `A`〜`Z` を消しません**（2 文字の変数と配列は消える）。始めに値を入れます。
- `RND 式`: 1 以上なら 1〜式の整数、1 未満なら 0〜1 の小数。`RANDOMIZE` で並びを変えます。

## 流れ

```basic
10 FOR I=1 TO 10
20 IF I=5 THEN 40
30 PRINT I;
40 NEXT I
50 GOSUB *SUB1
60 END
100 *SUB1:PRINT "HI"
110 RETURN
```

- `IF 条件 THEN 文 ELSE 文`（1 行）。`THEN` の後に行番号も書けます。`THEN` や `ELSE` のすぐ後で代入するときは `LET` を付けます。
- 値で分ける: `ON N GOSUB 行,行`。
- `FOR` の入れ子は 5 段まで（エミュレータ）。途中で `GOTO` で外へ出ません。
- **`ON ERROR` はありません。** 書くとエラーにならずに何もしません。エラーになりそうなこと（0 で割る、ないファイル、範囲の外）は、先に `IF` で調べます。

### 構造化の命令

PC-G850 系の ROM（PC-G850V と PC-G850S の ROM で確かめた）には、`WHILE`〜`WEND`、`REPEAT`〜`UNTIL`、`SWITCH`〜`CASE`〜`DEFAULT`〜`ENDSWITCH`、複数行の `IF`〜`ELSE`〜`ENDIF` があります。PC-G815、PC-E200 / E220 の ROM では `ERROR 10` になるので、それらの機種でも動かしたいと頼まれたときは使いません。

```basic
10 I=0
20 WHILE I<3
30 I=I+1
40 WEND
50 IF I=3 THEN
60 PRINT "OK";I
70 ELSE
80 PRINT "NG"
90 ENDIF
100 SWITCH I
110 CASE 3:PRINT "THREE"
120 DEFAULT:PRINT "OTHER"
130 ENDSWITCH
140 REPEAT:I=I-1:UNTIL I=0
```

- `IF`、`ELSE`、`ENDIF`、`SWITCH`、`CASE`、`DEFAULT`、`ENDSWITCH` は行番号のすぐ後に書きます。`THEN` の後に文を続けると、1 行の `IF` になります。
- `SWITCH` の後は変数（数でも文字列でもよい）。
- くり返しの中で `CLEAR`、`DIM`、`ERASE` は使えません。
- 対がないと `ERROR 61`〜`64`。`g850 lint` でも調べられます。

## 絵と音

```basic
10 CLS
20 LINE (0,0)-(143,47),S,B
30 GCURSOR (60,23):GPRINT "3C42A581A5423C00"
40 PSET (10,10)
50 BEEP 1,127,440
```

- `LINE (x1,y1)-(x2,y2),S|R|X,模様,B|BF`（`S` 点ける、`R` 消す、`X` 反転、`B` 枠、`BF` 塗る）。省けるものは省けます。
- `GCURSOR (x,y)` の Y は 8 ドットの列のいちばん下の点。`GPRINT "16進"` の 2 桁が縦 8 ドットの 1 列で、上の点が 1、下の点が 128。
- `POINT (x,y)` で点いているかを読めます。
- `BEEP 回数,高さ,長さ`: 高さは 0〜255 で、大きいほど低い音。周波数 = 1,300,000 ÷ (166 + 22 × 高さ)、長さは波の数（ラ 440 Hz は高さ 127、長さ 440 で 1 秒）。本体にスピーカーはなく、11 ピンに付けます。

## データは DATA に寄せる

キャラクタの絵、面、表、単価、問題と答え、文言、音の高さと長さは、**プログラムの最後の `DATA` にまとめます**。絵や数を変えるときに `DATA` だけを直せばよく、命令の行は変えなくて済みます。

```basic
10 CLEAR:CLS:WAIT 0
20 RESTORE 900:READ N:DIM C$(N)*16
30 FOR I=1 TO N:READ C$(I):NEXT I
40 RESTORE 950:READ M:DIM P(M),T(M)
50 FOR I=1 TO M:READ P(I),T(I):NEXT I
60 GCURSOR (60,15):GPRINT C$(1)
70 FOR I=1 TO M:BEEP 1,P(I),T(I):NEXT I
80 END
900 REM --- PICTURES: FACE, ROCK ---
910 DATA 2
920 DATA "3C42A581A5423C00"
930 DATA "187E7EFFFF7E7E18"
950 REM --- TUNE: PITCH,LENGTH ---
960 DATA 3
970 DATA 127,220,105,262,60,440
```

- **先頭に件数**を書いて `DIM` と `FOR` に使います。件数と中身が合わないと `READ` でエラーになります。
- 種類ごとに行番号の区切りを変え（900 = 絵、950 = 音など）、`REM` で中身と並び順を書きます。読む前に `RESTORE 行` で、その種類の先頭に合わせます。
- 絵は `GPRINT` の 16 進の文字列。`DIM C$(N)*文字数` は、いちばん長い絵の文字数（幅 × 2）にします（7 文字や 16 文字を超えると切り捨てられる）。
- `READ` は始めに 1 回で配列に読みます。**動いている間に `READ` しません。**
- 値は定数だけ。`,` や前後の空白を含む文字列は `"` で囲みます。
- `END` を置いて、サブルーチンや `DATA` へ流れ込まないようにします。

## ファイル

本体の RAM ディスクのデータファイルは、**BASIC では作れません**。利用者が先に TEXT モードの `Rfile` の `Init` で大きさを決めて作ります（`docs/manual/06_TEXT_MODE.md` §6.8）。

```basic
10 OPEN "E:DATA.DAT" FOR OUTPUT AS #2
20 PRINT #2,A$
30 CLOSE #2
```

- ファイル番号は 2 か 3（同時に 2 つまで）。1 はシリアル（`OPEN "COM:"`）。
- `OUTPUT` は前の中身を消す、`APPEND` は終わりに足す、`INPUT` で読む。ないファイルは `ERROR 94`。
- `PRINT #` で書いた値は、`INPUT #` で `,` や改行で区切って読まれます。文字列に `,` を入れないようにします。
- プログラムは `SAVE "名前"` / `LOAD "名前"`（拡張子 `.BAS` が付く）。

## 機械語を呼ぶ

機械語は先に機械語エリア（`0100h` から、モニタの `USER` で確保）に入れておき、`CALL &H100` で呼びます。値は決まった番地に `POKE` で置いて、`PEEK` で読みます（[assembly.md](assembly.md) の「BASIC から呼ぶルーチン」）。機械語エリアが確保されているかは `PEEK &H7FFE+256*PEEK &H7FFF` で分かります（エリアの終わり + 1）。

機械語を BASIC のプログラムに持たせるときは、バイトを `DATA` に書いて `READ` と `POKE` で入れ、全部の和を比べて打ち間違いを見つけます（`docs/course/15_BASIC_LINK.md`、`docs/tools/11_TRANSFER.md` §11.3）。確保と呼ぶ行は `g850 bin prog.asm` が出します。

## テンプレート `basic` の形

```basic
10 REM *** GUESS THE NUMBER ***
20 RANDOMIZE
30 N=RND 99:T=0
40 CLS:PRINT "GUESS 1-99"
50 INPUT "NUMBER?";G
60 T=T+1
70 IF G<N THEN PRINT "TOO SMALL":GOTO 50
80 IF G>N THEN PRINT "TOO BIG":GOTO 50
90 PRINT "RIGHT! TRIES";T
100 BEEP 2
110 END
```

## 速くする

速さの目安は SKILL.md の「最初に決める」の表の下にあります（エミュレータで測った値）。

- 文字列をまとめて 1 回で `PRINT` する（24 文字の `PRINT` は 1 文字の `PRINT` 2 回分くらい）。
- `CLS` は 23 ms かかるので、変わった所だけを `LOCATE` で書き直す。
- `SIN` などの関数は重い（30 ms）。表にして `DATA` から読む。
- 画面全体の `LINE …,BF` は 2 秒を超える。絵は `GPRINT` で描く。
- 重い所だけ機械語にする。
