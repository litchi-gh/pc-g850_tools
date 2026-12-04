; 画面に文字を出して戻る（PC-G850 / Z80、g850asm）
; docs/analysis/11_MACHINE_CODE.md §11.9 の例。4 行目の左端に HELLO G850! と出す。
PRINT   EQU     0BFF1H          ; HL からの B 文字を、D 行 E 桁から出す
PUTCHR  EQU     0BE62H          ; A の文字を D 行 E 桁に出す

        ORG     0100H

START:  LD      HL,MSG          ; 文字列の先頭
        LD      B,MSGEND-MSG    ; 文字数
        LD      DE,0400H        ; D = 4 行目、E = 0 桁目
        CALL    PRINT           ; 戻ると DE は最後の文字の位置
        INC     E               ; 1 桁右へ
        LD      A,'!'
        CALL    PUTCHR
        RET

MSG:    DB      "HELLO G850"
MSGEND:
        END
