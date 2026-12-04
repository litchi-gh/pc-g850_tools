; text_g815.inc: 仮想画面に文字と数を描きます（PC-G815、screen_g815.inc と g815.inc が要ります）
;
; text.inc の PC-G815 版です。ルーチンの名前と使い方は text.inc と同じで、行は 0〜3 です。
;
;           XOR   A
;           LD    (text_x),A        ; x（0〜138、点）
;           LD    A,2
;           LD    (text_row),A      ; 行（0〜3）
;           LD    HL,message        ; message: DB "SCORE",0
;           CALL  text_draw
;           LD    HL,1234           ; 続けて数（右詰め 5 桁）
;           CALL  number_draw
;           CALL  screen_show       ; 液晶へ
;
; 字の形は本体の ROM のフォント（頁 4。1 文字 5 列）を、ポート 19h で頁を切り替えて読みます。
; 6 列目はすき間です。描くと (text_x) は 6 進みます。x は点の単位なので、文字の桁（6 点）の途中にも置けます。
; 頁を切り替えるので、RAM（0100h など）に置いたプログラムから呼びます。切り替えている間は
; 割り込みを止め、終わったら元に戻します。
; INCLUDE はプログラムの後ろ（最後の RET の後）に置きます。

text_x:         DB    0         ; 次の文字の左端の x（0〜143）
text_row:       DB    0         ; 行（0〜3）
text_digits:    DS    5         ; 作業用

; HL の文字列（0 で終わる）を描く。右端を越える文字は描かない。HL は 0 の次へ進む。
; 壊すもの: AF、BC、DE
text_draw:
        LD    A,(HL)
        INC   HL
        OR    A
        RET   Z
        CALL  text_put
        JR    text_draw

; A の文字を (text_x)、(text_row) に描き、(text_x) を 6 進める。10h〜F7h でない文字は空白（ROM と同じ）。
; 右端を越えるとき（x が 139 以上）は何もしない。壊すもの: AF、BC、DE
text_put:
        LD    B,A
        LD    A,(text_x)
        CP    139
        RET   NC
        PUSH  HL
        LD    C,A
        ADD   A,6
        LD    (text_x),A
        LD    A,(text_row)
        CALL  screen_addr       ; HL = 描く所
        EX    DE,HL             ; DE = 描く所
        LD    A,B
        CP    10H
        JR    C,text_put2       ; フォントにない文字は空白
        CP    0F8H
        JR    NC,text_put2
        SUB   10H
        LD    L,A
        LD    H,0
        LD    B,H
        LD    C,L
        ADD   HL,HL
        ADD   HL,HL
        ADD   HL,BC             ; HL = (文字 − 10h) × 5
        LD    A,I               ; P/V = 割り込みが許されていたか
        PUSH  AF
        DI
        IN    A,(19H)           ; 今の頁を控える
        PUSH  AF
        LD    A,4
        OUT   (19H),A           ; 頁 4 を C000h〜FFFFh に
        LD    BC,(0FFD4H)       ; フォントの先頭
        ADD   HL,BC
        LD    BC,5
        LDIR                    ; 5 列を写す
        POP   AF
        OUT   (19H),A           ; 元の頁に戻す
        POP   AF
        JP    PO,text_put1
        EI
text_put1:
        XOR   A
        LD    (DE),A            ; 6 列目はすき間
        POP   HL
        RET
text_put2:
        EX    DE,HL
        LD    B,6
text_put3:
        LD    (HL),0
        INC   HL
        DJNZ  text_put3
        POP   HL
        RET

; HL の数（0〜65535）を右詰め 5 桁で描く（上の 0 は空白）。壊すもの: AF、BC、DE、HL
number_draw:
        LD    DE,text_digits
        LD    BC,-10000
        CALL  number_digit
        LD    BC,-1000
        CALL  number_digit
        LD    BC,-100
        CALL  number_digit
        LD    BC,-10
        CALL  number_digit
        LD    A,L
        ADD   A,'0'
        LD    (DE),A
        LD    HL,text_digits
        LD    B,4
number_draw1:
        LD    A,(HL)
        CP    '0'
        JR    NZ,number_draw2
        LD    (HL),' '
        INC   HL
        DJNZ  number_draw1
number_draw2:
        LD    HL,text_digits
        LD    B,5
number_draw3:
        LD    A,(HL)
        INC   HL
        PUSH  BC
        CALL  text_put
        POP   BC
        DJNZ  number_draw3
        RET

; HL から −BC（10 の k 乗）を引けるだけ引き、回数を文字で (DE) に置いて DE を進める
number_digit:
        LD    A,'0'-1
number_digit1:
        INC   A
        ADD   HL,BC
        JR    C,number_digit1
        SBC   HL,BC
        LD    (DE),A
        INC   DE
        RET
