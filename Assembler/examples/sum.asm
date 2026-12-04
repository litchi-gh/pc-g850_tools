; 1 から 10 までの和を求めて RESULT に置く（PC-G850 / Z80）

        ORG     0100H

START:  LD      B,10            ; 回数
        XOR     A               ; A = 0
LOOP:   ADD     A,B             ; A = A + B
        DJNZ    LOOP            ; B を 1 減らし、0 でなければ繰り返す
        LD      (RESULT),A      ; 55 (37h) を置く
        RET

RESULT: DB      0
        END
