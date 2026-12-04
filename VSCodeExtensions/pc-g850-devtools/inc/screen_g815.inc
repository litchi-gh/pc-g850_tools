; screen_g815.inc: 仮想画面に描いて、まとめて液晶に送ります（PC-G815、g815.inc が要ります）
;
; screen.inc の PC-G815 版です。ルーチンの名前と使い方は screen.inc と同じで、仮想画面が
; 144 × 32 ドット（576 バイト）です。r 行（1 行 = 縦 8 ドット、0〜3）の x 列（0〜143）のバイトは
; screen + r*144 + x で、ビット 0 が上です。.lcd の絵の上の 4 行（先頭の 576 バイト）と同じ並びです。
;
;           INCLUDE "g815.inc"      ; 名前だけなので先頭に置ける
;           ORG   0100H
;           LD    HL,picture        ; .lcd の絵の上の 4 行を仮想画面へ
;           CALL  screen_load
;           LD    BC,0A0CH          ; B = x、C = y の点を点ける
;           CALL  screen_pset
;           CALL  screen_show       ; 液晶へ
;           RET
;           INCLUDE "screen_g815.inc" ; ルーチンなので、プログラムの後ろ（最後の RET の後）に置く
;   picture: INCBIN "title.lcd"
;   screen:  DS    576
;
; PC-G815 の液晶は制御部が左右に 2 つあります。液晶の段 (YLINES + r) が行 r の x 0〜71 を
; （左の制御部が x 0〜59、右が x 60〜71）、段 (YLINES + r + 4) が x 72〜143 を右の端から左へ
; （左の制御部が x 143〜84、右が x 83〜72）受け持つので、screen_show はその順に送ります。

screen_rows     EQU   4         ; 仮想画面の行の数（sprite.inc が使う）

screen_x0:      DB    0         ; 作業用
screen_x1:      DB    0
screen_bits:    DB    0
screen_pg:      DB    0         ; 書く段
screen_ctl:     DB    0         ; 前に書いた制御部（0 = 左、1 = 右、FFh = まだ）
screen_col:     DB    0         ; その制御部の次の列

; 仮想画面を消す。壊すもの: AF、BC、DE、HL
screen_clear:
        LD    HL,screen
        LD    DE,screen+1
        LD    BC,575
        LD    (HL),0
        LDIR
        RET

; HL からの 576 バイト（.lcd の絵の上の 4 行）を仮想画面に写す。壊すもの: AF、BC、DE、HL
screen_load:
        LD    DE,screen
        LD    BC,576
        LDIR
        RET

; 仮想画面を液晶に送る。壊すもの: AF、BC、DE、HL
screen_show:
        LD    A,0FH
        LD    BC,144*256+0

; 仮想画面の行のビット A（ビット 0〜3 が行 0〜3）の、x = C から B 列（x + B は 144 まで）を液晶に送る。
; 壊すもの: AF、BC、DE、HL
screen_send:
        AND   0FH
        RET   Z
        LD    (screen_bits),A
        LD    A,B
        OR    A
        RET   Z
        LD    A,C
        LD    (screen_x0),A
        ADD   A,B
        LD    (screen_x1),A
        LD    E,0               ; 行
screen_send1:
        LD    HL,screen_bits
        SRL   (HL)
        JR    NC,screen_send2
        CALL  screen_left
        CALL  screen_right
screen_send2:
        INC   E
        LD    A,(screen_bits)
        OR    A
        JR    NZ,screen_send1
        RET

; 行 E の x 0〜71 のうち、送る範囲を左から送る（段 YLINES + E）
screen_left:
        LD    A,(screen_x0)
        CP    72
        RET   NC
        LD    C,A               ; C = x
        LD    A,(screen_x1)
        CP    73
        JR    C,screen_left1
        LD    A,72
screen_left1:
        SUB   C
        LD    B,A               ; B = 列の数
        LD    A,(YLINES)
        ADD   A,E
        CALL  screen_begin
        LD    A,E
        CALL  screen_addr       ; HL = 仮想画面の行 E、列 C
screen_left2:
        LD    A,C
        CP    60
        JR    NC,screen_left3
        LD    D,A               ; 左の制御部の列 x
        XOR   A
        JR    screen_left4
screen_left3:
        SUB   60
        LD    D,A               ; 右の制御部の列 x − 60
        LD    A,1
screen_left4:
        CALL  screen_put
        INC   HL
        INC   C
        DJNZ  screen_left2
        RET

; 行 E の x 72〜143 のうち、送る範囲を右から送る（段 YLINES + E + 4）
screen_right:
        LD    A,(screen_x1)
        CP    73
        RET   C
        LD    B,A
        LD    A,(screen_x0)
        CP    72
        JR    NC,screen_right1
        LD    A,72
screen_right1:
        LD    C,A
        LD    A,B
        SUB   C
        LD    B,A               ; B = 列の数
        LD    A,(screen_x1)
        DEC   A
        LD    C,A               ; C = 右の端の x
        LD    A,(YLINES)
        ADD   A,E
        ADD   A,4
        CALL  screen_begin
        LD    A,E
        CALL  screen_addr
screen_right2:
        LD    A,C
        CP    84
        JR    C,screen_right3
        LD    A,143
        SUB   C
        LD    D,A               ; 左の制御部の列 143 − x
        XOR   A
        JR    screen_right4
screen_right3:
        LD    A,83
        SUB   C
        LD    D,A               ; 右の制御部の列 83 − x
        LD    A,1
screen_right4:
        CALL  screen_put
        DEC   HL
        DEC   C
        DJNZ  screen_right2
        RET

; 段 A AND 7 に書き始める（次の screen_put で段と列を出し直す）。壊すもの: AF
screen_begin:
        AND   07H
        LD    (screen_pg),A
        LD    A,0FFH
        LD    (screen_ctl),A
        RET

; (HL) を制御部 A（0 = 左、1 = 右）の列 D に書く。続きの列なら段と列は出し直さない。壊すもの: AF
screen_put:
        PUSH  BC
        LD    C,54H             ; 左の制御部の命令
        OR    A
        JR    Z,screen_put1
        LD    C,58H             ; 右の制御部の命令
screen_put1:
        LD    B,A
        LD    A,(screen_ctl)
        CP    B
        JR    NZ,screen_put2
        LD    A,(screen_col)
        CP    D
        JR    Z,screen_put3
screen_put2:
        LD    A,B
        LD    (screen_ctl),A
        LD    A,(screen_pg)
        OR    0B8H              ; B8h + 段
        CALL  screen_out
        LD    A,D
        OR    40H               ; 40h + 列
        CALL  screen_out
screen_put3:
        INC   C
        CALL  screen_busy
        INC   C                 ; データ（56h、5Ah）
        LD    A,(HL)
        OUT   (C),A             ; 列は 1 つずつ進む
        LD    A,D
        INC   A
        LD    (screen_col),A
        POP   BC
        RET

; A を命令のポート C へ（ポート C + 1 の BUSY を待ってから）。壊すもの: AF
screen_out:
        PUSH  AF
        INC   C
        CALL  screen_busy
        DEC   C
        POP   AF
        OUT   (C),A
        RET

; ポート C のビット 7（BUSY）が 0 になるまで待つ。壊すもの: AF
screen_busy:
        IN    A,(C)
        RLCA
        JR    C,screen_busy
        RET

; A を液晶の命令として両方の制御部へ送る（BUSY を待ってから、ポート 50h へ）。壊すもの: なし
screen_cmd:
        PUSH  AF
screen_cmd1:
        IN    A,(55H)
        RLCA
        JR    C,screen_cmd1
screen_cmd2:
        IN    A,(59H)
        RLCA
        JR    C,screen_cmd2
        POP   AF
        OUT   (50H),A
        RET

; 仮想画面の行 A（0〜3）、列 C（0〜143）のバイトの番地を HL に返す。壊すもの: AF
screen_addr:
        PUSH  DE
        LD    L,A
        LD    H,0
        ADD   HL,HL
        ADD   HL,HL
        ADD   HL,HL
        ADD   HL,HL             ; 16 × 行
        LD    D,H
        LD    E,L
        ADD   HL,HL
        ADD   HL,HL
        ADD   HL,HL             ; 128 × 行
        ADD   HL,DE             ; 144 × 行
        LD    E,C
        LD    D,0
        ADD   HL,DE
        LD    DE,screen
        ADD   HL,DE
        POP   DE
        RET

; 点 (B, C)（B = x 0〜143、C = y 0〜31）のバイトの番地を HL に、ビットを A に返す。
; 画面の外ならキャリー = 1。壊すもの: AF
screen_dot:
        LD    A,B
        CP    144
        CCF
        RET   C
        LD    A,C
        CP    32
        CCF
        RET   C
        PUSH  BC
        RRCA
        RRCA
        RRCA
        AND   1FH               ; 行 = y / 8
        LD    C,B
        CALL  screen_addr
        POP   BC
        PUSH  BC
        LD    A,C
        AND   07H
        LD    B,A
        INC   B
        LD    A,1
screen_dot1:
        DEC   B
        JR    Z,screen_dot2
        ADD   A,A
        JR    screen_dot1
screen_dot2:
        POP   BC
        OR    A                 ; キャリー = 0
        RET

; 点 (B, C) を点ける。外なら何もしない。壊すもの: AF、HL
screen_pset:
        CALL  screen_dot
        RET   C
        OR    (HL)
        LD    (HL),A
        RET

; 点 (B, C) を消す。外なら何もしない。壊すもの: AF、HL
screen_preset:
        CALL  screen_dot
        RET   C
        CPL
        AND   (HL)
        LD    (HL),A
        RET

; 点 (B, C) が点いていれば Z = 0。外なら Z = 1。壊すもの: AF、HL
screen_point:
        CALL  screen_dot
        JR    C,screen_point1
        AND   (HL)
        RET
screen_point1:
        XOR   A
        RET
