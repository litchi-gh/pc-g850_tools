; 仮想画面に枠と玉と字を描いて、液晶に送る（PC-G815、Z80、g850asm）
; g815.inc を INCLUDE しているので、F5 とテストは PC-G815 の ROM で動く（INCLUDE から機種を決める）。
; 液晶は 144 × 32 点で、字の間にも点がある。枠は x = 0 と 143、y = 0 と 31 に描く。
        INCLUDE "g815.inc"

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

; 仮想画面を消し、枠（x = 0 と 143、y = 0 と 31）を描き、(20, 12) に玉を置く
frame:  CALL    screen_clear
        LD      B,0             ; B = x
frame1: LD      C,0
        CALL    screen_pset
        LD      C,31
        CALL    screen_pset
        INC     B
        LD      A,B
        CP      144
        JR      NZ,frame1
        LD      C,0             ; C = y
frame2: LD      B,0
        CALL    screen_pset
        LD      B,143
        CALL    screen_pset
        INC     C
        LD      A,C
        CP      32
        JR      NZ,frame2
        LD      IX,ball
        XOR     A               ; コマ 0
        LD      BC,(20 * 256) + 12
        JP      sprite_draw

msg:    DB      "G815",0

        INCLUDE "screen_g815.inc"
        INCLUDE "sprite.inc"
        INCLUDE "text_g815.inc"
ball:   INCBIN  "ball.spr"
screen: DS      576
        END
