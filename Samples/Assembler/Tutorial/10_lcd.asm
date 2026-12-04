; 講座 10 回「液晶に直接描く」の例 10-2（docs/course/10_LCD.md）
; 液晶に点を 1 つずつ描く: 四角の枠と対角線（PC-G850 / g850asm）
YLINES  EQU     790DH           ; ROM が持つ表示開始ライン ÷ 8（0〜7）
X0      EQU     56              ; 四角の左上
Y0      EQU     16
SIZE    EQU     32              ; 一辺のドット数

        ORG     0100H

START:  XOR     A
LOOP:   LD      (CNT),A         ; CNT = 0〜31
        ADD     A,X0
        LD      B,A             ; x = X0 + CNT
        LD      C,Y0
        CALL    PSET            ; 上の辺
        LD      C,Y0+SIZE-1
        CALL    PSET            ; 下の辺
        LD      A,(CNT)
        ADD     A,Y0
        LD      C,A             ; y = Y0 + CNT
        CALL    PSET            ; 対角線（左上から右下）
        LD      B,X0
        CALL    PSET            ; 左の辺
        LD      B,X0+SIZE-1
        CALL    PSET            ; 右の辺
        LD      A,(CNT)
        LD      B,A
        LD      A,X0+SIZE-1
        SUB     B
        LD      B,A             ; x = X0 + 31 − CNT
        CALL    PSET            ; 対角線（右上から左下）
        LD      A,(CNT)
        INC     A
        CP      SIZE
        JR      C,LOOP
        RET

; 点 (B, C) を点ける。B = x（0〜143）、C = y（0〜47）。BC は残る
; その点を含む 1 バイトを読み、ビットを 1 つ立てて書き戻す
; 壊すもの: AF、DE、HL
PSET:   LD      A,C
        AND     07H             ; y を 8 で割った余り
        LD      E,A
        LD      D,0
        LD      HL,BITTAB
        ADD     HL,DE
        LD      E,(HL)          ; E = 立てるビット（表から引く）
        LD      A,C
        RRCA                    ; y ÷ 8
        RRCA
        RRCA
        AND     1FH
        LD      HL,YLINES
        ADD     A,(HL)          ; 表示開始ラインの分をずらす
        AND     07H
        OR      0B0H            ; 段
        CALL    LCDCMD
        CALL    SETX
        CALL    LCDRD           ; 場所を決めた直後の 1 回は空読み
        CALL    LCDRD           ; 今のバイト（列は 1 つ進む）
        OR      E
        LD      E,A
        CALL    SETX            ; 列を決め直して
        LD      A,E
        JP      LCDDAT          ; 書き戻す

; 列を B（0〜143）にする。壊すもの: AF
SETX:   LD      A,B
        AND     0FH
        CALL    LCDCMD          ; 0n
        LD      A,B
        RRCA
        RRCA
        RRCA
        RRCA
        AND     0FH
        OR      10H             ; 1n
                                ; LCDCMD へそのまま進む

; 液晶の命令を送る（BUSY を待つ）。A は残る
LCDCMD: PUSH    AF
LCDC1:  IN      A,(40H)
        RLCA
        JR      C,LCDC1
        POP     AF
        OUT     (40H),A
        RET

; 液晶のデータを送る（BUSY を待つ）。A は残る
LCDDAT: PUSH    AF
LCDD1:  IN      A,(40H)
        RLCA
        JR      C,LCDD1
        POP     AF
        OUT     (41H),A
        RET

; 液晶のデータを読む（BUSY を待つ）。A = 読んだ値
LCDRD:  IN      A,(40H)
        RLCA
        JR      C,LCDRD
        IN      A,(41H)
        RET

BITTAB: DB      01H,02H,04H,08H,10H,20H,40H,80H
CNT:    DB      0
        END
