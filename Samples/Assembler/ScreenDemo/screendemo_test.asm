; ScreenDemo のテストだけで呼ぶ入口です（本体を INCLUDE する）。
        INCLUDE "screendemo.asm"

; init のあと B コマ動かし、見出しの行を背景に戻して全部を送る（場の絵だけを比べるため）。
t_frames:
        PUSH  BC
        CALL  init
        POP   BC
t_frames1:
        PUSH  BC
        CALL  frame
        POP   BC
        DJNZ  t_frames1
        LD    HL,bg
        LD    DE,screen
        LD    BC,144
        LDIR
        JP    screen_show

; text.inc の字が ROM の字と同じか: "BALLS    4" を text_draw と number_draw で仮想画面の行 1 に、
; ROM の PRINT で液晶の行 1 に出し、液晶から読み戻して比べる。同じなら A = 0。
t_text: CALL  screen_clear
        XOR   A
        LD    (text_x),A
        INC   A
        LD    (text_row),A
        LD    HL,title
        CALL  text_draw
        LD    HL,4
        CALL  number_draw
        LD    HL,t_line
        LD    B,10
        LD    DE,0100H
        CALL  PRINT
        LD    HL,t_buf
        LD    B,60
        LD    DE,0100H
        CALL  LDPSTR            ; 液晶の行 1 の 60 列を読む
        LD    HL,t_buf
        LD    DE,screen+144
        LD    B,60
t_text1:
        LD    A,(DE)
        CP    (HL)
        JR    NZ,t_text2
        INC   HL
        INC   DE
        DJNZ  t_text1
        XOR   A
        RET
t_text2:
        LD    A,1
        RET

; screen_part が選んだ所だけを送るか: 液晶を消し、仮想画面を全部点けて、行 1 と 3 の x = 40〜89 を送る。
t_part: CALL  screen_clear
        CALL  screen_show
        LD    HL,screen
        LD    DE,screen+1
        LD    BC,863
        LD    (HL),0FFH
        LDIR
        LD    A,0AH
        LD    HL,40 * 256 + 50
        JP    send

; random_below(10) を 1000 回: どれも 0〜9 で、0〜9 のどれも出れば A = 0。
t_random:
        LD    HL,t_hist
        LD    B,10
t_random1:
        LD    (HL),0
        INC   HL
        DJNZ  t_random1
        LD    DE,1000
t_random2:
        LD    C,10
        CALL  random_below
        CP    10
        JR    NC,t_text2        ; 範囲の外
        LD    HL,t_hist
        ADD   A,L
        LD    L,A
        JR    NC,t_random3
        INC   H
t_random3:
        INC   (HL)
        DEC   DE
        LD    A,D
        OR    E
        JR    NZ,t_random2
        LD    HL,t_hist
        LD    B,10
t_random4:
        LD    A,(HL)
        OR    A
        JR    Z,t_text2         ; 出なかった数がある
        INC   HL
        DJNZ  t_random4
        XOR   A
        RET

t_line: DB    "BALLS    4"
t_hist: DS    10
t_buf:  DS    60
        END
