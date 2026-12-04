# 8. 数を表示する

この回は、レジスタやメモリの数を画面に出す方法を扱います。機械語の数は 2 進ですが、人が読むには 16 進か 10 進の文字に直す必要があります。16 進の表示、引き算を繰り返す 10 進の表示、割り算で作る 10 進の表示を作り、そのついでに Z80 にない掛け算と割り算をサブルーチンで書きます。最後に、負の数の扱いを加えます。

[目次へ戻る](README.md)

## この回でできるようになること

- 1 バイトや 2 バイトの数を 16 進の文字にして出せる
- 0〜65535 の数を 10 進で出せる（引き算の繰り返しと、割り算の 2 通り）
- 8 ビットを掛ける、8 ビットで割るサブルーチンが書ける
- 符号付きの数（−32768〜32767）を `-` を付けて出せる
- ROM の `PUTCHR` と `PRINT` が壊すレジスタを考えて、サブルーチンを組み立てられる

## 8.0 この回の前に

この回の例は、[1. はじめての機械語](01_FIRST_PROGRAM.md) と同じ形で動かします。`0100h` に置き、モニタで `USER03FF` を確保し、[§1.6](01_FIRST_PROGRAM.md) のやり方で `POKE` の行を作って入れ、RUN モードで `CLS` のあと `CALL &H100` と打ちます。結果は画面の 2〜5 行目に出します。

文字は ROM の 2 つのルーチンで出します（[ROM のエントリ](../analysis/09_ROM_ENTRIES.md) §9.4.1。ROM、実験）。

| 名前 | 番地 | 入れるもの | 壊れるもの |
|---|---|---|---|
| `PUTCHR` | `BE62h` | A = 文字、D = 行、E = 桁 | AF、BC、HL（DE は残る） |
| `PRINT` | `BFF1h` | HL = 文字列の先頭、B = 文字数、D = 行、E = 桁 | AF、BC、DE、HL。戻ると DE は**最後に出した文字**の位置 |

この 2 つが BC と HL を壊すことが、この回のいちばんの注意です。数を作りながら `PUTCHR` を呼ぶと、途中の数や回数が消えてしまいます。そこで、この回のサブルーチンは「預けてから呼ぶ」か「先に全部の文字をメモリに作ってから `PRINT` でまとめて出す」のどちらかの形にしています。

名前の `EQU` は、この講座ではどの例も先頭に書きます。PC の `g850asm` には、ROM の名前をまとめた `g850.inc`（配布物の `include` のフォルダの中）もあり、`INCLUDE "g850.inc"` と書いて `-I C:\PockeCom\pc-g850-tools\include` でそのフォルダを教えれば、同じ名前（`PUTCHR`、`PRINT` など）がそのまま使えます（[g850asm の使い方](../tools/01_ASSEMBLER.md)）。例 8-1 を `INCLUDE` の形に変えてアセンブルし、同じバイトになることを確かめました（実験）。

## 8.1 16 進で出す

16 進の 1 桁は 4 ビットです。1 バイトは上の 4 ビットと下の 4 ビットの 2 桁になります。4 ビットの値 0〜15 を文字にするには、0〜9 なら `'0'` を足し、10〜15 なら `'A'` から始まるように、さらに 7 を足します（`'A'` − `'9'` − 1 = 7）。

| 4 ビットの値 | `'0'` を足すと | 10 以上は 7 を足す | 文字 |
|---|---|---|---|
| 3 | `33h` | − | `3` |
| 9 | `39h` | − | `9` |
| 10 | `3Ah`（`:`） | `41h` | `A` |
| 15 | `3Fh`（`?`） | `46h` | `F` |

上の 4 ビットを下へ持ってくるには、`RRCA`（A を右へ 1 ビット回す）を 4 回します。回すだけなので、下の 4 ビットは上へ回り込みますが、あとで `AND 0FH` で捨てます。

### 例 8-1: 16 進で出す

`A` の `3Ch`、`HL` の `BEEFh`、ラベル `START` の番地を、2 行目に並べて出します（`hex.asm`）。

```asm
; 数を 16 進で表示する（PC-G850 / g850asm）
PUTCHR  EQU     0BE62H          ; A の文字を D 行 E 桁に出す。AF、BC、HL が壊れる

        ORG     0100H

START:  LD      DE,0200H        ; D = 2 行目、E = 0 桁目
        LD      A,3CH
        CALL    HEX2            ; "3C"
        INC     E               ; 1 桁あける
        LD      HL,0BEEFH
        CALL    HEX4            ; "BEEF"
        INC     E
        LD      HL,START        ; ラベルの番地も数
        CALL    HEX4            ; "0100"
        RET

; HL を 16 進 4 桁で D 行 E 桁から出す。E は 4 進む
; 壊すもの: AF、BC、HL
HEX4:   PUSH    HL              ; HEX2 の中の PUTCHR が HL を壊すので預ける
        LD      A,H
        CALL    HEX2            ; 上のバイト
        POP     HL
        LD      A,L             ; 下のバイトは HEX2 へそのまま進む

; A を 16 進 2 桁で D 行 E 桁から出す。E は 2 進む
; 壊すもの: AF、BC、HL
HEX2:   PUSH    AF
        RRCA                    ; 上の 4 ビットを下へ
        RRCA
        RRCA
        RRCA
        CALL    HEX1
        POP     AF              ; 下の 4 ビットは HEX1 へそのまま進む

; A の下 4 ビットを 16 進 1 桁で出す。E は 1 進む
HEX1:   AND     0FH             ; 0〜15
        ADD     A,'0'           ; 0〜9 は '0'〜'9'
        CP      '9'+1
        JR      C,HEX1A
        ADD     A,'A'-'9'-1     ; 10〜15 は 'A'〜'F'
HEX1A:  CALL    PUTCHR
        INC     E
        RET

        END
```

アセンブルします。

```powershell
g850asm hex.asm -l hex.lst
```

```text
OK: 54 bytes, origin=0100h -> …\hex.bin
```

`POKE` で入れて、`CLS` のあと `CALL &H100` と打った結果です（実験）。

```text
CALL &H100
>
3C BEEF 0100
```

### サブルーチンをつなげる書き方

`HEX4`、`HEX2`、`HEX1` は、上から下へ「落ちて」つながっています。

| ルーチン | すること | 最後 |
|---|---|---|
| `HEX4` | H を `HEX2` で出し、L を A に入れる | `RET` がなく、そのまま `HEX2` へ進む |
| `HEX2` | 上の 4 ビットを `HEX1` で出し、下の 4 ビットを A に戻す | そのまま `HEX1` へ進む |
| `HEX1` | 4 ビットを 1 文字出す | `RET` |

`HEX4` を呼ぶと、L の 2 桁を出し終えた `HEX1` の `RET` で、`HEX4` を呼んだ所へ戻ります。最後に呼ぶサブルーチンをそのまま下に置くと、`CALL` と `RET` が 1 組ずつ減り、短く速くなります。

`HEX4` の初めの `PUSH HL` は、`HEX2` の中の `PUTCHR` が HL を壊すためです。預けずに書くと、L の 2 桁はでたらめな値になります。

## 8.2 10 進で出す: 引き算の繰り返し

10 進の万の位は「10000 を何回引けるか」です。引けなくなったら残りから 1000 を何回引けるか、と続けると、上の桁から順に数字が決まります。65535 なら次のとおりです。

| 引く数 | 引けた回数 | 残り |
|---|---|---|
| 10000 | 6 | 5535 |
| 1000 | 5 | 535 |
| 100 | 5 | 35 |
| 10 | 3 | 5 |
| （一の位） | − | 5 |

Z80 の `ADD HL,BC` は、BC に負の数（たとえば −10000 = `D8F0h`）を入れておくと引き算になります。HL が 10000 以上のときだけ 65536 を超えてキャリーが 1 になるので、「キャリーが 1 の間は引けた」と分かります。引けなかった最後の 1 回は `SBC HL,BC` で戻します。このとき直前の `ADD` がキャリー = 0 で終わっているので、`SBC` は BC だけを引きます（負の数を引くので、元に足し戻すことになります）。

### 例 8-2: 10 進 5 桁で出す

0、1234、65535 を、5 桁の右寄せで 2〜4 行目に出します。上の桁の 0 は空白にします。文字は先に `BUF` の 5 バイトに作り、`PRINT` でまとめて出します（`dec.asm`）。

```asm
; 数を 10 進で表示する: 引き算の繰り返し（PC-G850 / g850asm）
PRINT   EQU     0BFF1H          ; HL からの B 文字を D 行 E 桁から出す

        ORG     0100H

START:  LD      HL,0
        LD      DE,0200H        ; 2 行目
        CALL    PDEC5
        LD      HL,1234
        LD      DE,0300H        ; 3 行目
        CALL    PDEC5
        LD      HL,65535
        LD      DE,0400H        ; 4 行目
        CALL    PDEC5
        RET

; HL を 10 進 5 桁（右寄せ、上の 0 は空白）で D 行 E 桁から出す
; 壊すもの: AF、BC、DE、HL
PDEC5:  PUSH    DE              ; 表示の位置を預ける
        CALL    UTOA            ; BUF に 5 文字
        POP     DE
        LD      HL,BUF
        LD      B,5
        JP      PRINT           ; PRINT の RET で、PDEC5 を呼んだ所へ戻る

; HL（0〜65535）を 10 進 5 文字にして BUF に置く。上の 0 は空白にする
; 壊すもの: AF、BC、DE、HL
UTOA:   LD      DE,BUF
        LD      BC,-10000
        CALL    DIGIT           ; 万の位
        LD      BC,-1000
        CALL    DIGIT           ; 千の位
        LD      BC,-100
        CALL    DIGIT           ; 百の位
        LD      BC,-10
        CALL    DIGIT           ; 十の位
        LD      A,L             ; 残りが一の位（0〜9）
        ADD     A,'0'
        LD      (DE),A
        LD      HL,BUF          ; 上から 4 桁の '0' を空白に
        LD      B,4
BLANK:  LD      A,(HL)
        CP      '0'
        RET     NZ              ; 0 でない数字が出たら終わり
        LD      (HL),' '
        INC     HL
        DJNZ    BLANK
        RET

; HL から 10 の k 乗（BC に負の数で渡す）を引けるだけ引き、回数を文字で (DE) に置く
DIGIT:  LD      A,'0'-1
DIGIT1: INC     A               ; 引けた回数を数える
        ADD     HL,BC           ; 引く（BC は負の数）
        JR      C,DIGIT1        ; 引けた（キャリー = 1）ら続ける
        SBC     HL,BC           ; 引きすぎた 1 回分を戻す（ここでキャリー = 0）
        LD      (DE),A
        INC     DE
        RET

BUF:    DS      5               ; 文字を置く場所
        END
```

```text
OK: 103 bytes, origin=0100h -> …\dec.bin
```

```text
CALL &H100
>
    0
 1234
65535
```

結果は桁がそろって出ました（実験）。一の位は空白にしないので、0 は `    0` になります。

`PDEC5` の最後の `JP PRINT` は、`CALL PRINT` と `RET` を 1 つにまとめたものです。`PRINT` の `RET` が、`PDEC5` を呼んだ所へそのまま戻ります。

## 8.3 掛け算と割り算

Z80 には掛け算と割り算の命令がありません。筆算と同じように「ずらして足す」「ずらして引く」を繰り返して作ります。

### 掛け算: ずらして足す

2 進の掛け算は、掛ける数のビットが 1 の所だけ、掛けられる数をずらして足したものです。`MUL8` は掛ける数 A を上のビットから見ていきます。1 ビット見るたびに、それまでの和 HL を 2 倍（左へ 1 ビット）してから、ビットが 1 なら DE を足します。

| 回 | A の見るビット | HL（2 倍してから足す） |
|---|---|---|
| 1〜2 | 0、0 | 0 |
| 3 | 1 | 0 × 2 + 123 = 123 |
| 4 | 0 | 246 |
| 5 | 1 | 492 + 123 = 615 |
| 6 | 1 | 1230 + 123 = 1353 |
| 7 | 0 | 2706 |
| 8 | 1 | 5412 + 123 = 5535 |

（A = 45 = `00101101b`、DE = 123 のとき）

`RLA` は A を左へ 1 ビットずらし、押し出されたいちばん上のビットをキャリーに入れます。8 回まわると A のビットは全部見終わります。

### 割り算: ずらして引く

`DIV8` は筆算の割り算と同じです。割られる数 HL を上のビットから 1 つずつ A（余り）へ移し、A が割る数 C 以上になったら C を引いて、商のその桁を 1 にします。HL を左へずらすと下のビットが空くので、商はそこへ入れていきます。16 回で HL は全部商に入れ替わり、A に余りが残ります。

| ルーチン | 入れるもの | 戻るもの | 壊れるもの |
|---|---|---|---|
| `MUL8` | DE、A | HL = DE × A（65535 まで） | AF、B |
| `DIV8` | HL、C（1〜255） | HL = 商、A = 余り | F、B |

`DIV8` は C = 0 を調べません。0 で割ると意味のない値が返るので、呼ぶ前に確かめます。

### 割り算で 10 進にする

10 で割った余りが一の位、商をまた 10 で割った余りが十の位です。下の桁から決まるので、文字は後ろから前へ置いていき、商が 0 になったら止めます。§8.2 と違って桁数は数によって変わり、上の 0 は初めから出ません。

### 例 8-3: 掛け算と割り算

123 × 45 と、その積 ÷ 7 を計算して、式の形で出します（`muldiv.asm`）。

```asm
; 掛け算と割り算のサブルーチン（PC-G850 / g850asm）
PUTCHR  EQU     0BE62H          ; A の文字を D 行 E 桁に出す。AF、BC、HL が壊れる
PRINT   EQU     0BFF1H          ; HL からの B 文字を D 行 E 桁から出す

        ORG     0100H

START:  LD      DE,0200H        ; 2 行目に "123*45=5535"
        LD      HL,123
        CALL    PNUM
        LD      A,'*'
        CALL    PCHR
        LD      HL,45
        CALL    PNUM
        LD      A,'='
        CALL    PCHR
        PUSH    DE              ; 表示の位置を預ける
        LD      DE,123
        LD      A,45
        CALL    MUL8            ; HL = 123 × 45
        LD      (PROD),HL
        POP     DE
        CALL    PNUM

        LD      DE,0300H        ; 3 行目に "5535/7=790 R5"
        LD      HL,(PROD)
        CALL    PNUM
        LD      A,'/'
        CALL    PCHR
        LD      HL,7
        CALL    PNUM
        LD      A,'='
        CALL    PCHR
        LD      HL,(PROD)
        LD      C,7
        CALL    DIV8            ; HL = 商、A = 余り
        LD      (REM),A
        CALL    PNUM            ; 商
        LD      A,' '
        CALL    PCHR
        LD      A,'R'
        CALL    PCHR
        LD      A,(REM)
        LD      L,A
        LD      H,0
        CALL    PNUM            ; 余り
        RET

; HL = DE × A（符号なし。積は 65535 まで）
; 壊すもの: AF、B
MUL8:   LD      HL,0
        LD      B,8             ; A の 8 ビットを上から順に見る
MUL8A:  ADD     HL,HL           ; これまでの和を 2 倍
        RLA                     ; A のいちばん上のビットをキャリーへ
        JR      NC,MUL8B
        ADD     HL,DE           ; ビットが 1 なら DE を足す
MUL8B:  DJNZ    MUL8A
        RET

; HL ÷ C → 商 HL、余り A（符号なし。C は 1〜255）
; 壊すもの: F、B
DIV8:   XOR     A               ; 余りを 0 から
        LD      B,16            ; HL の 16 ビットを上から順に
DIV8A:  ADD     HL,HL           ; HL を左へ。出たビットはキャリーへ
        RLA                     ; そのビットを余りに入れる
        JR      C,DIV8B         ; 余りが 9 ビットになったら必ず引ける
        CP      C
        JR      C,DIV8C         ; 余り < C なら引けない
DIV8B:  SUB     C
        INC     L               ; 商のビットを 1 に（空いた下のビットに入る）
DIV8C:  DJNZ    DIV8A
        RET

; HL を 10 進で D 行 E 桁から出す（桁数は数による）。E は出した桁数だけ進む
; 割り算で下の桁から作る。壊すもの: AF、BC、HL
PNUM:   LD      (POS),DE
        LD      DE,NBUFE        ; 後ろから前へ置いていく
PNUM1:  LD      C,10
        CALL    DIV8            ; HL = HL ÷ 10、A = 一の位
        ADD     A,'0'
        DEC     DE
        LD      (DE),A
        LD      A,H
        OR      L
        JR      NZ,PNUM1        ; 商が 0 になるまで
        LD      HL,NBUFE
        OR      A               ; キャリーを 0 に
        SBC     HL,DE           ; L = 桁数
        LD      B,L
        EX      DE,HL           ; HL = 最初の文字
        LD      DE,(POS)
        CALL    PRINT           ; 戻ると DE は最後に出した文字の位置
        INC     E
        RET

; A の文字を D 行 E 桁に出して E を 1 進める。壊すもの: AF、BC、HL
PCHR:   CALL    PUTCHR
        INC     E
        RET

POS:    DW      0               ; PNUM が表示の位置を預ける所
PROD:   DW      0               ; 積
REM:    DB      0               ; 余り
NBUF:   DS      5               ; 10 進の文字（65535 で 5 桁）
NBUFE:
        END
```

```text
OK: 180 bytes, origin=0100h -> …\muldiv.bin
```

```text
CALL &H100
>
123*45=5535
5535/7=790 R5
```

123 × 45 = 5535、5535 ÷ 7 = 790 余り 5 です（実験）。

`PNUM` は `PRINT` の戻りの DE（最後に出した文字の位置）を `INC E` して返すので、続けて `PCHR` や `PNUM` を呼ぶと、そのまま右へ書き足していけます。

### どちらが速いか

10 進にする 2 つのやり方を、エミュレータで実行して数えたステート数です（文字にする所だけ。`PRINT` は含まない。実験）。ステート数は CPU の時間の単位で、[14. 速く小さく書く](14_SPEED.md) でくわしく扱います。

| 数 | 引き算の繰り返し（`UTOA`） | 割り算（`PNUM` の割る所） |
|---|---|---|
| 65535 | 976 | 4563 |
| 9 | 635 | 928 |

割り算は 1 桁ごとに `DIV8` を 1 回（16 回まわる）呼ぶので、引き算の繰り返しより 4〜5 倍遅くなりました。数を出すのが速さに関わるとき（ゲームの点など）は、引き算の形が向いています。割り算の形は、桁数の決まっていない数をつめて出すときに便利です。

## 8.4 符号付きの数

16 ビットで負の数を表すときは、**2 の補数**を使います。−1 は `FFFFh`、−200 は `FF38h` で、いちばん上のビット（ビット 15）が 1 なら負です。このとき、表せる範囲は −32768〜32767 になります。同じ `FF38h` を、符号なしと思えば 65336、符号付きと思えば −200 と読みます。どちらで読むかは、プログラムが決めることです。

負の数を出すには、`-` を出してから、符号を変えた（0 から引いた）値を符号なしで出します。

| 手順 | 命令 | 例（HL = `FF38h`） |
|---|---|---|
| 1 | `BIT 7,H` で負かを調べる | ビット 15 = 1 なので負 |
| 2 | `-` を出す | − |
| 3 | `XOR A` / `SUB L` / `LD L,A` | L = 0 − `38h` = `C8h`、借りが出る |
| 4 | `SBC A,A` / `SUB H` / `LD H,A` | H = −1 − `FFh` = 0 |
| 5 | 符号なしで出す | `00C8h` = 200 |

−32768（`8000h`）は符号を変えても `8000h` のままですが、それを符号なしで読むと 32768 なので、正しく `-32768` と出ます。

8 ビットの符号付きの数（−128〜127）を 16 ビットに広げるときは、上のバイトをビット 7 で埋めます。`RLA` でビット 7 をキャリーに出し、`SBC A,A` でキャリーが 1 なら `FFh`、0 なら 0 を作ります。

### 例 8-4: 符号付きで出す

300 − 500、1234、−32768、8 ビットの −5 を出します（`signed.asm`）。

```asm
; 符号付きの数を 10 進で表示する（PC-G850 / g850asm）
PUTCHR  EQU     0BE62H          ; A の文字を D 行 E 桁に出す。AF、BC、HL が壊れる
PRINT   EQU     0BFF1H          ; HL からの B 文字を D 行 E 桁から出す

        ORG     0100H

START:  LD      HL,300
        LD      BC,500
        OR      A               ; キャリーを 0 に
        SBC     HL,BC           ; HL = 300 − 500
        LD      DE,0200H
        CALL    PSNUM           ; "-200"
        LD      HL,1234
        LD      DE,0300H
        CALL    PSNUM           ; "1234"
        LD      HL,8000H        ; −32768
        LD      DE,0400H
        CALL    PSNUM
        LD      A,-5            ; 8 ビットの −5（FBh）を 16 ビットに広げる
        LD      L,A
        RLA                     ; 符号のビットをキャリーへ
        SBC     A,A             ; キャリーが 1 なら FFh、0 なら 0
        LD      H,A
        LD      DE,0500H
        CALL    PSNUM           ; "-5"
        RET

; HL を符号付き（−32768〜32767）の 10 進で D 行 E 桁から出す
; 壊すもの: AF、BC、HL。E は出した文字数だけ進む
PSNUM:  BIT     7,H             ; いちばん上のビットが符号
        JR      Z,PNUM          ; 0 なら正の数
        PUSH    HL
        LD      A,'-'
        CALL    PUTCHR
        INC     E
        POP     HL
        XOR     A               ; HL = 0 − HL（符号を変える）
        SUB     L
        LD      L,A
        SBC     A,A             ; 借りがあれば FFh
        SUB     H
        LD      H,A             ; 8000h は 8000h のまま（符号なしで 32768）

; HL を符号なしの 10 進で D 行 E 桁から出す。E は出した桁数だけ進む
; 壊すもの: AF、BC、HL
PNUM:   LD      (POS),DE
        LD      DE,NBUFE
PNUM1:  LD      C,10
        CALL    DIV8            ; HL = HL ÷ 10、A = 一の位
        ADD     A,'0'
        DEC     DE
        LD      (DE),A
        LD      A,H
        OR      L
        JR      NZ,PNUM1
        LD      HL,NBUFE
        OR      A
        SBC     HL,DE           ; L = 桁数
        LD      B,L
        EX      DE,HL
        LD      DE,(POS)
        CALL    PRINT
        INC     E
        RET

; HL ÷ C → 商 HL、余り A（符号なし）。壊すもの: F、B
DIV8:   XOR     A
        LD      B,16
DIV8A:  ADD     HL,HL
        RLA
        JR      C,DIV8B
        CP      C
        JR      C,DIV8C
DIV8B:  SUB     C
        INC     L
DIV8C:  DJNZ    DIV8A
        RET

POS:    DW      0
NBUF:   DS      5
NBUFE:
        END
```

```text
OK: 123 bytes, origin=0100h -> …\signed.bin
```

```text
CALL &H100
>
-200
1234
-32768
-5
```

4 つとも正しく出ました（実験）。

## 8.5 よくある間違い

| 起きたこと | 原因 | 直し方 |
|---|---|---|
| 2 桁目からおかしな文字になる | `PUTCHR` が HL や BC を壊し、続きの数や回数が変わった | 呼ぶ前に `PUSH`、後で `POP`（例 8-1 の `HEX4`） |
| 文字が 1 つ重なる | `PRINT` の戻りの DE は最後に出した位置 | `INC E` してから続ける |
| 10 以上が `:` や `?` になる | 16 進で 7 を足すのを忘れた | `CP '9'+1` で分けて `ADD A,7` |
| 10 進の数が大きくずれる | `SBC HL,BC` の前のキャリーが 1 のまま | 引き算の繰り返しでは `ADD` で抜けたあとなので 0。ほかの所で使うときは `OR A` で 0 にする |
| 割り算で止まらない、変な値 | 0 で割った | 割る前に C が 0 でないか調べる |
| 負の数が 65000 台の数で出る | 符号なしのルーチンで出した | `BIT 7,H` で調べて符号を変える |
| 掛け算の答えが小さい | 積が 65535 を超えて上の桁が捨てられた | 32 ビットの掛け算にする（[15. BASIC と組み合わせる](15_BASIC_LINK.md) の `MUL16`） |

## 8.6 練習問題

1. A の値を 2 進 8 桁で出すサブルーチン `BIN8` を作り、`A5h` と `07h` を 2 行目と 3 行目に出してください。
2. 1 から 100 までの和を計算し、例 8-2 の形で 2 行目に出してください。
3. 1000 ÷ 7 を、小数点以下 2 桁まで（3 桁目は切り捨て）`142.85` の形で出してください。

### 答え

**1.** `RLCA` で上のビットからキャリーに出し、`ADC A,0` で `'0'` にキャリーを足すと `'0'` か `'1'` になります。`PUTCHR` が A と B を壊すので、回すたびに両方を預けます。

```asm
; 練習 8-1 の答え: A を 2 進 8 桁で表示する
PUTCHR  EQU     0BE62H          ; A の文字を D 行 E 桁に出す。AF、BC、HL が壊れる

        ORG     0100H

START:  LD      A,0A5H
        LD      DE,0200H
        CALL    BIN8            ; "10100101"
        LD      A,07H
        LD      DE,0300H
        CALL    BIN8            ; "00000111"
        RET

; A を 2 進 8 桁で D 行 E 桁から出す。E は 8 進む
; 壊すもの: AF、BC、HL
BIN8:   LD      B,8             ; 8 ビット
BIN8A:  RLCA                    ; いちばん上のビットをキャリーへ（A は回るだけ）
        PUSH    AF              ; A と回数を預ける（PUTCHR が壊す）
        PUSH    BC
        LD      A,'0'
        ADC     A,0             ; キャリーが 1 なら '1'
        CALL    PUTCHR
        INC     E
        POP     BC
        POP     AF
        DJNZ    BIN8A
        RET

        END
```

```text
CALL &H100
>
10100101
00000111
```

（実験）

**2.** 和は HL に足していきます。5050 は 16 ビットに入ります。

```asm
; 練習 8-2 の答え: 1 から 100 までの和を 10 進で表示する
PRINT   EQU     0BFF1H          ; HL からの B 文字を D 行 E 桁から出す

        ORG     0100H

START:  LD      HL,0            ; 和
        LD      DE,1            ; 足す数
        LD      B,100           ; 回数
LOOP:   ADD     HL,DE
        INC     DE
        DJNZ    LOOP
        LD      DE,0200H
        CALL    PDEC5           ; " 5050"
        RET

; HL を 10 進 5 桁（右寄せ、上の 0 は空白）で D 行 E 桁から出す
; 壊すもの: AF、BC、DE、HL
PDEC5:  PUSH    DE
        CALL    UTOA
        POP     DE
        LD      HL,BUF
        LD      B,5
        JP      PRINT

; HL を 10 進 5 文字にして BUF に置く。上の 0 は空白
UTOA:   LD      DE,BUF
        LD      BC,-10000
        CALL    DIGIT
        LD      BC,-1000
        CALL    DIGIT
        LD      BC,-100
        CALL    DIGIT
        LD      BC,-10
        CALL    DIGIT
        LD      A,L
        ADD     A,'0'
        LD      (DE),A
        LD      HL,BUF
        LD      B,4
BLANK:  LD      A,(HL)
        CP      '0'
        RET     NZ
        LD      (HL),' '
        INC     HL
        DJNZ    BLANK
        RET

DIGIT:  LD      A,'0'-1
DIGIT1: INC     A
        ADD     HL,BC
        JR      C,DIGIT1
        SBC     HL,BC
        LD      (DE),A
        INC     DE
        RET

BUF:    DS      5
        END
```

```text
CALL &H100
>
 5050
```

（実験）

**3.** 1000 ÷ 7 = 142 余り 6 です。小数の 1 桁目は、余り × 10 を 7 で割った商で、そのときの余りで次の桁を作ります。余り × 10 は「2 倍、4 倍、8 倍と、2 倍を足す」で計算しています。

```asm
; 練習 8-3 の答え: 1000 ÷ 7 を小数 2 桁まで表示する（"142.85"、3 桁目は切り捨て）
PUTCHR  EQU     0BE62H          ; A の文字を D 行 E 桁に出す。AF、BC、HL が壊れる
PRINT   EQU     0BFF1H          ; HL からの B 文字を D 行 E 桁から出す

        ORG     0100H

START:  LD      HL,1000
        LD      C,7
        CALL    DIV8            ; HL = 142、A = 6
        LD      (REM),A
        LD      DE,0200H
        CALL    PNUM            ; 整数の部分
        LD      A,'.'
        CALL    PUTCHR
        INC     E
        LD      B,2             ; 小数 2 桁
FRAC:   PUSH    BC
        LD      A,(REM)         ; 余り × 10 を 7 で割ると次の桁
        LD      L,A
        LD      H,0
        ADD     HL,HL           ; ×2
        LD      B,H
        LD      C,L
        ADD     HL,HL           ; ×4
        ADD     HL,HL           ; ×8
        ADD     HL,BC           ; ×10
        LD      C,7
        CALL    DIV8            ; L = 次の桁、A = 新しい余り
        LD      (REM),A
        LD      A,L
        ADD     A,'0'
        CALL    PUTCHR
        INC     E
        POP     BC
        DJNZ    FRAC
        RET

; HL ÷ C → 商 HL、余り A（符号なし）。壊すもの: F、B
DIV8:   XOR     A
        LD      B,16
DIV8A:  ADD     HL,HL
        RLA
        JR      C,DIV8B
        CP      C
        JR      C,DIV8C
DIV8B:  SUB     C
        INC     L
DIV8C:  DJNZ    DIV8A
        RET

; HL を 10 進で D 行 E 桁から出す。E は出した桁数だけ進む。壊すもの: AF、BC、HL
PNUM:   LD      (POS),DE
        LD      DE,NBUFE
PNUM1:  LD      C,10
        CALL    DIV8
        ADD     A,'0'
        DEC     DE
        LD      (DE),A
        LD      A,H
        OR      L
        JR      NZ,PNUM1
        LD      HL,NBUFE
        OR      A
        SBC     HL,DE
        LD      B,L
        EX      DE,HL
        LD      DE,(POS)
        CALL    PRINT
        INC     E
        RET

REM:    DB      0
POS:    DW      0
NBUF:   DS      5
NBUFE:
        END
```

```text
CALL &H100
>
142.85
```

（実験）

## 次の回へ

数を画面に出せるようになったので、次はキーの状態を数で調べます。[9. キーを直接読む](09_KEYBOARD.md) では、ROM の `INKEY` と、キーの行列をポートから直接読む方法を扱い、同時押しや `BREAK` の扱いを覚えます。
