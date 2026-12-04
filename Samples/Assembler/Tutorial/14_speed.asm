; 講座 14 回「速く小さく書く」の例 14-1（docs/course/14_SPEED.md）
; ビットの位置（0〜7）から 1 << n を作る 3 通り。結果を 2 行目に 16 進で出す（PC-G850 / g850asm）
PUTCHR  EQU     0BE62H

        ORG     0100H

START:  LD      A,7
T1:     CALL    MASK1           ; ずらして作る
T2:     LD      (R1),A
        LD      A,7
T3:     CALL    MASK2           ; 表を引く
T4:     LD      (R2),A
        LD      A,7
T5:     CALL    MASK3           ; 256 バイトの境目に置いた表を引く
T6:     LD      (R3),A
        LD      DE,0200H
        LD      A,(R1)
        CALL    HEX2
        INC     E
        LD      A,(R2)
        CALL    HEX2
        INC     E
        LD      A,(R3)
        JP      HEX2

; 1: 1 を A 回左へずらす。壊すもの: AF、B
MASK1:  LD      B,A             ; 4
        LD      A,1             ; 7
        INC     B               ; 4
MASK1A: DEC     B               ; 4
        RET     Z               ; 11/5
        ADD     A,A             ; 4
        JR      MASK1A          ; 12

; 2: 表の先頭に A を足して読む。壊すもの: AF、DE、HL
MASK2:  LD      HL,BITTAB       ; 10
        LD      E,A             ; 4
        LD      D,0             ; 7
        ADD     HL,DE           ; 11
        LD      A,(HL)          ; 7
        RET                     ; 10

; 3: 表が 256 バイトの境目にあれば、H に上のバイト、L に A を入れるだけ。壊すもの: AF、HL
MASK3:  LD      H,HIGH(BITTB2)  ; 7
        LD      L,A             ; 4
        LD      A,(HL)          ; 7
        RET                     ; 10

; A を 16 進 2 桁で D 行 E 桁から出す。壊すもの: AF、BC、HL
HEX2:   PUSH    AF
        RRCA
        RRCA
        RRCA
        RRCA
        CALL    HEX1
        POP     AF
HEX1:   AND     0FH
        ADD     A,'0'
        CP      '9'+1
        JR      C,HEX1A
        ADD     A,'A'-'9'-1
HEX1A:  CALL    PUTCHR
        INC     E
        RET

R1:     DB      0
R2:     DB      0
R3:     DB      0
BITTAB: DB      01H,02H,04H,08H,10H,20H,40H,80H
        ALIGN   256             ; 次の番地を 256 の倍数にする（間は空く）
BITTB2: DB      01H,02H,04H,08H,10H,20H,40H,80H
        END
