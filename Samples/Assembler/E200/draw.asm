; 仮想画面に枠と玉と字を描いて、液晶に送る（PC-E200 / E220、Z80、g850asm）
; e200.inc を INCLUDE しているので、F5 とテストは PC-E200 / E220 の ROM で動く（INCLUDE から機種を決める）。
; 液晶は字の升（1 字 5 × 7 点）が並んだもので、x を 6 で割った余りが 5 の列と、各行の一番下（y を 8 で
; 割った余りが 7）の点は出ない。そのため枠の右は x = 142、下は y = 30 に描く。
        INCLUDE "e200.inc"

        ORG     0100H

START:  CALL    frame           ; 0100h: 枠と玉と字
        LD      A,60
        LD      (text_x),A      ; 桁 10（x = 60）
        LD      A,1
        LD      (text_row),A    ; 行 1
        LD      HL,msg
        CALL    text_draw
        JP      screen_show

BOX:    CALL    frame           ; 枠と玉だけ（テストで絵を比べる）
        JP      screen_show

; 仮想画面を消し、枠（x = 0 と 142、y = 0 と 30）を描き、(20, 12) に玉を置く
frame:  CALL    screen_clear
        LD      B,0             ; B = x
frame1: LD      C,0
        CALL    screen_pset
        LD      C,30
        CALL    screen_pset
        INC     B
        LD      A,B
        CP      143
        JR      NZ,frame1
        LD      C,0             ; C = y
frame2: LD      B,0
        CALL    screen_pset
        LD      B,142
        CALL    screen_pset
        INC     C
        LD      A,C
        CP      31
        JR      NZ,frame2
        LD      IX,ball
        XOR     A               ; コマ 0
        LD      BC,(20 * 256) + 12
        JP      sprite_draw

msg:    DB      "E200",0

        INCLUDE "screen_e200.inc"
        INCLUDE "sprite.inc"
        INCLUDE "text_e200.inc"
ball:   INCBIN  "ball.spr"
screen: DS      576
        END
