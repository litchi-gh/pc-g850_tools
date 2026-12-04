; 10_lcd.asm のテストだけで呼ぶ入口です（本体を INCLUDE する）。
; 液晶の表示 RAM を全部消してから START を呼ぶので、描いた点だけが残ります。
        ORG   0300H

TSTART: LD    D,0B0H            ; 段 0〜7
TCLR1:  LD    A,D
        CALL  LCDCMD            ; Bn: 段
        XOR   A
        CALL  LCDCMD            ; 列 0（下 4 ビット）
        LD    A,10H
        CALL  LCDCMD            ; 列 0（上 4 ビット）
        LD    B,144
TCLR2:  XOR   A
        CALL  LCDDAT
        DJNZ  TCLR2
        INC   D
        LD    A,D
        CP    0B8H
        JR    C,TCLR1
        JP    START

        INCLUDE "10_lcd.asm"
