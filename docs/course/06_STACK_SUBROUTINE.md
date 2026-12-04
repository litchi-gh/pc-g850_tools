# 6. スタックとサブルーチン

この回は、スタックと、処理を部品に分けるサブルーチンを扱います。`PUSH` と `POP` で値を預けて取り出すしくみ、`CALL` と `RET` が戻り先をスタックに置くしくみを、SP の値を画面に出して確かめます。引数と戻り値の渡し方、呼んだ側のレジスタを守る書き方を覚え、これまで使ってきた `show.asm` の中身も読みます。スタックを壊すと何が起きるかも、わざと壊して見てみます。

[目次へ戻る](README.md)

## この回でできるようになること

- `PUSH` と `POP` で値を預け、逆の順に取り出せる
- `CALL` と `RET` がスタックをどう使うかが分かる
- 引数と戻り値をレジスタやフラグで渡すサブルーチンを書ける
- サブルーチンの頭に「入力、出力、壊れるもの」を書き、レジスタを守れる
- `show.asm` の道具の中身が読める
- スタックがずれたときに何が起きるかが分かる

## 6.1 スタックとは

**スタック**は、値を一時的に預けておくためのメモリの場所です。皿を積むように、最後に積んだものから先に取り出します。どこまで積んだかは **SP**（スタックポインタ）が覚えています。

| 命令 | 動き |
|---|---|
| `PUSH rr` | SP を 2 減らし、そこへ rr の 2 バイトを書く |
| `POP rr` | SP が指す 2 バイトを rr に読み、SP を 2 増やす |

rr は `BC`、`DE`、`HL`、`AF`、`IX`、`IY` です。8 ビットのレジスタだけを積むことはできません（`PUSH A` はエラー。A は F と組にして `PUSH AF`）。`PUSH` と `POP` はフラグを変えません（`POP AF` は F に読んだ値が入ります）。

Z80 のスタックは、積むほど番地が**小さく**なります。SP = `7FF8h` のときに BC = `1234h` を `PUSH` すると、次のようになります。

| 番地 | `PUSH BC` の前 | `PUSH BC` の後 |
|---|---|---|
| `7FF8h` | 呼んだ側の値 ← SP | 呼んだ側の値 |
| `7FF7h` | − | `12h`（B） |
| `7FF6h` | − | `34h`（C） ← SP |

2 バイトの数をメモリに置くときと同じく、下の桁が小さい番地に入ります。

### 例 6-1: SP の動きを見る

`SHOWSP` は、呼んだ所の SP を 16 進で出すサブルーチンです。`LD HL,2` と `ADD HL,SP` で HL に SP + 2 を作ります（SP + 2 なのは、`CALL SHOWSP` で積まれた戻り先の 2 バイトを除くため）。

```asm
; 06-1: PUSH、POP、CALL で SP がどう動くかを見る

        ORG     0100H

START:  LD      DE,0200H
        CALL    SHOWSP          ; ① 何もしていないとき
        LD      BC,1234H
        PUSH    BC              ; BC を積む
        CALL    SHOWSP          ; ② 2 減る
        LD      BC,0            ; BC を消してから
        POP     BC              ; 取り出す
        CALL    SHOWSP          ; ③ 元に戻る
        LD      DE,0300H
        LD      H,B
        LD      L,C
        CALL    PUTHL           ; 取り出した BC は 1234
        RET

; SHOWSP: 呼んだ所の SP を 16 進 4 桁と空白で出す。E は 5 進む。AF、HL が壊れる
SHOWSP: LD      HL,2            ; この CALL で積まれた戻り先の 2 バイトを除く
        ADD     HL,SP           ; HL = SP + 2
        CALL    PUTHL
        LD      A,' '
        CALL    PUTC
        RET

        INCLUDE "show.asm"      ; 表示の道具
        END
```

```text
CALL &H100
>
7FF8 7FF6 7FF8
1234
```

BASIC の `CALL` から来たときの SP は `7FF8h`、`PUSH BC` で `7FF6h` に下がり、`POP BC` で `7FF8h` に戻りました。間で BC を 0 にしても、取り出した BC は `1234h` です（実験）。

PC-G850 では、スタックは RAM の上の端の `7F4Ch`〜`7FFDh` のあたりにあり、BASIC の `CALL` から来たときに使えるのはおよそ 170 バイトです（ユーザーガイド p.282、[機械語を実機で動かす](../analysis/11_MACHINE_CODE.md) §11.4.3、§11.5.2）。大きな表をスタックに積んだり、深く呼び続けたりはしないでください。

### 逆の順に取り出す

いくつも積んだときは、**積んだのと逆の順**に取り出します。

```asm
        PUSH    BC
        PUSH    HL
        ; …（BC と HL を使う）
        POP     HL              ; 後に積んだものから
        POP     BC
```

順を違えると、値が入れ替わります。これを逆に使うと、2 つのレジスタの中身を入れ替えられます（練習問題 1）。

## 6.2 CALL と RET

`CALL 番地` は、次の命令の番地（**戻り先**）をスタックに `PUSH` してから、その番地へ飛びます。`RET` は、スタックから 2 バイトを `POP` して、その番地へ飛びます。

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
sequenceDiagram
  participant M as 呼ぶ側
  participant S as スタック
  participant R as サブルーチン
  M->>S: CALL: 戻り先を積む（SP − 2）
  M->>R: 飛ぶ
  R->>S: PUSH: 預ける
  R->>S: POP: 取り出す
  R->>S: RET: 戻り先を取り出す（SP + 2）
  R->>M: 戻り先へ飛ぶ
```

`RET` は「今 SP が指している 2 バイト」を戻り先だと思って飛ぶだけです。サブルーチンの中で `PUSH` した数と `POP` した数が合っていないと、別のものを戻り先と思って飛んでしまいます（§6.7）。

サブルーチンの中からさらにサブルーチンを呼べます。例 6-2 では `START` → `EDGE` → `LINE` → `PUTC` → ROM の `PUTCHR` と 4 段呼んでいて、そのたびに戻り先がスタックに積まれ、`RET` で 1 段ずつ戻ります。

条件付きの `CALL` と `RET` もあります（`CALL Z,番地`、`RET NC` など。条件は `JP` と同じ 8 種類）。`RET Z` は「Z = 1 なら戻る」で、`show.asm` の `PUTS` で使っています。

## 6.3 引数と戻り値の渡し方

サブルーチンに渡す値を**引数**、返す値を**戻り値**といいます。Z80 では、ふつうレジスタで渡します。

| 渡すもの | よく使う所 | この講座の例 |
|---|---|---|
| 8 ビットの値、文字 | A、次に B、C、E | `PUTC` の A、`LINE` の A と B |
| 16 ビットの値 | HL、次に DE、BC | `PUTHL` の HL |
| 番地（データの場所） | HL、DE、IX | `PUTS` の HL |
| 回数 | B（`DJNZ`）、BC | `LINE` の B |
| はい / いいえ、成功 / 失敗 | C フラグ、Z フラグ | `ISDIG` の C |
| たくさんの値 | メモリに置いて、その番地を渡す | 5 回の IX のデータ |

フラグで返すと、呼んだ側はすぐ `JR C,…` で分けられるので便利です。ROM のルーチンもよくこの形を使います（7 回）。スタックに積んで渡す形や、`CALL` のすぐ後ろに文字列を置いて渡す形は [Z80 の書き方](../analysis/16_Z80_PROGRAMMING.md) §16.9 にあります。

### 頭に書くこと

サブルーチンの前には、次の 3 つをコメントに書きます。

```asm
; LINE: A の文字を B 個、D 行 E 桁から横に並べる。E は B 進む。B は 0 になる。F が壊れる
```

| 書くこと | 例 |
|---|---|
| 入力（何をどこに入れて呼ぶか） | A = 文字、B = 個数、D、E = 位置 |
| 出力（何がどこに返るか） | E が B 進む |
| 壊れるもの | B が 0 になる、F |

「壊れる」と書いていないレジスタは、戻ったときに呼ぶ前と同じ、という約束にします。こう決めておくと、呼ぶ側が安心してレジスタを使えます。

## 6.4 レジスタを守る

サブルーチンの中で使いたいレジスタが、呼んだ側の大事な値を持っているかもしれません。守り方は 2 つあります。

| 守る側 | 書き方 | 向いているとき |
|---|---|---|
| 呼ばれる側 | 頭で `PUSH`、`RET` の前で `POP` | 道具のように何度も呼ぶもの |
| 呼ぶ側 | `CALL` の前で `PUSH`、後で `POP` | 呼ばれる側が壊すと分かっているとき（ROM のルーチンなど） |

`show.asm` の `PUTC` は、呼ばれる側で守る形です。ROM の `PUTCHR` は AF、BC、HL を壊すので、BC と HL を預けてから呼んでいます。

```asm
PUTC:   PUSH    BC
        PUSH    HL
        CALL    0BE62H          ; ROM の PUTCHR。AF、BC、HL を壊す
        POP     HL
        POP     BC
        INC     E
        RET
```

### 例 6-2: 引数をレジスタで渡して枠を描く

`LINE` は A の文字を B 個並べ、`EDGE` は `LINE` を使って `+--------+` を描きます。`LINE` の中では `PUTC` が A を壊すので、`PUSH AF` と `POP AF` で毎回 A を守っています。

```asm
; 06-2: 引数をレジスタで渡すサブルーチンで枠を描く

        ORG     0100H

START:  LD      DE,0200H
        CALL    EDGE            ; +--------+
        LD      DE,0300H
        LD      A,'|'
        CALL    PUTC
        LD      HL,MSG
        CALL    PUTS            ; G850 Z80
        LD      A,'|'
        CALL    PUTC
        LD      DE,0400H
        CALL    EDGE
        RET

; EDGE: 「+--------+」を D 行 E 桁から出す。E は 10 進む。AF、B が壊れる
EDGE:   LD      A,'+'
        CALL    PUTC
        LD      A,'-'
        LD      B,8
        CALL    LINE
        LD      A,'+'
        CALL    PUTC
        RET

; LINE: A の文字を B 個、D 行 E 桁から横に並べる。E は B 進む。B は 0 になる。F が壊れる
LINE:   PUSH    AF              ; PUTC は A を壊すので預ける
        CALL    PUTC
        POP     AF
        DJNZ    LINE
        RET

MSG:    DB      "G850 Z80",0

        INCLUDE "show.asm"      ; 表示の道具
        END
```

```text
CALL &H100
>
+--------+
|G850 Z80|
+--------+
```

（実験）`EDGE` を 2 回呼ぶだけで上と下の線が描けます。同じことを 2 回書かずに済むのが、サブルーチンのいちばんの良さです。

### 例 6-3: フラグで答えを返す

`ISDIG` は A が数字（`'0'`〜`'9'`）なら C = 1 で戻ります。A は変えません。呼ぶ側はそれを `JR NC` で受けて、文字列の中の数字を数えます。

```asm
; 06-3: フラグで答えを返すサブルーチン。文字列の中の数字を数える

        ORG     0100H

START:  LD      HL,MSG
        LD      DE,0200H
        CALL    PUTS            ; 文字列を出す
        LD      HL,MSG
        LD      B,0             ; 数字の数
LOOP:   LD      A,(HL)
        OR      A
        JR      Z,DONE
        CALL    ISDIG
        JR      NC,SKIP         ; C = 0 なら数字ではない
        INC     B
SKIP:   INC     HL
        JR      LOOP
DONE:   LD      A,B
        LD      DE,0300H
        CALL    PUTHEX          ; 07
        RET

; ISDIG: A が '0'〜'9' なら C = 1、ほかは C = 0 で戻る。A は変えない
ISDIG:  CP      '0'
        JR      C,ISDIG1        ; '0' より小さい
        CP      '9'+1           ; '9' 以下なら C = 1
        RET
ISDIG1: OR      A               ; C = 0 にする
        RET

MSG:    DB      "PC-G850 IN 1999",0

        INCLUDE "show.asm"      ; 表示の道具
        END
```

```text
CALL &H100
>
PC-G850 IN 1999
07
```

8、5、0、1、9、9、9 の 7 文字です（実験）。`ISDIG` は戻り道が 2 つあり、どちらも `RET` の前に C を決めています。`'0'` より小さいときは `CP '0'` で C = 1 になってしまうので、`OR A` で C = 0 に直してから戻ります。

## 6.5 show.asm の中身を読む

2 回から使ってきた道具を読んでみます。中身は [2. レジスタと LD](02_REGISTERS.md) §2.7 にあります。

### PUTHEX と PUTC

`PUTHEX` は、A の上の 4 ビットと下の 4 ビットを 1 文字ずつ出します。

| 段 | 命令 | すること |
|---|---|---|
| 1 | `PUSH AF` | 元の A を預ける |
| 2 | `RRCA` × 4 | A を右へ 4 ビット回す。上の 4 ビットが下に来る |
| 3 | `CALL PUTHX1` | 下の 4 ビット（元の上の桁）を 1 文字出す |
| 4 | `POP AF` | 元の A に戻す。下の 4 ビットは元の下の桁 |
| 5 | そのまま `PUTHX1` へ流れる | 下の桁を 1 文字出し、`PUTC` の `RET` で `PUTHEX` を呼んだ所へ戻る |

`PUTHX1` は、`AND 0FH` で下の 4 ビットだけを残し（`AND` はビットごとの「かつ」）、0〜9 なら `'0'` を足し、10〜15 なら `'A'` − 10 を足して文字にします。最後の `ADD A,'0'` の後ろにはすぐ `PUTC` があるので、`CALL PUTC` と `RET` を書かずに流れ込ませています。`CALL PUTHX1` で呼んだときは `PUTC` の `RET` で段 4 に戻り、流れ込んだときは同じ `RET` で `PUTHEX` を呼んだ所へ戻ります。スタックの上に何が積まれているかで、同じ `RET` が違う所へ戻るわけです。

### SHOWF

`SHOWF` は、F を C に写すのに `PUSH AF` と `POP BC` を使います。`LD C,F` という命令はないので、スタックを通して AF の 2 バイトを BC に移すわけです（A は B に、F は C に入る）。あとは `RLC C` で C を左へ回してビット 7 から順に C フラグへ出し、1 なら `FLGNAM` の文字、0 なら `'.'` を出します。最初の `PUSH AF`、`PUSH BC`、`PUSH HL` と最後の 3 つの `POP` で、全部のレジスタを元に戻しています。

`SHOWAF` は `PUTHEX` と空白を出したあと、`POP AF` で元の A と F に戻し、そのまま `SHOWF` へ流れ込みます。

### PUTS と PUTHL

`PUTS` は 1 文字読んで HL を進め、`OR A` で 0 かを調べて、0 なら `RET Z` で戻ります。HL を進めてから調べるので、戻ったときの HL は 0 の次を指しています。`PUTHL` は H と L を順に `PUTHEX` で出すだけです。

## 6.6 ROM と BASIC との約束

自分のサブルーチンは、壊すレジスタを自分で決められます。ROM のルーチンは決まっているので、資料で確かめてから呼びます（次の回）。BASIC の `CALL` から来た機械語では、BASIC に戻るときに SP だけは入ったときと同じでなければなりません（[機械語を実機で動かす](../analysis/11_MACHINE_CODE.md) §11.5.1）。ほかのレジスタは壊しても BASIC は困らないことを、別の章で試しています。

## 6.7 スタックを壊すと

`PUSH` と `POP` の数が合わないまま `RET` すると、`RET` は戻り先でないものを戻り先として取り出します。わざと `POP` を忘れてみます。

```asm
; 06-4: わざと POP を忘れたサブルーチン（スタックが壊れる）
        ORG     0100H

START:  LD      BC,0            ; BC = 0000h
        CALL    BAD
        RET

BAD:    PUSH    BC              ; BC を預けた
        RET                     ; POP BC を忘れた。RET は BC の値を戻り先と思う
```

`BAD` の `RET` は、戻り先の代わりに BC の値 `0000h` を取り出して、`0000h` へ飛びます。PC-G850 の `0000h` には ROM が「最初からやり直す」所への `JP` を書いているので（[ROM のエントリ](../analysis/09_ROM_ENTRIES.md) §9.3）、BASIC の RUN モードがやり直しになりました。

```text
RUN MODE
>
```

前に入れておいた BASIC のプログラム `10 PRINT 123` は消えずに残り、`RUN` で `123` と出ました（実験）。

これは `0000h` に飛んだので運がよかった例です。BC が別の値なら、RAM のでたらめなバイトや BASIC のプログラムを命令として実行し始め、画面が乱れる、止まる、ファイルを壊す、といったことが起きます。止まったときは `RESET` を押しますが、メモリを消すことになる場合もあります（ユーザーガイド p.134）。動かす前に、次のことを確かめる癖をつけてください。

| 確かめること | 例 |
|---|---|
| どの道を通っても、`PUSH` と `POP` の数が同じか | 途中の `RET Z` で、`POP` を飛ばしていないか |
| `POP` の順は逆か | `PUSH BC` / `PUSH HL` なら `POP HL` / `POP BC` |
| サブルーチンを `JP` で抜けていないか | `JP` で外へ出ると、戻り先が積まれたまま残る |
| 深く呼びすぎていないか | 1 段で 2 バイト、`PUSH` 1 つで 2 バイト。170 バイトほどまで |

## 6.8 よくある間違い

| 起きたこと | 原因 | 直し方 |
|---|---|---|
| `Invalid operands for PUSH: A` | 8 ビットは積めない | `PUSH AF` |
| 2 つのレジスタの値が入れ替わった | `POP` の順が積んだ順と同じだった | 逆の順に `POP` |
| 戻ったとたんに画面が乱れる、やり直しになる | どこかの道で `PUSH` と `POP` の数が合わない | 全部の道で数える。早く抜ける `RET` に気をつける |
| サブルーチンを呼んだら、呼ぶ側の値が変わった | サブルーチンが壊すレジスタを使っていた | 頭のコメントを見る。守るなら `PUSH` / `POP` |
| 戻り値のフラグが違う | `RET` の前に、フラグを変える命令（`POP AF`、計算）があった | フラグを決めるのは `RET` の直前に |
| 下に置いたサブルーチンを、呼んでいないのに実行した | 主の処理の最後の `RET` を忘れて流れ込んだ | 主の処理の終わりに `RET` |

## 6.9 練習問題

1. BC = `1234h`、HL = `ABCDh` を、スタックだけを使って入れ替え、HL と BC を出してください。
2. A と B のうち大きい方（符号なし）を A に返すサブルーチン `MAX` を作ってください。B は変えないこと。
3. 次の `LEN` は、HL の 0 終わりの文字列の長さを B に返し、HL は変えないつもりで書いたものです。どこが間違いで、動かすと何が起きるでしょうか。直してください。

```asm
; LEN: HL の 0 終わりの文字列の長さを B に返す。HL は変えない。AF が壊れる
LEN:    PUSH    HL
        LD      B,0
LEN1:   LD      A,(HL)
        OR      A
        RET     Z               ; 間違い: POP HL をしないで戻る
        INC     B
        INC     HL
        JR      LEN1
LEN2:   POP     HL
        RET
```

### 答え

**1.** BC と HL を積んで、逆の組で取り出します。

```asm
; 06 練習 1 の答え: スタックで BC と HL を入れ替える

        ORG     0100H

START:  LD      BC,1234H
        LD      HL,0ABCDH
        PUSH    BC
        PUSH    HL
        POP     BC              ; 後に積んだ HL の値が BC に
        POP     HL              ; 先に積んだ BC の値が HL に
        LD      DE,0200H
        CALL    PUTHL           ; 1234
        INC     E
        LD      H,B
        LD      L,C
        CALL    PUTHL           ; ABCD
        RET

        INCLUDE "show.asm"      ; 表示の道具
        END
```

```text
CALL &H100
>
1234 ABCD
```

HL = `1234h`、BC = `ABCDh` になりました（実験）。

**2.** `CP B` で比べ、A ≥ B なら `RET NC` でそのまま戻ります。

```asm
; 06 練習 2 の答え: A と B の大きい方を A に返すサブルーチン

        ORG     0100H

START:  LD      A,3AH
        LD      B,25H
        CALL    MAX
        LD      DE,0200H
        CALL    PUTHEX          ; 3A
        LD      A,10H
        LD      B,0F0H
        CALL    MAX
        LD      DE,0300H
        CALL    PUTHEX          ; F0
        RET

; MAX: A と B の大きい方（符号なし）を A に返す。B は変えない。F が壊れる
MAX:    CP      B
        RET     NC              ; A >= B なら A のまま
        LD      A,B
        RET

        INCLUDE "show.asm"      ; 表示の道具
        END
```

```text
CALL &H100
>
3A
F0
```

（実験）条件付きの `RET` を使うと、短く書けます。

**3.** 0 を見つけたときの `RET Z` が、頭で積んだ HL を取り出さずに戻ります。`RET` は積んだ HL（文字列の番地）を戻り先と思うので、文字列のバイトを命令として実行してしまいます。エミュレータで動かすと、2 行目にでたらめな文字が並びました（実験。何が起きるかは決まっていないので、止まることもあります）。

`RET Z` を、`POP HL` のある `LEN2` へ飛ぶ `JR Z,LEN2` に直します。

```asm
; 06 練習 3 の答え: 間違いを直した LEN

        ORG     0100H

START:  LD      HL,MSG
        CALL    LEN             ; B = 長さ。HL は変わらない
        LD      A,B
        LD      DE,0200H
        CALL    PUTHEX          ; 05
        CALL    PUTS            ; HL が残っているので文字列も出せる
        RET

; LEN: HL の 0 終わりの文字列の長さを B に返す。HL は変えない。AF が壊れる
LEN:    PUSH    HL
        LD      B,0
LEN1:   LD      A,(HL)
        OR      A
        JR      Z,LEN2          ; 直した所: RET Z ではなく POP の所へ
        INC     B
        INC     HL
        JR      LEN1
LEN2:   POP     HL
        RET

MSG:    DB      " G850",0

        INCLUDE "show.asm"      ; 表示の道具
        END
```

```text
CALL &H100
>
05 G850
```

長さ 5（先頭の空白も数える）と、HL が残っているので文字列そのものも出せました（実験）。

## 次の回へ

自分でサブルーチンを作り、レジスタを守れるようになりました。次の [7. ROM のルーチンを使う](07_ROM_CALLS.md) では、ROM の中の表示やキーのルーチンを、壊れるレジスタに気をつけながら呼び、BASIC に無事に戻るための注意をまとめます。
