# 4. 比較、分岐、ループ

この回は、値を比べて、その結果で次に実行する所を変える方法を扱います。比べる `CP`、飛ぶ `JP` と `JR`、回数を数えて繰り返す `DJNZ` を使い、BASIC の IF、FOR、WHILE にあたる形を機械語で書きます。256 回を超える繰り返しのための、16 ビットの回数の数え方も覚えます。

[目次へ戻る](README.md)

## この回でできるようになること

- `CP` で 2 つの数を比べ、Z と C で「等しい」「小さい」「大きい」を見分けられる
- `JP` と `JR` を条件つきで使い分けられる
- `DJNZ` で決まった回数だけ繰り返せる
- BC を使って 256 回を超える回数を繰り返せる
- IF、IF〜ELSE、FOR、WHILE を機械語の型で書ける

## 4.1 CP で比べる

`CP n`（または `CP r`）は、A − n を計算して**フラグだけ**を変え、A はそのまま残す命令です。引き算の答えは捨てて、「引いたらどうなったか」だけを見ます。

符号なし（0〜255）で比べたときのフラグは次のとおりです。

| A と n の関係 | Z | C | 調べる条件 |
|---|---|---|---|
| A = n | 1 | 0 | `Z` |
| A ≠ n | 0 | − | `NZ` |
| A < n | 0 | 1 | `C` |
| A ≥ n | − | 0 | `NC` |
| A > n | 0 | 0 | `Z` でも `C` でもない（2 回調べる） |
| A ≤ n | − | − | `Z` か `C` |

「A > n」は 1 つの条件では調べられません。`Z` で等しいときを先に除くか、比べる向きを入れ替えます（`CP n+1` で「A ≥ n+1」にする、など）。

符号付き（−128〜127）で比べるときは、S と P/V を組み合わせます。やり方は [Z80 の書き方](../analysis/16_Z80_PROGRAMMING.md) §16.1 にあります。この講座では符号なしで比べます。

## 4.2 JP と JR

**飛ぶ**命令は、次に実行する番地（PC）を変えます。条件を付けると、フラグがその条件に合うときだけ飛び、合わなければ次の行へ進みます。

| 条件 | 飛ぶとき | `JP` | `JR` |
|---|---|---|---|
| なし | いつも | `JP 番地` | `JR 番地` |
| `Z` | Z = 1（0 だった、等しい） | ○ | ○ |
| `NZ` | Z = 0 | ○ | ○ |
| `C` | C = 1（桁上がり、小さい） | ○ | ○ |
| `NC` | C = 0 | ○ | ○ |
| `PE`、`PO` | P/V = 1、0 | ○ | − |
| `M`、`P` | S = 1（負）、0 | ○ | − |

条件は `JP Z,LOOP` のように、命令の後ろに `,` の前で書きます。

| | `JP` | `JR` |
|---|---|---|
| 長さ | 3 バイト（番地をそのまま持つ） | 2 バイト（今の所からの距離を持つ） |
| 届く範囲 | どこへでも | 次の命令から −128〜+127 バイト |
| 条件 | 8 種類 | `Z` `NZ` `C` `NC` だけ |
| 速さ | 飛んでも飛ばなくても同じ | 飛ばないときは速く、飛ぶときは少し遅い |

ふだんは短い `JR` を使い、`Relative jump out of range` のエラーが出たら `JP` に変えます。`JR PE,…` のように `JR` で使えない条件を書くと、`Invalid condition: PE` になります。ステート数（時間）は [Z80 の命令](../analysis/14_Z80_INSTRUCTIONS.md) §14.9 にあります。

## 4.3 例 4-1: 比べて < = > を出す（IF〜ELSE）

B と C を比べて、`25<3A` のように記号をはさんで出します。比べて出す部分を `CMPOUT` という名前のサブルーチンにして、3 回呼んでいます（自分で作るサブルーチンのくわしいことは 6 回で扱います）。

```asm
; 04-1: 2 つの数を比べて、< = > のどれかをはさんで出す

        ORG     0100H

START:  LD      B,25H           ; 左の数
        LD      C,3AH           ; 右の数
        LD      DE,0200H
        CALL    CMPOUT          ; 2 行目: 25<3A
        LD      B,77H
        LD      C,77H
        LD      DE,0300H
        CALL    CMPOUT          ; 3 行目: 77=77
        LD      B,0C0H
        LD      C,40H
        LD      DE,0400H
        CALL    CMPOUT          ; 4 行目: C0>40
        RET

; B と C を「B 記号 C」の形で出す
CMPOUT: LD      A,B
        CALL    PUTHEX
        LD      A,B
        CP      C               ; A - C を計算してフラグだけ変える
        JR      Z,EQUAL         ; Z = 1 なら等しい
        JR      C,LESS          ; C = 1 なら A < C
        LD      A,'>'           ; どちらでもなければ A > C
        JR      SHOW
EQUAL:  LD      A,'='
        JR      SHOW
LESS:   LD      A,'<'
SHOW:   CALL    PUTC
        LD      A,C
        CALL    PUTHEX
        RET

        INCLUDE "show.asm"      ; 表示の道具
        END
```

エミュレータでの結果です（実験）。

```text
CALL &H100
>
25<3A
77=77
C0>40
```

`CMPOUT` の中の分岐を図にすると、次のようになります。

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  A["CP C<br>A − C でフラグだけ変える"] --> B{"Z = 1?"}
  B -- "はい" --> E["'='"]
  B -- "いいえ" --> C{"C = 1?"}
  C -- "はい" --> L["'<'"]
  C -- "いいえ" --> G["'>'"]
  E --> S["SHOW: 記号を出す"]
  L --> S
  G --> S
```

`JR Z,EQUAL` で等しいときを先に除いたので、残りは C だけで「小さい」と「大きい」に分けられます。どの道も最後に `SHOW` に集まるように、`'>'` の後ろに `JR SHOW` を置いています。これを忘れると、`'>'` を入れたあと `EQUAL:` の行へ流れ込み、いつも `'<'` になってしまいます。

## 4.4 DJNZ で決まった回数だけ繰り返す（FOR）

`DJNZ 番地` は「B を 1 減らし、0 でなければ飛ぶ」を 1 命令でします。B に回数を入れておけば、その回数だけ繰り返せます。フラグは変えません。

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  A["LD B,回数"] --> L["LOOP: 繰り返す処理"]
  L --> D["DJNZ LOOP<br>B = B − 1"]
  D -- "B ≠ 0" --> L
  D -- "B = 0" --> E["次へ"]
```

| 書き方 | BASIC の形 | 気をつけること |
|---|---|---|
| `LD B,n` / `LOOP:` … / `DJNZ LOOP` | `FOR I=1 TO n` … `NEXT` | B は中で壊さない。届く範囲は `JR` と同じ |
| B = 0 で始める | − | 0 − 1 = 255 になるので、256 回繰り返す |

### 例 4-2: 0〜9 を出す

```asm
; 04-2: DJNZ で 10 回くり返し、0〜9 を出す（FOR の形）

        ORG     0100H

START:  LD      DE,0200H        ; 2 行 0 桁から
        LD      C,'0'           ; 出す文字
        LD      B,10            ; くり返す回数
LOOP:   LD      A,C
        CALL    PUTC            ; PUTC は BC を守る
        INC     C               ; 次の文字
        DJNZ    LOOP            ; B を 1 減らし、0 でなければ LOOP へ
        RET

        INCLUDE "show.asm"      ; 表示の道具
        END
```

```text
CALL &H100
>
0123456789
```

10 回繰り返しました（実験）。`PUTC` は BC を変えないので、回数の B と、出す文字の C をそのまま使えます。ROM の `PUTCHR` を直接呼ぶと B と C が壊れて、回数が狂います（2 回の表、7 回）。

## 4.5 条件を先に調べる繰り返し（WHILE）

「〜の間繰り返す」は、繰り返しの頭で条件を調べ、合わなくなったら後ろへ抜けます。

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  W{"WHILE: 条件を調べる"} -- "合わない" --> E["WEND: 次へ"]
  W -- "合う" --> B["繰り返す処理"]
  B --> J["JR WHILE"]
  J --> W
```

### 例 4-3: 和が 100 以上になるまで足す

1 + 2 + 3 + … を、和が 100 未満の間だけ足し続けます。和は 16 ビットの HL、足した数は B に置きます。

```asm
; 04-3: 1 + 2 + 3 + … を、和が 100 以上になるまで足す（WHILE の形）

        ORG     0100H

START:  LD      HL,0            ; 和
        LD      B,0             ; いくつまで足したか
WHILE:  LD      A,H             ; 和 < 100 の間くり返す
        OR      A               ; H が 0 でなければ 256 以上
        JR      NZ,WEND
        LD      A,L
        CP      100
        JR      NC,WEND         ; L >= 100 なら終わり
        INC     B               ; 次の数
        LD      E,B
        LD      D,0             ; DE = B
        ADD     HL,DE           ; 和に足す
        JR      WHILE
WEND:   LD      DE,0200H
        LD      A,B
        CALL    PUTHEX          ; いくつまで足したか
        INC     E               ; 1 桁あける
        CALL    PUTHL           ; 和
        RET

        INCLUDE "show.asm"      ; 表示の道具
        END
```

```text
CALL &H100
>
0E 0069
```

14（`0Eh`）まで足して、和は 105（`0069h`）でした（実験）。

16 ビットの HL を 100 と比べる `CP` はないので、2 つに分けています。

1. `LD A,H` と `OR A` で H が 0 かを調べる。`OR A` は A を変えずに、A が 0 なら Z = 1 にする（3 回の §3.9）。H が 0 でなければ 256 以上なので終わり。
2. H が 0 なら、L を `CP 100` で比べる。

`ADD HL,DE` に B を足すために、`LD E,B` と `LD D,0` で DE を作っています（`ADD HL,B` という命令はありません）。

## 4.6 256 回を超える繰り返し

`DJNZ` は 256 回までです。それより多いときは BC に回数を入れ、16 ビットの `DEC BC` で減らします。ところが 3 回で見たとおり、16 ビットの `DEC` はフラグを変えないので、そのあと `JR NZ` は使えません。そこで、B と C を `OR` で重ねて、両方 0 かを調べます。

```asm
        DEC     BC              ; フラグは変わらない
        LD      A,B
        OR      C               ; B と C のどちらかが 0 でなければ Z = 0
        JR      NZ,LOOP
```

`OR C` は A と C のビットごとの「または」で、結果が 0 になるのは B と C がどちらも 0 のときだけです。A は壊れるので、繰り返しの中で A を使っているときは気をつけます。

### 例 4-4: 1000 回繰り返す

```asm
; 04-4: BC で 1000 回くり返す（16 ビットの回数）

        ORG     0100H

START:  LD      HL,0
        LD      DE,7
        LD      BC,1000         ; 回数
LOOP:   ADD     HL,DE           ; HL = HL + 7
        DEC     BC              ; 16 ビットの DEC はフラグを変えない
        LD      A,B
        OR      C               ; B と C がどちらも 0 なら Z = 1
        JR      NZ,LOOP
        LD      DE,0200H
        CALL    PUTHL           ; 7 × 1000 = 7000（1B58h）
        RET

        INCLUDE "show.asm"      ; 表示の道具
        END
```

```text
CALL &H100
>
1B58
```

7 × 1000 = 7000（`1B58h`）で、1000 回まわったことが分かります（実験）。この形で 1〜65535 回繰り返せます。BC = 0 で始めると、1 回目の `DEC BC` で `FFFFh` になって 65536 回まわります。

## 4.7 BASIC の形と機械語の型

| BASIC | 機械語の型 |
|---|---|
| `IF A=5 THEN …` | `CP 5` / `JR NZ,SKIP` / … / `SKIP:` |
| `IF A<5 THEN … ELSE …` | `CP 5` / `JR NC,ELSE` / …（THEN）/ `JR ENDIF` / `ELSE:` …（ELSE）/ `ENDIF:` |
| `FOR I=1 TO N` … `NEXT` | `LD B,N` / `LOOP:` … / `DJNZ LOOP` |
| 回数が 256 を超える FOR | `LD BC,N` / `LOOP:` … / `DEC BC` / `LD A,B` / `OR C` / `JR NZ,LOOP` |
| `WHILE 条件` … `WEND` | `WHILE:` 条件 / `JR 合わない,WEND` / … / `JR WHILE` / `WEND:` |
| 1 回はやってから調べる（REPEAT〜UNTIL） | `LOOP:` … / 条件 / `JR 合わない,LOOP` |
| `GOTO` | `JP 番地`、`JR 番地` |

IF の型では、「THEN の中身を飛ばす」ために**条件を逆にして**飛ぶことに気をつけます。`IF A=5` なら `JR NZ` で飛ばします。

ほかの型（16 ビットの比べ方、ジャンプテーブルなど）は [Z80 の書き方](../analysis/16_Z80_PROGRAMMING.md) §16.1、§16.2、§16.4 にあります。

## 4.8 よくある間違い

| 起きたこと | 原因 | 直し方 |
|---|---|---|
| `Relative jump out of range (…)` | `JR` や `DJNZ` の行き先が遠い | `JP` にする。`DJNZ` なら `DEC B` と `JP NZ` |
| `Invalid condition: PE` | `JR` に使えない条件 | `JP PE,…` |
| 繰り返しが終わらない、回数が狂う | 中で呼んだルーチンが B を壊した（ROM の `PUTCHR` など） | `PUTC` のように B を守るものを使う。または `PUSH BC`（6 回） |
| 256 回まわった | B = 0 で `DJNZ` を始めた | 回数が 0 のときは先に調べて飛ばす |
| `DEC BC` のあと `JR NZ` が止まらない | 16 ビットの `DEC` はフラグを変えない | `LD A,B` / `OR C` / `JR NZ` |
| IF の中身がいつも実行される、されない | 条件を逆にし忘れた | THEN を飛ばすのは「合わないとき」 |
| ELSE の後の処理まで実行された | THEN の最後の `JR ENDIF` を忘れた | どの道も同じ所に集める |
| 「A > n」のつもりが等しいときも飛ぶ | `NC` は「A ≥ n」 | 先に `JR Z` で除く |

## 4.9 練習問題

1. `DJNZ` を使って、2 行目に `A` から `X` までの 24 文字を出してください。
2. B と C の差（大きい方 − 小さい方）を出すサブルーチン `DIFF` を作り、`30h` と `48h`、`50h` と `20h` で試してください。
3. 1000 ÷ 7 の商と余りを、「引けるだけ引く」の繰り返しで求め、`PUTHL` で出してください。16 ビットの引き算を使います。

### 答え

**1.** 例 4-2 の回数と文字を変えます。

```asm
; 04 練習 1 の答え: A から X までの 24 文字を出す

        ORG     0100H

START:  LD      DE,0200H
        LD      C,'A'
        LD      B,24
LOOP:   LD      A,C
        CALL    PUTC
        INC     C
        DJNZ    LOOP
        RET

        INCLUDE "show.asm"      ; 表示の道具
        END
```

```text
CALL &H100
>
ABCDEFGHIJKLMNOPQRSTUVWX
```

24 文字でちょうど 1 行です（実験）。`PUTC` は行の終わりで折り返さないので、25 文字以上は出せません。

**2.** B − C を引いてみて、桁借り（C = 1）が出たら逆に C − B を引きます。

```asm
; 04 練習 2 の答え: B と C の差（大きい方から小さい方を引く）

        ORG     0100H

START:  LD      B,30H
        LD      C,48H
        LD      DE,0200H
        CALL    DIFF            ; 18 と出る
        LD      B,50H
        LD      C,20H
        LD      DE,0300H
        CALL    DIFF            ; 30 と出る
        RET

DIFF:   LD      A,B
        SUB     C               ; A = B - C
        JR      NC,DIFF1        ; 借りがなければ B >= C なのでこれでよい
        LD      A,C
        SUB     B               ; B < C なら C - B
DIFF1:  CALL    PUTHEX
        RET

        INCLUDE "show.asm"      ; 表示の道具
        END
```

```text
CALL &H100
>
18
30
```

`48h` − `30h` = `18h`、`50h` − `20h` = `30h` です（実験）。

**3.** WHILE の型で、HL から 7 を引けるだけ引き、引けた回数を BC で数えます。

```asm
; 04 練習 3 の答え: 1000 ÷ 7 を引き算のくり返しで

        ORG     0100H

START:  LD      HL,1000         ; 割られる数
        LD      DE,7            ; 割る数
        LD      BC,0            ; 商
LOOP:   OR      A               ; C フラグを 0 にする（SBC の前に）
        SBC     HL,DE           ; HL = HL - DE - C
        JR      C,DONE          ; 引きすぎたら終わり
        INC     BC
        JR      LOOP
DONE:   ADD     HL,DE           ; 引きすぎた分を戻すと余り
        LD      DE,0205H        ; 余りを先に 2 行 5 桁へ
        CALL    PUTHL           ; 0006。PUTHL は BC を守る
        LD      H,B
        LD      L,C             ; HL = 商
        LD      E,0
        CALL    PUTHL           ; 008E（142）
        RET

        INCLUDE "show.asm"      ; 表示の道具
        END
```

```text
CALL &H100
>
008E 0006
```

商は 142（`008Eh`）、余りは 6 です（実験）。`SBC HL,DE` の前の `OR A` で C を 0 にしておかないと、2 回目からは前の C が引かれてしまいます。引きすぎて C = 1 になったら、`ADD HL,DE` で 1 回分を戻すと余りになります。`PUTHL` は BC を変えないので、余りを先に出してから、商を HL に写して出しています。

## 次の回へ

ここまでの例は、値をレジスタに置いて計算してきました。次の [5. メモリとアドレッシング](05_MEMORY.md) では、表や文字列のようなたくさんのデータをメモリに並べ、HL や IX で指しながら読み書きします。
