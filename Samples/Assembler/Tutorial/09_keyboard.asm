; 講座 9 回「キーを直接読む」の例 9-2（docs/course/09_KEYBOARD.md）
; キーの行列を直接読む: 矢印 4 つと SPACE の同時押し（PC-G850 / g850asm）
; 2 行目に "<>^v*" の 5 文字を出す。押されていないキーは '-'。BREAK で終わる
PUTCHR  EQU     0BE62H          ; A の文字を D 行 E 桁に出す。AF、BC、HL が壊れる

        ORG     0100H

START:  LD      A,08H           ; 行 3（SPACE、↓、↑）
        CALL    KEYROW
        LD      (ROW3),A
        LD      A,10H           ; 行 4（←、→）
        CALL    KEYROW
        LD      (ROW4),A

        LD      DE,0200H
        LD      A,(ROW4)
        LD      C,01H           ; ← は列 0
        LD      B,'<'
        CALL    MARK
        LD      A,(ROW4)
        LD      C,02H           ; → は列 1
        LD      B,'>'
        CALL    MARK
        LD      A,(ROW3)
        LD      C,80H           ; ↑ は列 7
        LD      B,'^'
        CALL    MARK
        LD      A,(ROW3)
        LD      C,40H           ; ↓ は列 6
        LD      B,'v'
        CALL    MARK
        LD      A,(ROW3)
        LD      C,20H           ; SPACE は列 5
        LD      B,'*'
        CALL    MARK

        IN      A,(1FH)         ; BREAK（ON）はポート 1Fh のビット 7
        RLCA
        JR      NC,START        ; 押されていなければ続ける
WAITUP: IN      A,(1FH)         ; 離されるまで待つ
        RLCA
        JR      C,WAITUP
        RET

; 行を選んで列を読む。A = 行のビット（ポート 11h に出す値）→ A = 列のビット
; 壊すもの: AF、B
KEYROW: OUT     (11H),A         ; 行を選ぶ
        LD      B,146           ; 約 1900 ステート待つ（13 × 146 − 5）
KEYW:   DJNZ    KEYW
        IN      A,(10H)         ; 列を読む。押されているキーのビットが 1
        PUSH    AF
        XOR     A
        OUT     (11H),A         ; 行を戻す
        POP     AF
        RET

; A AND C が 0 でなければ B の文字、0 なら '-' を D 行 E 桁に出して E を進める
; 壊すもの: AF、BC、HL
MARK:   AND     C
        LD      A,B
        JR      NZ,MARK1
        LD      A,'-'
MARK1:  CALL    PUTCHR
        INC     E
        RET

ROW3:   DB      0
ROW4:   DB      0
        END
