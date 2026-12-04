; 講座 1 回「はじめての機械語」の例（docs/course/01_FIRST_PROGRAM.md）
; 01: 画面に HI と出して BASIC に戻る（PC-G850 / Z80、g850asm）
PUTCHR  EQU     0BE62H          ; ROM: A の文字を D 行 E 桁に出す

        ORG     0100H           ; 0100h から置く

START:  LD      A,'H'           ; A に文字 H のコードを入れる
        LD      D,4             ; D = 行（0〜5）
        LD      E,0             ; E = 桁（0〜23）
        CALL    PUTCHR          ; ROM のルーチンで 1 文字出す
        LD      A,'I'
        LD      E,1             ; 1 桁右
        CALL    PUTCHR
        RET                     ; BASIC に戻る
        END
