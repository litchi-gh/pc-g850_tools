; 2 つの数を足して書く（PC-G850 / Z80、g850asm）
; BASIC から POKE &H100,3,4:CALL &H104:PRINT PEEK &H102 のように使う（0100h〜0101h が足す数）。
        ORG     0100H

NUMS:   DB      0,0             ; 0100h: 足す 2 つの数（BASIC が POKE する）
SUM:    DB      0,0             ; 0102h: 和（下位、上位）

START:  LD      HL,NUMS         ; 0104h から
        LD      A,(HL)          ; 1 つ目
        INC     HL
        ADD     A,(HL)          ; 2 つ目を足す。桁上がりはキャリーへ
        LD      (SUM),A
        LD      A,0
        ADC     A,0             ; A = 0 + 0 + キャリー
        LD      (SUM+1),A
        RET
        END
