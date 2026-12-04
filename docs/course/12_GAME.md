# 12. 小さなゲームを作る

この回は、ここまでの回で覚えたキー、液晶、音に乱数を加えて、小さなゲームを 1 本作ります。題は「いわよけ」で、上から落ちてくる岩を `←` `→` でよけ続けるゲームです。この講座のために考えたもので、ほかのゲームをまねたものではありません。全部のソースを載せ、作る順番、1 コマの流れ、速さの見積もり、エミュレータで動いた様子を説明します。

[目次へ戻る](README.md)

## この回でできるようになること

- 「キーを読む、動かす、描く、待つ」をくり返すゲームの形が分かる
- 盤の状態をメモリの表に持ち、表から画面を描ける
- 疑似乱数を作り、種を決められる
- 1 コマの時間を見積もり、速さを調整できる
- 大きなプログラムを少しずつ作って確かめる順番が分かる

## 12.0 遊び方

| 項目 | 内容 |
|---|---|
| 画面 | 左の 120 ドットが盤（横 15 ます × 縦 6 ます、1 ますは 8 × 8 ドット）。右の 4 桁が点 |
| 自分 | いちばん下の行の船。`←` `→` で 1 ますずつ動く |
| 岩 | 一定の間隔で 1 行ずつ落ちてくる。いちばん上の行には、毎回 1 つか 2 つの岩が乱数の場所に出る |
| 点 | 岩が 1 行落ちるたびに 1 点。16 点ごとに落ちるのが速くなる |
| 終わり | 自分のますに岩が来たら `GAME OVER`。`SPACE` でもう 1 回、`BREAK` で BASIC に戻る |

![遊んでいる途中の画面（エミュレータ、7 点）](../images/screens/game.png)

## 12.1 動かし方

プログラムは 786 バイトあり、`0100h`〜`0411h` を使います。ほかの回の `USER03FF` では足りないので、モニタで `USER07FF` を確保します。入れ方は [1. はじめての機械語](01_FIRST_PROGRAM.md) §1.6 と同じで、`POKE` の行は 50 行になります。エミュレータなら、デバッグ画面（`Ctrl`+`D`）の「BIN書込み」で `0100h` に `iwayoke.bin` を書き込むと 1 回で入ります（[13. デバッグ](13_DEBUG.md) §13.3）。

```powershell
g850asm iwayoke.asm -l iwayoke.lst -s iwayoke.sym
```

```text
OK: 786 bytes, origin=0100h -> …\iwayoke.bin
```

RUN モードで `CLS` のあと `CALL &H100` と打つと、題の画面が出ます（実験）。

```text

        IWAYOKE

      SPACE:START
      BREAK:END
```

## 12.2 1 コマの流れ

ゲームは、短い時間（**コマ**）ごとに同じ仕事をくり返します。1 コマで画面を 1 枚作り、少しずつ違う画面を続けて見せると、動いているように見えます。

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  T["TITLE<br>題を出し、SPACE を待つ<br>待つ間に乱数の種を回す"] --> G["GAME<br>盤を空に、点を 0 に"]
  G --> F["FRAME<br>BREAK を見る"]
  F --> K["← → を読んで自分を動かす"]
  K --> H1{"HIT<br>岩に当たったか"}
  H1 -->|当たり| O["OVER<br>GAME OVER、音"]
  H1 -->|まだ| C{"TICK を 1 減らして<br>0 になったか"}
  C -->|いいえ| D["DRAW、SHOWSC<br>盤と点を描く"]
  C -->|はい| L["FALL、UP1、音<br>岩を落とし、点を足す"]
  L --> H2{"HIT"}
  H2 -->|当たり| O
  H2 -->|まだ| D
  D --> W["WAIT<br>残りの時間を待つ"]
  W --> F
  O --> S{"SPACE か BREAK"}
  S -->|SPACE| G
  S -->|BREAK| Q["QUIT<br>画面を消して RET"]
  F -->|BREAK| Q
```

岩は毎コマ落ちるのではなく、`TICK` を毎コマ 1 ずつ減らし、0 になったコマだけ 1 行落ちます。`TICK` に入れ直す値 `SPEED` を小さくすると、岩が速く落ちます。自分はキーを押していれば毎コマ 1 ます動くので、岩の速さに関係なく動けます。

## 12.3 変数

ゲームの状態は全部メモリに置きます。レジスタは ROM のルーチンやサブルーチンで壊れるので、コマをまたいで覚えておく値には使いません。

| 名前 | 大きさ | 中身 |
|---|---|---|
| `FIELD` | 90 バイト | 盤。15 バイトずつ 6 行。0 が空、1 が岩。行 0 がいちばん上 |
| `PX` | 1 | 自分の列（0〜14） |
| `SCORE` | 2 | 点 |
| `SPEED` | 1 | 岩が 1 行落ちるまでのコマ数（6 から始めて 2 まで） |
| `TICK` | 1 | 次に岩が落ちるまでの残りのコマ数 |
| `SEED` | 2 | 乱数の種 |
| `HALF` | 2 | `TONE` が使う半周期の長さ |
| `SBUF` | 4 | 点を 10 進の文字にする所 |

盤の r 行 c 列は `FIELD` + 15 × r + c にあります。自分のますは `FIELD` + 15 × 5 + `PX` です（`HIT`）。

## 12.4 全部のソース

```asm
; いわよけ（IWAYOKE）: 上から落ちてくる岩を ← → でよけるゲーム（PC-G850 / g850asm）
; 動かし方: MON で USER07FF、CLS、CALL &H100。SPACE で始める、BREAK で終わる

PUTCHRS EQU     0BFEEH          ; A の文字を B 個、D 行 E 桁から出す
PRINT   EQU     0BFF1H          ; HL からの B 文字を D 行 E 桁から出す
YLINES  EQU     790DH           ; ROM が持つ表示開始ライン ÷ 8

COLS    EQU     15              ; 盤の横のます（8 ドットずつ、x = 0〜119）
ROWS    EQU     6               ; 盤の縦のます（文字の行 0〜5）
PROW    EQU     ROWS-1          ; 自分のいる行

        ORG     0100H

; ---------------- はじめ: 題を出して SPACE を待つ ----------------
START:  DI
TITLE:  CALL    CLS
        LD      HL,MTITLE
        LD      B,7
        LD      DE,0108H        ; 1 行目 8 桁
        CALL    PRINT
        LD      HL,MSTART
        LD      B,11
        LD      DE,0306H
        CALL    PRINT
        LD      HL,MEND
        LD      B,9
        LD      DE,0406H
        CALL    PRINT
TWAIT:  LD      HL,SEED         ; 待っている間、種を回しておく
        INC     (HL)
        CALL    BRKCHK
        JP      C,QUIT
        LD      A,08H           ; 行 3
        CALL    KEYROW
        AND     20H             ; SPACE
        JR      Z,TWAIT
        LD      A,R             ; 押した瞬間の R も混ぜる
        LD      HL,SEED+1
        XOR     (HL)
        OR      01H             ; 種が 0 にならないように
        LD      (HL),A

; ---------------- ゲームの準備 ----------------
GAME:   CALL    CLS
        LD      HL,FIELD        ; 盤を空にする
        LD      B,ROWS*COLS
GCLR:   LD      (HL),0
        INC     HL
        DJNZ    GCLR
        LD      A,COLS/2
        LD      (PX),A          ; 自分は真ん中
        LD      HL,0
        LD      (SCORE),HL
        LD      A,6
        LD      (SPEED),A       ; 岩が 1 ます落ちるまでのコマ数
        LD      (TICK),A

; ---------------- 1 コマの流れ ----------------
FRAME:  CALL    BRKCHK          ; BREAK で終わり
        JP      C,QUIT
        LD      A,10H           ; 行 4: ←（列 0）、→（列 1）
        CALL    KEYROW
        LD      C,A
        LD      HL,PX
        BIT     0,C
        JR      Z,FR1
        LD      A,(HL)          ; ←
        OR      A
        JR      Z,FR1
        DEC     (HL)
FR1:    BIT     1,C
        JR      Z,FR2
        LD      A,(HL)          ; →
        CP      COLS-1
        JR      NC,FR2
        INC     (HL)
FR2:    CALL    HIT             ; 岩のますへ動いたら当たり
        JR      C,OVER
        LD      HL,TICK
        DEC     (HL)
        JR      NZ,FR3
        LD      A,(SPEED)
        LD      (HL),A
        CALL    FALL            ; 岩を 1 ます落とす
        CALL    UP1             ; 点を足し、速さを変える
        LD      HL,40           ; 短い「ピッ」
        LD      DE,6
        CALL    TONE
        CALL    HIT             ; 落ちてきた岩に当たったか
        JR      C,OVER
FR3:    CALL    DRAW
        CALL    SHOWSC
        CALL    WAIT
        JR      FRAME

; ---------------- 当たったとき ----------------
OVER:   CALL    DRAW
        CALL    SHOWSC          ; 最後の点も出す
        LD      A,(PX)          ; 自分のますに「ぶつかった」絵
        ADD     A,A
        ADD     A,A
        ADD     A,A
        LD      E,A             ; x = 列 × 8
        LD      D,PROW
        CALL    SETPOS
        LD      HL,CRASH
        LD      B,8
OV0:    LD      A,(HL)
        CALL    LCDDAT
        INC     HL
        DJNZ    OV0
        LD      HL,MOVER
        LD      B,9
        LD      DE,0203H        ; 2 行目 3 桁に GAME OVER
        CALL    PRINT
        LD      HL,100          ; 低くなっていく音
OV1:    PUSH    HL
        LD      DE,12
        CALL    TONE
        POP     HL
        LD      DE,40
        ADD     HL,DE
        LD      A,H
        CP      3               ; N が 300h を超えるまで
        JR      C,OV1
OVW:    CALL    BRKCHK          ; SPACE でもう 1 回、BREAK で終わり
        JR      C,QUIT
        LD      A,08H
        CALL    KEYROW
        AND     20H
        JR      Z,OVW
        JP      GAME

QUIT:   CALL    BRKUP           ; BREAK が離されるまで待つ
        CALL    CLS
        RET

; ---------------- 盤 ----------------
; 自分のますに岩があれば キャリー = 1。壊すもの: AF、DE、HL
HIT:    LD      HL,FIELD+PROW*COLS
        LD      A,(PX)
        LD      E,A
        LD      D,0
        ADD     HL,DE
        LD      A,(HL)
        OR      A
        RET     Z               ; キャリー = 0
        SCF
        RET

; 岩を 1 行下へずらし、いちばん上の行に新しい岩を置く。壊すもの: AF、BC、DE、HL
FALL:   LD      HL,FIELD+(ROWS-1)*COLS-1        ; 下から 2 行目の終わり
        LD      DE,FIELD+ROWS*COLS-1            ; いちばん下の行の終わり
        LD      BC,(ROWS-1)*COLS
        LDDR                    ; 後ろから写すので重なっても大丈夫
        LD      HL,FIELD        ; いちばん上の行を空に
        LD      B,COLS
FALL1:  LD      (HL),0
        INC     HL
        DJNZ    FALL1
        CALL    RND15           ; 岩を 1 つ
        CALL    PUTROCK
        CALL    RND8
        AND     03H             ; 4 回に 1 回、もう 1 つ
        RET     NZ
        CALL    RND15
                                ; PUTROCK へそのまま進む
; いちばん上の行の A 番目に岩を置く
PUTROCK:LD      HL,FIELD
        LD      E,A
        LD      D,0
        ADD     HL,DE
        LD      (HL),1
        RET

; 点を 1 足す。16 点ごとに速くする（いちばん速くて 2 コマ）
UP1:    LD      HL,(SCORE)
        INC     HL
        LD      (SCORE),HL
        LD      A,L
        AND     0FH
        RET     NZ
        LD      HL,SPEED
        LD      A,(HL)
        CP      3
        RET     C
        DEC     (HL)
        RET

; ---------------- 乱数 ----------------
; 16 ビットの LFSR を 8 回進め、A に 0〜255 を返す。壊すもの: AF、B、HL
RND8:   LD      HL,(SEED)
        LD      B,8
RND8A:  SRL     H               ; 右へ 1 ビット。出たビットはキャリーへ
        RR      L
        JR      NC,RND8B
        LD      A,H             ; 出たビットが 1 なら B400h を XOR
        XOR     0B4H
        LD      H,A
RND8B:  DJNZ    RND8A
        LD      (SEED),HL
        LD      A,L
        RET

; A に 0〜14 を返す。壊すもの: AF、B、HL
RND15:  CALL    RND8
RND15A: CP      COLS
        RET     C
        SUB     COLS
        JR      RND15A

; ---------------- 描く ----------------
; 盤の全部と自分を描く。壊すもの: AF、BC、DE、HL
DRAW:   LD      HL,FIELD
        LD      D,0             ; 行
DRAW1:  LD      E,0             ; x = 0
        CALL    SETPOS
        LD      C,0             ; 列
DRAW2:  PUSH    HL
        LD      A,(HL)
        OR      A
        LD      HL,ROCK
        JR      NZ,DRAW3        ; 岩
        LD      HL,BLANK
        LD      A,D
        CP      PROW
        JR      NZ,DRAW3
        LD      A,(PX)
        CP      C
        JR      NZ,DRAW3
        LD      HL,SHIP         ; 自分
DRAW3:  LD      B,8
DRAW4:  LD      A,(HL)
        CALL    LCDDAT          ; 列は自動で進む
        INC     HL
        DJNZ    DRAW4
        POP     HL
        INC     HL
        INC     C
        LD      A,C
        CP      COLS
        JR      C,DRAW2
        INC     D
        LD      A,D
        CP      ROWS
        JR      C,DRAW1
        RET

; 点を右の 4 桁（0 行 20 桁）に出す。壊すもの: AF、BC、DE、HL
SHOWSC: LD      HL,(SCORE)
        LD      DE,SBUF
        LD      BC,-1000
        CALL    DIGIT
        LD      BC,-100
        CALL    DIGIT
        LD      BC,-10
        CALL    DIGIT
        LD      A,L
        ADD     A,'0'
        LD      (DE),A
        LD      HL,SBUF
        LD      B,4
        LD      DE,0014H        ; 0 行 20 桁
        JP      PRINT
DIGIT:  LD      A,'0'-1
DIGIT1: INC     A
        ADD     HL,BC
        JR      C,DIGIT1
        SBC     HL,BC
        LD      (DE),A
        INC     DE
        RET

; 画面を空白で消す（ROM）。壊すもの: AF、BC、DE、HL
CLS:    LD      A,' '
        LD      B,144
        LD      DE,0
        JP      PUTCHRS

; 書く場所を決める。D = 行、E = x。壊すもの: AF
SETPOS: LD      A,(YLINES)
        ADD     A,D
        AND     07H
        OR      0B0H
        CALL    LCDCMD
        LD      A,E
        AND     0FH
        CALL    LCDCMD
        LD      A,E
        RRCA
        RRCA
        RRCA
        RRCA
        AND     0FH
        OR      10H
LCDCMD: PUSH    AF
LCDC1:  IN      A,(40H)
        RLCA
        JR      C,LCDC1
        POP     AF
        OUT     (40H),A
        RET
LCDDAT: PUSH    AF
LCDD1:  IN      A,(40H)
        RLCA
        JR      C,LCDD1
        POP     AF
        OUT     (41H),A
        RET

; ---------------- キーと時間 ----------------
; A = 行のビット → A = 列のビット。壊すもの: AF、B
KEYROW: OUT     (11H),A
        LD      B,146
KEYW:   DJNZ    KEYW
        IN      A,(10H)
        PUSH    AF
        XOR     A
        OUT     (11H),A
        POP     AF
        RET

; BREAK が押されていれば キャリー = 1。壊すもの: AF
BRKCHK: IN      A,(1FH)
        RLCA
        RET

; BREAK が離されるまで待つ。壊すもの: AF
BRKUP:  CALL    BRKCHK
        JR      C,BRKUP
        RET

; 1 コマの残りを待つ（約 80 ミリ秒、8 MHz のとき）。壊すもの: AF、BC
WAIT:   LD      C,190
WAIT1:  LD      B,0
WAIT2:  DJNZ    WAIT2           ; 3323 ステート
        DEC     C
        JR      NZ,WAIT1
        RET

; 四角い波を DE 回出す。HL = 半周期の長さ。壊すもの: AF、BC、DE
TONE:   LD      (HALF),HL
TONE1:  IN      A,(18H)
        OR      0C0H
        OUT     (18H),A
        LD      BC,(HALF)
TONE2:  DEC     BC
        LD      A,B
        OR      C
        JR      NZ,TONE2
        IN      A,(18H)
        AND     3FH
        OUT     (18H),A
        LD      BC,(HALF)
TONE3:  DEC     BC
        LD      A,B
        OR      C
        JR      NZ,TONE3
        DEC     DE
        LD      A,D
        OR      E
        JR      NZ,TONE1
        RET

; ---------------- データ ----------------
MTITLE: DB      "IWAYOKE"
MSTART: DB      "SPACE:START"
MEND:   DB      "BREAK:END"
MOVER:  DB      "GAME OVER"
ROCK:   DB      18H,3CH,7EH,7FH,7FH,7EH,3CH,18H
SHIP:   DB      70H,38H,1CH,7FH,7FH,1CH,38H,70H
CRASH:  DB      49H,2AH,1CH,0FCH,1FH,1CH,2AH,41H
BLANK:  DB      0,0,0,0,0,0,0,0

SEED:   DW      1234H           ; 乱数の種
HALF:   DW      0
SCORE:  DW      0
PX:     DB      0               ; 自分の列（0〜14）
SPEED:  DB      0
TICK:   DB      0
SBUF:   DS      4
FIELD:  DS      ROWS*COLS       ; 盤（0 = 空、1 = 岩）。行 0 が上
        END
```

## 12.5 部品の説明

### キー（KEYROW、BRKCHK）

[9. キーを直接読む](09_KEYBOARD.md) の `KEYROW` そのままです。`←` と `→` は同じ行 4 にあるので、1 回読めば両方分かります。両方押したときは `←` で 1 つ戻って `→` で 1 つ進み、動きません。`BREAK` は `1Fh` のビット 7 を `RLCA` でキャリーに出して調べ、抜ける前に `BRKUP` で離されるのを待ちます（[9 回](09_KEYBOARD.md) §9.6）。

### 盤を落とす（FALL）

5 行分（75 バイト）を 1 行下へ写します。写す元と先が重なっているので、後ろから写す `LDDR` を使います。前から写す `LDIR` だと、写した行をまた写してしまい、全部の行が同じになります。そのあと、いちばん上の行を空にして、乱数の列に岩を置きます。

### 乱数（RND8、RND15）

機械語には乱数の命令がないので、決まった計算で「でたらめに見える」数の列を作ります（**疑似乱数**）。ここでは 16 ビットの LFSR（線形帰還シフトレジスタ）を使います。

| 手順 | 命令 |
|---|---|
| HL を右へ 1 ビットずらす | `SRL H` / `RR L` |
| 押し出されたビットが 1 なら、H を `B4h` と XOR する | `JR NC` / `XOR 0B4H` |

これを 1 回すると、種は 0 以外の 65,535 通りを全部まわってから元に戻ります（B400h はそうなるように選んだ値）。1 回では下のビットが 1 つずれるだけで前の値と似ているので、8 回進めてから L を使っています。`RND15` は、0〜255 から 15 を引けるだけ引いて 0〜14 にします。少しかたよりますが、ゲームには十分です。

### 種を決める

種がいつも同じだと、毎回同じ順に岩が落ちてきます。題の画面で `SPACE` を待っている間、`SEED` の下のバイトを回し続け、押した瞬間に Z80 の R レジスタ（命令を実行するたびに増える）を上のバイトに混ぜます。人が `SPACE` を押すまでの時間は毎回違うので、種も毎回変わります。LFSR は種が 0 だと 0 のまま動かないので、`OR 01H` で 0 にならないようにしています。

### 描く（DRAW、SETPOS、LCDDAT）

[10. 液晶に直接描く](10_LCD.md) の 8 × 8 ドットの絵の描き方です。1 行ごとに `SETPOS` で左端を決めると、あとは 15 ます × 8 バイトを続けて書くだけで、列は自動で右へ進みます。毎コマ盤の全部を描き直すので、前のコマの絵を消す処理は要りません。

| 絵 | 8 バイト | 使う所 |
|---|---|---|
| `ROCK` | `18 3C 7E 7F 7F 7E 3C 18` | 岩 |
| `SHIP` | `70 38 1C 7F 7F 1C 38 70` | 自分（上向き） |
| `CRASH` | `49 2A 1C FC 1F 1C 2A 41` | 当たったとき |
| `BLANK` | 全部 0 | 空のます |

### 点（SHOWSC）と画面を消す（CLS）

点は [8. 数を表示する](08_NUMBERS.md) の引き算の繰り返しを 4 桁にしたもので、ROM の `PRINT` で 0 行 20 桁に出します。`PRINT` も `790Dh` を足して描くので、自分で描いた盤とずれません。画面を消すのは ROM の `PUTCHRS`（`BFEEh`）で、空白を 144 個出しています（[ROM のエントリ](../analysis/09_ROM_ENTRIES.md) §9.4.1）。

### 音（TONE）

[11. 音を鳴らす](11_SOUND.md) の `TONE` から、`BREAK` を見る所を除いたものです。岩が落ちるたびに N = 40（8 MHz で約 3.6 kHz）を 6 波、約 1.7 ミリ秒だけ鳴らします。`GAME OVER` では N を 100 から 40 ずつ増やして、だんだん低くなる音にしています。

## 12.6 速さの見積もり

エミュレータで、`FRAME` に来てから次に `FRAME` に来るまでのステート数を数えました（実験）。

| 部分 | ステート数 | 8 MHz での時間 |
|---|---|---|
| 1 コマ（岩が落ちないコマ） | 733,878 | 約 91.7 ミリ秒 |
| 1 コマ（岩が落ちるコマ） | 750,401 | 約 93.8 ミリ秒 |
| そのうち `DRAW` | 90,048 | 約 11 ミリ秒 |
| そのうち `WAIT` | 約 636,000（命令から計算） | 約 80 ミリ秒 |

1 秒に約 11 コマです。時間のほとんどは `WAIT` の待ちなので、描く所を増やしても、`WAIT` の `LD C,190` を減らせば同じ速さに保てます。`SPEED` が 6 のときは岩が約 0.55 秒に 1 行、2 になると約 0.19 秒に 1 行落ちます。

岩を数えて落ちる速さを確かめました（実験、2026-12-04。当たらないように `HIT` を外し、0.1 秒ごとに `SCORE` を読んだ）。

| 点 | `SPEED` | 始めてからの時間 |
|---|---|---|
| 16 | 5 | 約 8.6 秒 |
| 32 | 4 | 約 16.1 秒 |
| 48 | 3 | 約 22.1 秒 |
| 64 | 2 | 約 26.6 秒 |

`WAIT` はクロックで時間が変わります。上の時間は 8 MHz のときで、エミュレータも実機の PC-G850VS（約 8.03 MHz。[11 回](11_SOUND.md) §11.2）もほぼこの速さです。

## 12.7 作る順番

786 バイトを一度に書いて動かすと、動かなかったときにどこが悪いのか分かりません。動くものを少しずつ大きくしていきます。それぞれの段で `CALL &H100` して、画面を確かめてから次へ進みます。

| 段 | 作るもの | 確かめること |
|---|---|---|
| 1 | `SETPOS`、`LCDCMD`、`LCDDAT` と絵のデータ。`SHIP` を 1 つ描いて `RET` | 船が 5 行目に出る |
| 2 | `FIELD` と `DRAW`。`FIELD` に `DB` で岩をいくつか書いておく | 書いた場所に岩が出る |
| 3 | `KEYROW` と `FRAME` のループ、`PX`、`WAIT`、`BRKCHK` | `←` `→` で船が動き、`BREAK` で戻る |
| 4 | `FALL`、`RND8`、`RND15`、`TICK` | 岩が落ちてくる。毎回違う場所に出る |
| 5 | `HIT`、`OVER` | 当たると止まる |
| 6 | `SCORE`、`SHOWSC`、`UP1`、`TONE`、題の画面 | 点が増え、音が鳴り、速くなる |

段 3 までは盤が止まっているので、キーとループだけを確かめられます。段 4 で岩が毎回同じ場所に出るときは、種を決める所がまだないためで、段 6 の題の画面を入れると変わります。

## 12.8 エミュレータで動いた様子

岩の場所をメモリから読んで、危ないときに `←` `→` を押す小さなプログラムをエミュレータの外で動かし、遊ばせました（実験）。40 点のときの盤です。`@` が岩、`A` が自分です。

```text
.....@........@
..@..........@.
.....@.........
.............@.
..............@
.......A.....@.
```

画面では、岩と船が 8 × 8 ドットの絵で描かれ、右上に `0040` と点が出ていました。自分の上の 3 行に岩がないので、今は安全です。この遊び方では約 48 秒、181 点で岩に当たり、次の画面になりました（実験、2026-12-04）。当たったますには、岩の代わりに `CRASH` の絵が出ます。

```text
（盤の絵）            0181
（盤の絵）
   GAME OVER
（盤の絵）
（盤の絵）
（盤の絵）
```

`SPACE` を押すと点が 0 に戻ってもう 1 回始まり、`BREAK` を押すと画面が消えて BASIC の `>` に戻りました。続けて `PRINT 1+2` と打つと、ふつうに `3` が出ました（実験）。

## 12.9 よくある間違い

| 起きたこと | 原因 | 直し方 |
|---|---|---|
| 盤の全部の行が同じ岩になる | 重なる所を `LDIR`（前から）で写した | 後ろから写す `LDDR` |
| 岩がいつも同じ場所に落ちる | 種が毎回同じ | 待っている間に回す、R を混ぜる |
| 岩がまったく出ない | 種が 0 になった | `OR 01H` で 0 にしない |
| 船が速すぎて止まれない | 1 コマが短い | `WAIT` を長くするか、何コマかに 1 回だけ動かす |
| 点の数字が盤に重なる | 点の桁が盤の幅の中 | 盤は x = 0〜119、点は 20 桁目（x = 120）から |
| 終わったあと BASIC が止まる | `BREAK` が押されたまま戻った | `BRKUP` で離されるのを待つ |
| ときどき暴走する | `USER03FF` のまま。プログラムが確保した外にはみ出した | `USER07FF` にする。リストの最後の番地を見る |

## 12.10 練習問題

1. ゲームを難しくしてください。初めの速さを 4 コマにし、2 つ目の岩が 2 回に 1 回出るようにします。
2. いちばんよい点（最高点）を覚えて、盤の右の 2 行目に `HI`、3 行目に 4 桁で出してください。`SPACE` でやり直しても、最高点は残るようにします。

### 答え

**1.** 2 か所を変えます。`GAME` の `LD A,6` を `LD A,4` に、`FALL` の `AND 03H` を `AND 01H` にします（乱数の下の 2 ビットが 0 のとき → 下の 1 ビットが 0 のとき）。

```asm
        LD      A,4
        LD      (SPEED),A       ; 岩が 1 ます落ちるまでのコマ数
```

```asm
        CALL    RND8
        AND     01H             ; 2 回に 1 回、もう 1 つ
        RET     NZ
```

アセンブルすると大きさは同じ 786 バイトです。§12.8 と同じ遊ばせ方で、約 20 秒、83 点で当たりました（実験、2026-12-04）。

**2.** 最高点 `HISC` を足し、`OVER` で `SCORE` と比べて大きければ入れ替えます。点を出す所は、場所を DE で受け取る `SHOWNUM` に分け、点と最高点の両方で使います。変えた所です。

```asm
GAME:   CALL    CLS
        CALL    SHOWHI
```

```asm
OVER:   CALL    DRAW
        CALL    SHOWSC          ; 最後の点も出す
        LD      HL,(HISC)       ; 最高点と比べる
        LD      DE,(SCORE)
        OR      A
        SBC     HL,DE           ; HISC − SCORE
        JR      NC,OVHI         ; 最高点のほうが大きいか同じ
        LD      (HISC),DE
OVHI:   CALL    SHOWHI
```

```asm
SHOWSC: LD      HL,(SCORE)
        LD      DE,0014H        ; 0 行 20 桁
; HL を 4 桁で D 行 E 桁に出す
SHOWNUM:PUSH    DE
        LD      DE,SBUF
        （DIGIT を 3 回呼ぶ所は同じ）
        LD      HL,SBUF
        LD      B,4
        POP     DE
        JP      PRINT
```

```asm
; 最高点を 2 行目に "HI"、3 行目に 4 桁で出す。壊すもの: AF、BC、DE、HL
SHOWHI: LD      HL,MHI
        LD      B,2
        LD      DE,0214H        ; 2 行 20 桁
        CALL    PRINT
        LD      HL,(HISC)
        LD      DE,0314H        ; 3 行 20 桁
        JR      SHOWNUM
```

データには `MHI: DB "HI"` と `HISC: DW 0` を足します。全部で 833 バイトになりました。1 回目を 212 点で終えたあとの画面と、`SPACE` でやり直した直後の右側です（実験）。

```text
（盤の絵）          0212         （盤の絵）          0001
（盤の絵）                       
   GAME OVER        HI                               HI
（盤の絵）          0212                             0212
```

`HISC` はプログラムの中の 2 バイトなので、BASIC に戻ってもう一度 `CALL &H100` しても残ります。消すには、プログラムを入れ直します。

## 次の回へ

ゲームのような長いプログラムでは、思ったとおりに動かないことが必ずあります。次の [13. デバッグ](13_DEBUG.md) では、モニタのブレークポイント、エミュレータのデバッグ画面、`g850asm` のリストとシンボル表を使って、間違いの場所を見つける方法を扱います。
