; screen.inc: 仮想画面に描いて、まとめて液晶に送ります（PC-G850 シリーズ、g850.inc が要ります）
;
; 仮想画面 screen は 144 × 48 ドット（864 バイト）です。r 行（1 行 = 縦 8 ドット、0〜5）の
; x 列（0〜143）のバイトは screen + r*144 + x で、ビット 0 が上です。.lcd の絵と同じ並びです。
; 場所はプログラムの中に取ります。
;
;           INCLUDE "g850.inc"      ; 名前だけなので先頭に置ける
;           ORG   0100H
;           LD    HL,picture        ; .lcd の絵（864 バイト）を仮想画面へ
;           CALL  screen_load
;           LD    BC,0A0CH          ; B = x、C = y の点を点ける
;           CALL  screen_pset
;           CALL  screen_show       ; 液晶へ
;           ...
;           RET
;           INCLUDE "screen.inc"    ; ルーチンなので、プログラムの後ろ（最後の RET の後）に置く
;   picture: INCBIN "title.lcd"
;   screen:  DS    864
;
; screen_show は表示開始ライン（790Dh、YLINES）を見て送るので、ROM の PRINT などと同じ所に出ます。
; 液晶の BUSY を待ってから 1 バイトずつ送ります（1 回 約 53,000 サイクル、8 MHz で約 6.6 ミリ秒）。
; PC-E200 / E220 と PC-G815 では、screen_e200.inc と screen_g815.inc を使います（仮想画面は 576 バイト）。

screen_rows     EQU   6         ; 仮想画面の行の数（sprite.inc が使う）

; 仮想画面を消す。壊すもの: AF、BC、DE、HL
screen_clear:
        LD    HL,screen
        LD    DE,screen+1
        LD    BC,863
        LD    (HL),0
        LDIR
        RET

; HL からの 864 バイト（.lcd の絵）を仮想画面に写す。壊すもの: AF、BC、DE、HL
screen_load:
        LD    DE,screen
        LD    BC,864
        LDIR
        RET

; 仮想画面を液晶に送る。壊すもの: AF、BC、DE、HL
screen_show:
        LD    HL,screen
        LD    A,(YLINES)        ; 画面の 0 行目が表示 RAM のどの段か
        LD    D,A
        LD    E,6               ; 6 行
screen_show1:
        LD    A,D
        AND   07H
        OR    0B0H              ; Bn: 段
        CALL  screen_cmd
        LD    A,00H             ; 0n: 列の下 4 ビット
        CALL  screen_cmd
        LD    A,10H             ; 1n: 列の上 4 ビット
        CALL  screen_cmd
        LD    B,144
screen_show2:
        IN    A,(40H)           ; BUSY（ビット 7）が 0 になるまで待つ
        RLCA
        JR    C,screen_show2
        LD    A,(HL)
        OUT   (41H),A           ; 列は 1 つずつ右へ進む
        INC   HL
        DJNZ  screen_show2
        INC   D
        DEC   E
        JR    NZ,screen_show1
        RET

; A を液晶の命令として送る（BUSY を待ってから）。壊すもの: なし
screen_cmd:
        PUSH  AF
screen_cmd1:
        IN    A,(40H)
        RLCA
        JR    C,screen_cmd1
        POP   AF
        OUT   (40H),A
        RET

; 仮想画面の行 A（0〜5）、列 C（0〜143）のバイトの番地を HL に返す。壊すもの: AF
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

; 点 (B, C)（B = x 0〜143、C = y 0〜47）のバイトの番地を HL に、ビットを A に返す。
; 画面の外ならキャリー = 1。壊すもの: AF
screen_dot:
        LD    A,B
        CP    144
        CCF
        RET   C
        LD    A,C
        CP    48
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
