; 10 進（BCD）の足し算（PC-G850 / Z80、g850asm）
; 4 桁の 10 進数を 2 バイトの BCD（1 バイトに 2 桁、下位のバイトが先）で持ち、
; NUMA + NUMB を SUM に置く。5 桁目に繰り上がれば CARRY を 1 にする。
; BASIC から: POKE &H100,&H34,&H12,&H78,&H56:CALL &H107:PRINT HEX$ PEEK &H105;HEX$ PEEK &H104
        ORG     0100H

NUMA:   DB      0,0             ; 0100h: 足される数（例: 1234 は 34h、12h）
NUMB:   DB      0,0             ; 0102h: 足す数
SUM:    DB      0,0             ; 0104h: 和
CARRY:  DB      0               ; 0106h: 5 桁目への繰り上がり

START:  LD      HL,NUMA         ; 0107h から
        LD      DE,NUMB
        LD      BC,SUM
        OR      A               ; キャリー = 0
        LD      A,(DE)
        ADC     A,(HL)          ; 下の 2 桁
        DAA                     ; 2 進の和を 10 進に直す
        LD      (BC),A
        INC     HL
        INC     DE
        INC     BC
        LD      A,(DE)
        ADC     A,(HL)          ; 上の 2 桁（下からの繰り上がりも足す）
        DAA
        LD      (BC),A
        LD      A,0
        RLA                     ; キャリーを 0 か 1 に
        LD      (CARRY),A
        RET
        END
