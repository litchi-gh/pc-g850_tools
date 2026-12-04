; 講座 13 回「デバッグ」の練習 13-1 の答え（docs/course/13_DEBUG.md）
; 練習 13-1 の答え: 星を 5 つ並べる（BC を預ける）
PUTCHR  EQU     0BE62H          ; A の文字を D 行 E 桁に出す。AF、BC、HL が壊れる

        ORG     0100H

START:  LD      DE,0200H
        LD      B,5
LOOP:   PUSH    BC              ; PUTCHR が B を壊すので預ける
        LD      A,'*'
        CALL    PUTCHR
        POP     BC
        INC     E
        DJNZ    LOOP
        RET
        END
