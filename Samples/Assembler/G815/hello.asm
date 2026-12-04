; 画面に文字を出して戻る（PC-G815、Z80、g850asm）
; g815.inc を INCLUDE しているので、F5 とテストは PC-G815 の ROM で動く（INCLUDE から機種を決める）。
; 画面は 24 桁 × 4 行。4 行目（D = 3）の左端に HELLO G815! と出す。
        INCLUDE "g815.inc"

        ORG     0100H

START:  LD      HL,MSG          ; 文字列の先頭
        LD      B,MSGEND-MSG    ; 文字数
        LD      DE,0300H        ; D = 行 3、E = 桁 0
        CALL    PRINT           ; 戻ると DE は最後の文字の位置
        INC     E               ; 1 桁右へ
        LD      A,'!'
        CALL    PUTCHR
        RET

MSG:    DB      "HELLO G815"
MSGEND:
        END
