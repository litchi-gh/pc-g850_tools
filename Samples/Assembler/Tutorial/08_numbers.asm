; 講座 8 回「数を表示する」の例 8-2（docs/course/08_NUMBERS.md）
; 数を 10 進で表示する: 引き算の繰り返し（PC-G850 / g850asm）
PRINT   EQU     0BFF1H          ; HL からの B 文字を D 行 E 桁から出す

        ORG     0100H

START:  LD      HL,0
        LD      DE,0200H        ; 2 行目
        CALL    PDEC5
        LD      HL,1234
        LD      DE,0300H        ; 3 行目
        CALL    PDEC5
        LD      HL,65535
        LD      DE,0400H        ; 4 行目
        CALL    PDEC5
        RET

; HL を 10 進 5 桁（右寄せ、上の 0 は空白）で D 行 E 桁から出す
; 壊すもの: AF、BC、DE、HL
PDEC5:  PUSH    DE              ; 表示の位置を預ける
        CALL    UTOA            ; BUF に 5 文字
        POP     DE
        LD      HL,BUF
        LD      B,5
        JP      PRINT           ; PRINT の RET で、PDEC5 を呼んだ所へ戻る

; HL（0〜65535）を 10 進 5 文字にして BUF に置く。上の 0 は空白にする
; 壊すもの: AF、BC、DE、HL
UTOA:   LD      DE,BUF
        LD      BC,-10000
        CALL    DIGIT           ; 万の位
        LD      BC,-1000
        CALL    DIGIT           ; 千の位
        LD      BC,-100
        CALL    DIGIT           ; 百の位
        LD      BC,-10
        CALL    DIGIT           ; 十の位
        LD      A,L             ; 残りが一の位（0〜9）
        ADD     A,'0'
        LD      (DE),A
        LD      HL,BUF          ; 上から 4 桁の '0' を空白に
        LD      B,4
BLANK:  LD      A,(HL)
        CP      '0'
        RET     NZ              ; 0 でない数字が出たら終わり
        LD      (HL),' '
        INC     HL
        DJNZ    BLANK
        RET

; HL から 10 の k 乗（BC に負の数で渡す）を引けるだけ引き、回数を文字で (DE) に置く
DIGIT:  LD      A,'0'-1
DIGIT1: INC     A               ; 引けた回数を数える
        ADD     HL,BC           ; 引く（BC は負の数）
        JR      C,DIGIT1        ; 引けた（キャリー = 1）ら続ける
        SBC     HL,BC           ; 引きすぎた 1 回分を戻す（ここでキャリー = 0）
        LD      (DE),A
        INC     DE
        RET

BUF:    DS      5               ; 文字を置く場所
        END
