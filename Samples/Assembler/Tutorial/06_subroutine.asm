; 講座 6 回「スタックとサブルーチン」の例 6-3（docs/course/06_STACK_SUBROUTINE.md）
; 06-3: フラグで答えを返すサブルーチン。文字列の中の数字を数える

        ORG     0100H

START:  LD      HL,MSG
        LD      DE,0200H
        CALL    PUTS            ; 文字列を出す
        LD      HL,MSG
        LD      B,0             ; 数字の数
LOOP:   LD      A,(HL)
        OR      A
        JR      Z,DONE
        CALL    ISDIG
        JR      NC,SKIP         ; C = 0 なら数字ではない
        INC     B
SKIP:   INC     HL
        JR      LOOP
DONE:   LD      A,B
        LD      DE,0300H
        CALL    PUTHEX          ; 07
        RET

; ISDIG: A が '0'〜'9' なら C = 1、ほかは C = 0 で戻る。A は変えない
ISDIG:  CP      '0'
        JR      C,ISDIG1        ; '0' より小さい
        CP      '9'+1           ; '9' 以下なら C = 1
        RET
ISDIG1: OR      A               ; C = 0 にする
        RET

MSG:    DB      "PC-G850 IN 1999",0

        INCLUDE "show.asm"      ; 表示の道具
        END
