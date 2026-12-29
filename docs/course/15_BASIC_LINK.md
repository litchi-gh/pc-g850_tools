# 15. BASIC と組み合わせる

この回は、BASIC のプログラムと機械語を組み合わせて使う方法を扱います。BASIC のプログラムの中に機械語を持たせて `POKE` で入れ、`CALL` で呼び、決まった番地を通して値を渡します。さらに、BASIC の変数の形を知って、機械語から直接読み書きします。画面やキーの扱いは BASIC で手軽に書き、遅い所だけを機械語にする、という使い方ができるようになります。

[目次へ戻る](README.md)

## この回でできるようになること

- 機械語エリアが確保されているかを BASIC から調べられる
- 機械語を `DATA` に持つ BASIC のプログラムを作り、`POKE` で入れて確かめられる
- 決まった番地に `POKE` で値を置いて機械語に渡し、結果を `PEEK` で受け取れる
- BASIC の固定変数（`A`〜`Z`、`A$`〜`Z$`）を機械語から読み書きできる
- `CALL` の頁の指定と、呼ぶときの注意が分かる

## 15.0 この回の前に

| 項目 | 内容 |
|---|---|
| 置く番地 | `0100h` から。値の受け渡しには `01F0h`〜`01F7h` を使う |
| 確保 | モニタで `USER03FF`（[1 回](01_FIRST_PROGRAM.md) §1.5） |
| 入れ方 | この回は BASIC のプログラムの中の `POKE` で入れる（§15.2） |

BASIC の `CALL` の決まりは [機械語を実機で動かす](../analysis/11_MACHINE_CODE.md) §11.4、変数の形は [BASIC の内部形式](../analysis/18_BASIC_INTERNALS.md) §18.4、§18.5 にあります。

## 15.1 機械語エリアを確かめる

機械語エリアは、モニタの `USER` でしか確保できません。BASIC のプログラムからは確保できないので、使う前に確保されているかを調べます。

ROM は、機械語エリアの終わり + 1 の番地を `7FFEh`〜`7FFFh`（下位が先）に置いています（[機械語を実機で動かす](../analysis/11_MACHINE_CODE.md) §11.1。ユーザーガイド p.277、ROM）。

| 状態 | [`7FFEh`] |
|---|---|
| 確保していない | `0100h` |
| `USER03FF` | `0400h` |
| `USER07FF` | `0800h` |

BASIC で `PEEK &H7FFE+256*PEEK &H7FFF` を計算し、使う番地より大きいかを見ます。確保していないのに `0100h` から `POKE` すると、そこにある RAM ディスクや BASIC のプログラムを壊します（[機械語を実機で動かす](../analysis/11_MACHINE_CODE.md) §11.1 の注意）。

## 15.2 機械語を BASIC のプログラムに持たせる

機械語のバイトを `DATA` 文に書いておき、`READ` して `POKE` します。打ち間違いを見つけるために、全部のバイトの和（チェックサム）も比べます。

### DATA の行を作る

[1 回](01_FIRST_PROGRAM.md) §1.6 の `POKE` の行と同じように、PowerShell で BIN から作ります。`mul16.bin` のあるフォルダで打ちます。

```powershell
$b = [IO.File]::ReadAllBytes((Resolve-Path "mul16.bin"))
$n = 100
for ($i = 0; $i -lt $b.Length; $i += 8) {
  $m = [Math]::Min(8, $b.Length - $i)
  "{0} DATA {1}" -f $n, (($b[$i..($i + $m - 1)] | ForEach-Object { "&H{0:X2}" -f $_ }) -join ",")
  $n += 10
}
"{0} バイト、和 {1}" -f $b.Length, ($b | Measure-Object -Sum).Sum
```

100 行から 10 おきに、1 行 8 バイトずつの `DATA` の行と、バイト数と和が出ます（実験）。

```text
100 DATA &HED,&H4B,&HF0,&H01,&HED,&H5B,&HF2,&H01
110 DATA &HCD,&H13,&H01,&H22,&HF4,&H01,&HED,&H53
120 DATA &HF6,&H01,&HC9,&H21,&H00,&H00,&H3E,&H10
130 DATA &H29,&HCB,&H13,&HCB,&H12,&H30,&H04,&H09
140 DATA &H30,&H01,&H13,&H3D,&H20,&HF2,&HC9
39 バイト、和 3656
```

### ほかの入れ方

| 入れ方 | 向いている場面 | 確かめたか |
|---|---|---|
| `DATA` と `POKE`（この節） | BASIC のプログラムと 1 つにして持ち歩く | エミュレータで確かめた |
| `POKE` の行を RUN モードで打つ | 一度入れれば済むとき（[1 回](01_FIRST_PROGRAM.md) §1.6） | エミュレータで確かめた |
| `BSAVE M 始まり,終わり` と `BLOAD M` | 機械語エリアをカセットやもう 1 台の本体に保存し、読み戻す | エミュレータのカセット（WAV）で確かめた。実機では確かめていない（[実機へ送る](../tools/11_TRANSFER.md) §11.6） |
| モニタの `R`（Intel HEX を SIO で受ける） | PC から長いプログラムを送る | 確かめていない（[機械語モニタ](../manual/09_MONITOR.md) §9.3.6） |
| エミュレータのデバッグ画面の「BIN書込み」 | エミュレータで試すとき | エミュレータで確かめた（[13 回](13_DEBUG.md) §13.3） |

`BSAVE M` / `BLOAD M` は本体どうしやカセットのための形で、PC とのやりとりには使えません（ユーザーガイド p.179。[BASIC の命令](../manual/13_BASIC_COMMANDS.md)）。

## 15.3 決まった番地で値を渡す

BASIC の `CALL` には、値を渡す口も、値を受け取る口もありません。ROM は機械語から戻ったあと、レジスタを見ずに BASIC に戻ります（[機械語を実機で動かす](../analysis/11_MACHINE_CODE.md) §11.4.1。ROM）。そこで、機械語エリアの中に受け渡しの場所を決め、BASIC は `POKE` で置いて `PEEK` で読みます。

| 番地 | 中身 | BASIC で |
|---|---|---|
| `01F0h`〜`01F1h` | 1 つ目の数（下位が先） | `POKE &H1F0,A-256*INT (A/256),INT (A/256)` |
| `01F2h`〜`01F3h` | 2 つ目の数 | 同じ形 |
| `01F4h`〜`01F7h` | 結果（32 ビット、下位が先） | `PEEK &H1F4+256*PEEK &H1F5+65536*PEEK &H1F6+16777216*PEEK &H1F7` |

`POKE` で書けるのは 0〜255 なので、2 バイトの数は 256 で割った商（上位）と余り（下位）に分けます。機械語では `LD BC,(1F0H)` のように 2 バイトをまとめて読めます。

### 例 15-1: 16 ビット × 16 ビットの掛け算

BASIC から 0〜65535 の 2 つの数を受け取り、32 ビットの積を返す機械語です（`mul16.asm`）。[8 回](08_NUMBERS.md) の `MUL8` を 16 ビットに広げたもので、積の下の半分を HL、上の半分を DE に作ります。

```asm
; BASIC から渡された 2 つの数（0〜65535）を掛けて、32 ビットの積を返す（PC-G850 / g850asm）
; 受け渡しの場所（BASIC から POKE / PEEK する）
NUMA    EQU     01F0H           ; 2 バイト（下位が先）
NUMB    EQU     01F2H           ; 2 バイト
RESULT  EQU     01F4H           ; 4 バイト（下位が先）

        ORG     0100H

START:  LD      BC,(NUMA)
        LD      DE,(NUMB)
        CALL    MUL16           ; DE:HL = BC × DE
        LD      (RESULT),HL     ; 下の 2 バイト
        LD      (RESULT+2),DE   ; 上の 2 バイト
        RET

; DE:HL = BC × DE（符号なし 16 ビット × 16 ビット → 32 ビット）
; DE の上のビットから順に押し出しながら、空いた所に積の上の半分を作っていく
; 壊すもの: AF
MUL16:  LD      HL,0
        LD      A,16
MUL16A: ADD     HL,HL           ; DE:HL を 32 ビットとして左へ 1 ビット
        RL      E
        RL      D               ; 押し出された掛ける数のビットがキャリーへ
        JR      NC,MUL16B
        ADD     HL,BC           ; ビットが 1 なら BC を足す
        JR      NC,MUL16B
        INC     DE              ; 繰り上がりを上の半分へ
MUL16B: DEC     A
        JR      NZ,MUL16A
        RET
        END
```

```text
OK: 39 bytes, origin=0100h -> …\mul16.bin
```

`MUL16` は、DE に入っている掛ける数を上のビットから押し出しながら、空いた下のビットに積の上の半分を入れていきます。DE:HL を 32 ビットの 1 つの数として左へずらし（`ADD HL,HL` で HL を、`RL E` / `RL D` で HL から出たビットを DE へ）、押し出されたビットが 1 なら BC を足します。

この機械語を持たせた BASIC のプログラムです。PRO モードで打ちます。

```basic
5 IF PEEK &H7FFE+256*PEEK &H7FFF<&H200 THEN PRINT "USER?":END
10 S=0
20 FOR I=0 TO 38
30 READ X:POKE &H100+I,X:S=S+X
40 NEXT I
50 IF S<>3656 THEN PRINT "DATA ERROR":END
60 INPUT "A=";A,"B=";B
70 POKE &H1F0,A-256*INT (A/256),INT (A/256)
80 POKE &H1F2,B-256*INT (B/256),INT (B/256)
90 CALL &H100
95 PRINT PEEK &H1F4+256*PEEK &H1F5+65536*PEEK &H1F6+16777216*PEEK &H1F7
100 DATA &HED,&H4B,&HF0,&H01,&HED,&H5B,&HF2,&H01
110 DATA &HCD,&H13,&H01,&H22,&HF4,&H01,&HED,&H53
120 DATA &HF6,&H01,&HC9,&H21,&H00,&H00,&H3E,&H10
130 DATA &H29,&HCB,&H13,&HCB,&H12,&H30,&H04,&H09
140 DATA &H30,&H01,&H13,&H3D,&H20,&HF2,&HC9
```

| 行 | していること |
|---|---|
| 5 | 機械語エリアが `0200h` より前で終わっていたら（確保していない、または狭い）止める |
| 10〜50 | 39 バイトを `0100h` から入れ、和が 3656 でなければ止める |
| 60〜80 | 2 つの数を `01F0h` と `01F2h` に置く |
| 90 | 機械語を呼ぶ |
| 95 | 4 バイトの結果を数にして出す |

RUN モードで `RUN` して数を打った結果です（実験）。

| A | B | 出た答え | 正しい積 |
|---|---|---|---|
| 300 | 300 | `90000` | 90,000 |
| 1234 | 5678 | `7006652` | 7,006,652 |
| 65535 | 65535 | `4294836225` | 4,294,836,225 |

`120` 行の最後の `&H10` をわざと `&H11` に変えると `DATA ERROR`、`USER` を確保していない状態で動かすと `USER?` と出て止まりました（実験）。BASIC の数は 10 桁まで正しく持てるので（[BASIC の内部形式](../analysis/18_BASIC_INTERNALS.md) §18.4.3）、32 ビットの結果も正しく受け取れます。

## 15.4 BASIC の変数を機械語から読む

決まった番地を使わずに、BASIC の変数を機械語から直接読み書きすることもできます。いちばん扱いやすいのは**固定変数**（`A`〜`Z`、`A$`〜`Z$`）です。いつも同じ番地にあるからです（[BASIC の内部形式](../analysis/18_BASIC_INTERNALS.md) §18.5.1。実験、ROM）。

| 変数 | 番地 |
|---|---|
| `A`、`A$` | `78C8h` |
| `B`、`B$` | `78C0h` |
| 文字 c の変数 | `78C8h` − 8 × (c − `41h`) |
| `Z`、`Z$` | `7800h` |

1 つの変数は 8 バイトで、`A` と `A$` は同じ 8 バイトを使います。数が入っているか文字列が入っているかは、1 バイト目で分かります。

| 中身 | 8 バイト |
|---|---|
| 文字列 | `F5h` と、7 文字まで。足りない分は `00h`。`A$="HELLO"` は `F5 48 45 4C 4C 4F 00 00` |
| 数 | 指数と符号が 2 バイト、BCD の仮数 10 桁が 5 バイト、`00h`。`A=1234` は `00 30 12 34 00 00 00 00` |

数の形は次のとおりです（[BASIC の内部形式](../analysis/18_BASIC_INTERNALS.md) §18.4.1）。

| バイト | 上の 4 ビット | 下の 4 ビット |
|---|---|---|
| `+0` | 指数の百の位 | 指数の十の位 |
| `+1` | 指数の一の位 | 符号（0 が正、8 が負） |
| `+2`〜`+6` | 仮数の 1 桁目、3 桁目、… | 仮数の 2 桁目、4 桁目、… |

指数が e なら、仮数の初めの e + 1 桁が整数の部分です。1234 は 1.234 × 10³ なので、指数は 3、仮数は `12 34 00 00 00` です。指数が負のとき（1 より小さい数）は、1000 から引いた形（`99`、`9x` で始まる）で入っています。

2 文字の名前の変数や配列は、変数の領域（`76FFh` から下）に作られた順に並ぶので、場所が決まっていません（[BASIC の内部形式](../analysis/18_BASIC_INTERNALS.md) §18.5.2）。機械語から使うなら、固定変数にします。

### 例 15-2: A$ を逆さまにして B$ に入れる

```asm
; BASIC の A$ を逆さまにして B$ に入れる（PC-G850 / g850asm）
; 固定変数は 1 つ 8 バイト。文字列のときは F5h と 7 文字（足りない分は 00h）
VARA    EQU     78C8H           ; A と A$ の場所
VARB    EQU     78C0H           ; B と B$ の場所
STRMARK EQU     0F5H            ; 文字列の印

        ORG     0100H

START:  LD      HL,VARA
        LD      A,(HL)
        CP      STRMARK
        RET     NZ              ; A$ に文字列が入っていなければ何もしない
        INC     HL              ; 1 文字目
        LD      B,0             ; 長さを数える
LEN:    LD      A,(HL)
        OR      A
        JR      Z,LEN2          ; 00h で終わり
        INC     HL
        INC     B
        LD      A,B
        CP      7
        JR      C,LEN           ; 7 文字までで終わり
LEN2:   LD      DE,VARB
        LD      A,STRMARK
        LD      (DE),A          ; B$ を文字列にする
        INC     DE
        LD      C,7             ; 書く場所は 7 バイト
        LD      A,B
        OR      A
        JR      Z,PAD           ; 空の文字列
REV:    DEC     HL              ; A$ の後ろから
        LD      A,(HL)
        LD      (DE),A          ; B$ の前から
        INC     DE
        DEC     C
        DJNZ    REV
PAD:    LD      A,C
        OR      A
        RET     Z
        XOR     A
PAD1:   LD      (DE),A          ; 残りを 00h で埋める
        INC     DE
        DEC     C
        JR      NZ,PAD1
        RET
        END
```

```text
OK: 51 bytes, origin=0100h -> …\reverse.bin
```

RUN モードで打った結果です（実験）。

```text
A$="HELLO"
HELLO
CALL &H100
PRINT "[";B$;"]"
[OLLEH]
>
```

| `A$` | `B$` の 8 バイト |
|---|---|
| `"HELLO"` | `F5 4F 4C 4C 45 48 00 00` |
| `"ABCDEFG"` | `F5 47 46 45 44 43 42 41` |
| `""` | `F5 00 00 00 00 00 00 00` |

（実験）`A` に数を入れたときは、1 バイト目が `F5h` でないので何もせずに戻り、`B$` は前のままでした（実験）。

### 例 15-3: A を整数にする

`A` の数を読み、0〜65535 の整数（小数は切り捨て）にして `01F0h` に置きます。負の数、65536 以上、文字列のときは `01F2h` に 1 を置きます（`bcdint.asm`）。

```asm
; BASIC の変数 A（数）を読み、0〜65535 の整数にして返す（PC-G850 / g850asm）
; 数の 8 バイト: +0 指数の百・十の位、+1 上 4 ビット = 指数の一の位、下 4 ビット = 符号（0 が正、8 が負）
;              +2〜+6 仮数の 10 桁（BCD）。+2 の上 4 ビットが 1 桁目
VARA    EQU     78C8H           ; A の場所
RESULT  EQU     01F0H           ; 2 バイト（下位が先）
FLAG    EQU     01F2H           ; 0 = できた、1 = 範囲の外（負、65536 以上、文字列）

        ORG     0100H

START:  LD      HL,0
        XOR     A
        LD      (FLAG),A
        LD      IX,VARA
        LD      A,(IX+0)
        CP      0F5H
        JR      Z,BAD           ; 文字列が入っている
        LD      A,(IX+2)
        OR      A
        JR      Z,DONE          ; 1 桁目が 0 なら 0（数の 0 は 8 バイトとも 00h）
        LD      A,(IX+1)
        AND     0FH
        JR      NZ,BAD          ; 負の数
        LD      A,(IX+0)
        OR      A
        JR      Z,EXP           ; 指数は 0〜9
        CP      90H
        JR      NC,DONE         ; 指数が負（1 より小さい）なら 0
        JR      BAD             ; 指数が 10 以上
EXP:    LD      A,(IX+1)
        RRCA
        RRCA
        RRCA
        RRCA
        AND     0FH             ; 指数（0〜9）
        CP      5
        JR      NC,BAD          ; 6 桁以上
        INC     A
        LD      B,A             ; 整数の部分の桁数
        LD      DE,VARA+2       ; 仮数の 1 バイト目
        LD      C,0             ; 0 なら上 4 ビット、1 なら下 4 ビットを読む
DLOOP:  LD      A,(DE)
        BIT     0,C
        JR      NZ,LOWER
        RRCA                    ; 上 4 ビットを下へ
        RRCA
        RRCA
        RRCA
        JR      DIGIT
LOWER:  INC     DE              ; 下 4 ビットを読んだら次のバイトへ
DIGIT:  AND     0FH             ; 1 桁（0〜9）
        PUSH    BC
        LD      B,H             ; HL = HL × 10 + A。あふれたら範囲の外
        LD      C,L
        ADD     HL,HL           ; × 2
        JR      C,BADPOP
        ADD     HL,HL           ; × 4
        JR      C,BADPOP
        ADD     HL,BC           ; × 5
        JR      C,BADPOP
        ADD     HL,HL           ; × 10
        JR      C,BADPOP
        LD      C,A
        LD      B,0
        ADD     HL,BC
        JR      C,BADPOP
        POP     BC
        INC     C               ; 上と下を入れ替える
        DJNZ    DLOOP           ; 小数の部分は読まない（切り捨て）
DONE:   LD      (RESULT),HL
        RET
BADPOP: POP     BC
BAD:    LD      A,1
        LD      (FLAG),A
        LD      HL,0
        JR      DONE
        END
```

```text
OK: 117 bytes, origin=0100h -> …\bcdint.bin
```

BCD の仮数を 1 桁ずつ取り出し、「前の値 × 10 + 次の桁」をくり返して 2 進にします。× 10 は「2 倍、2 倍、元の数を足す、2 倍」で、どこかでキャリーが出たら 65535 を超えたとして止めます。

`A=4321` のあと `CALL &H100` して、`PRINT PEEK &H1F0+256*PEEK &H1F1;PEEK &H1F2` と打つと `4321` と `0` が出ました。いろいろな値で試した結果です（実験）。

| `A` | `01F0h` の値 | `01F2h` |
|---|---|---|
| `12345` | 12345 | 0 |
| `0` | 0 | 0 |
| `65535` | 65535 | 0 |
| `3.99` | 3 | 0 |
| `0.5` | 0 | 0 |
| `65536`、`99999` | 0 | 1 |
| `-3`、`-0.5` | 0 | 1 |
| `A$="AB"` | 0 | 1 |

BASIC に整数を渡すだけなら §15.3 の `POKE` で足ります。この形は、BASIC の側で値を `POKE` に分けたくないとき（`A` に入れて `CALL` するだけで済ませたいとき）に便利です。

### 書くときの注意

機械語から変数に書くときは、形を守ります。文字列なら 1 バイト目を `F5h` にし、使わない所を `00h` で埋めます。数を書くなら 8 バイトの BCD の形に組み立てる必要があります。形の合わない値を書くと、BASIC が読んだときに `ERROR 91` などになります（[BASIC の内部形式](../analysis/18_BASIC_INTERNALS.md) §18.5.1）。固定変数は `RUN` では消えず、`CLEAR` で 0 になります（[BASIC の内部形式](../analysis/18_BASIC_INTERNALS.md) §18.5.7）。

## 15.5 CALL の頁

`CALL` には `CALL #頁,番地` の形もあります（[BASIC の命令](../manual/13_BASIC_COMMANDS.md)、[機械語を実機で動かす](../analysis/11_MACHINE_CODE.md) §11.4.1）。

| 項目 | 内容 |
|---|---|
| 頁 | `C000h`〜`FFFFh` に見せる ROM の頁。1〜17（`#0`、`#18` は `ERROR 33`）。省くと 1 |
| 働き | 頁をポート `69h` に出してから番地を呼び、戻ったら頁を 1 に戻す |
| RAM の機械語 | `0100h` などの RAM には関係しない。`CALL #5,&H100` も `CALL &H100` と同じに動いた（実験） |

ユーザーガイド（p.181）は頁を 0〜7、省くと 0 と書いていて、手元の ROM とは合いません（[機械語を実機で動かす](../analysis/11_MACHINE_CODE.md) §11.4.1）。頁の指定は、ROM の頁の中の処理を BASIC から直接呼ぶためのものです。ROM のルーチンを使いたいときは、頁を自分で切り替える呼び出し口（`BC00h`〜`BFFFh`）を機械語から呼ぶほうが安全です（[ROM のエントリ](../analysis/09_ROM_ENTRIES.md) §9.0）。

## 15.6 呼ぶときの注意

| 注意 | わけ |
|---|---|
| RUN モードで直接打つときは、`CALL` を行の最後に置く | `CALL &H100:PRINT 1` は `ERROR 10` になった。プログラムの中なら続けられる（[機械語を実機で動かす](../analysis/11_MACHINE_CODE.md) §11.4.1。実験） |
| `RET` で戻り、SP は入ったときと同じにする | ずれると暴走する（[13 回](13_DEBUG.md) §13.7.2） |
| 割り込みは止めたまま戻る | 入ったときは止まっている（[機械語を実機で動かす](../analysis/11_MACHINE_CODE.md) §11.5.3） |
| AF、BC、DE、HL、IX、IY は壊してよい | ROM が `CALL` のあとに IX を戻す（[機械語を実機で動かす](../analysis/11_MACHINE_CODE.md) §11.5.1。ROM、実験） |
| 機械語エリアの外に書かない | 書いてよいのは、形の分かった固定変数など、決まった所だけ |
| 結果は画面の 2 行目から下に出す | 戻ったあと BASIC が次の行に書く（[1 回](01_FIRST_PROGRAM.md) §1.6） |
| `BREAK` で抜けるときは離されるまで待つ | 押されたまま戻ると `BREAK IN` で止まる（[9 回](09_KEYBOARD.md) §9.6） |
| `INPUT` などのあとに呼ぶときは、キーが離されているとは限らない | `RETURN` がまだ押されていることがある（[9 回](09_KEYBOARD.md) の練習 2） |

## 15.7 よくある間違い

| 起きたこと | 原因 | 直し方 |
|---|---|---|
| `POKE` したら BASIC のプログラムが壊れた | `USER` を確保していない | 15.1 の行 5 のように調べる |
| `DATA ERROR` | `DATA` の打ち間違い | PowerShell で作った行と見比べる |
| 結果が 256 で割った余りになる | 2 バイトの上のバイトを読んでいない | `PEEK 下+256*PEEK 上` |
| `POKE` で `ERROR 33` | 256 以上を `POKE` した | 256 で割った商と余りに分ける |
| 変数を読んだつもりが、でたらめな値 | 2 文字の名前の変数を、決まった番地にあると思った | 固定変数を使う |
| 変数に書いたら `ERROR 91` | 数の入っていた所に文字列の形で書いた（またはその逆） | 1 バイト目（`F5h` か）を合わせる |
| `CALL &H100:PRINT …` が `ERROR 10` | 直接打った行で `CALL` の後ろに文を続けた | 行を分ける |

## 15.8 練習問題

1. 例 15-3 に足して、`A` を 2 進にしたときの 1 のビットの数を `01F3h` に置くようにしてください。
2. `B$` を使わずに、`A$` そのものを逆さまにしてください。

### 答え

**1.** 結果の HL を 16 回左へずらし、出てきたキャリーを `ADC A,0` で足していきます。`DONE` の所を次のように変え、`BITS EQU 01F3H` を足します。範囲の外のときは HL = 0 なので、0 が入ります。

```asm
DONE:   LD      (RESULT),HL
        LD      B,16            ; 16 ビットを順に調べる
        XOR     A               ; 数え始め
CNT1:   ADD     HL,HL           ; いちばん上のビットをキャリーへ
        ADC     A,0             ; キャリーを足す
        DJNZ    CNT1
        LD      (BITS),A
        RET
```

| `A` | 2 進 | `PEEK &H1F3` |
|---|---|---|
| 255 | `11111111` | 8 |
| 65535 | 1 が 16 個 | 16 |
| 4321 | `1000011100001` | 5 |
| 1024 | `10000000000` | 1 |
| 0 | `0` | 0 |

（実験）

**2.** 文字列の前と後ろから 1 文字ずつ入れ替え、真ん中まで来たら終わります。入れ替える回数は長さ ÷ 2 です。

```asm
; 練習 15-2 の答え: A$ をその場で逆さまにする
VARA    EQU     78C8H           ; A$ の場所
STRMARK EQU     0F5H

        ORG     0100H

START:  LD      HL,VARA
        LD      A,(HL)
        CP      STRMARK
        RET     NZ              ; 文字列でなければ何もしない
        INC     HL
        LD      D,H             ; DE = 1 文字目
        LD      E,L
        LD      B,0             ; 長さ
LEN:    LD      A,(HL)
        OR      A
        JR      Z,LEN2
        INC     HL
        INC     B
        LD      A,B
        CP      7
        JR      C,LEN
LEN2:   SRL     B               ; 入れ替える回数 = 長さ ÷ 2
        RET     Z
SWAP:   DEC     HL              ; HL = 後ろから、DE = 前から
        LD      A,(DE)
        LD      C,(HL)
        LD      (HL),A
        LD      A,C
        LD      (DE),A
        INC     DE
        DJNZ    SWAP
        RET
        END
```

| `A$` | `CALL &H100` のあとの `PRINT A$` |
|---|---|
| `"ABCDEFG"` | `GFEDCBA` |
| `"HELLO"` | `OLLEH` |
| `"AB"` | `BA` |
| `"X"` | `X` |
| `""` | （空） |

（実験）長さが奇数のときは、真ん中の文字はそのまま残ります。

## この講座のおわりに

15 回で、機械語を書いて動かし、数を出し、キーと液晶と音を直接扱い、ゲームを作り、間違いを見つけ、速くし、BASIC と組み合わせるところまで来ました。ここから先は、次の資料が役に立ちます。

| 知りたいこと | 資料 |
|---|---|
| 命令の全部 | [Z80 の命令](../analysis/14_Z80_INSTRUCTIONS.md)、[オペコード表](../analysis/15_Z80_OPCODES.md) |
| よく使う書き方の一覧 | [Z80 の書き方](../analysis/16_Z80_PROGRAMMING.md) |
| ROM のルーチンの全部 | [ROM のエントリ](../analysis/09_ROM_ENTRIES.md)、[主なルーチン](../analysis/17_ROM_ROUTINES.md) |
| BASIC の中のしくみ | [BASIC の内部形式](../analysis/18_BASIC_INTERNALS.md)、[BASIC インタプリタ](../analysis/19_BASIC_INTERPRETER.md) |
| PC で作って実機へ送る | [作って動かす流れ](../tools/03_WORKFLOW.md) |
