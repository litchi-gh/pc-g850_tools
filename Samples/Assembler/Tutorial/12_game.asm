; 講座 12 回「小さなゲームを作る」のゲーム（docs/course/12_GAME.md）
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
