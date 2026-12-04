; 講座 3 回「計算とフラグ」の例 3-1（docs/course/03_ARITHMETIC.md）
; 03-1: 足し算、引き算の結果とフラグを見る

        ORG     0100H

START:  LD      A,100
        ADD     A,50            ; 100 + 50 = 150（96h）
        LD      DE,0200H        ; LD はフラグを変えない
        CALL    SHOWAF
        LD      A,200
        ADD     A,100           ; 200 + 100 = 300 は 8 ビットに入らない
        LD      DE,0300H
        CALL    SHOWAF
        LD      A,5
        SUB     5               ; 5 - 5 = 0
        LD      DE,0400H
        CALL    SHOWAF
        LD      A,3
        SUB     5               ; 3 - 5 = -2
        LD      DE,0500H
        CALL    SHOWAF
        RET

        INCLUDE "show.asm"      ; 表示の道具
        END
