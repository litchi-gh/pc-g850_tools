; 講座 5 回「メモリとアドレッシング」の例 5-2（docs/course/05_MEMORY.md）
; 05-2: 0 終わりの文字列を出し、小文字を大文字に直してもう一度出す

        ORG     0100H

START:  LD      HL,MSG
        LD      DE,0200H
        CALL    PUTS            ; 直す前
        LD      HL,MSG
UPPER:  LD      A,(HL)
        OR      A
        JR      Z,UDONE         ; 0 なら終わり
        CP      'a'
        JR      C,UNEXT         ; 'a' より小さい
        CP      'z'+1
        JR      NC,UNEXT        ; 'z' より大きい
        SUB     20H             ; 'a'（61h）→ 'A'（41h）
        LD      (HL),A          ; 書き戻す
UNEXT:  INC     HL
        JR      UPPER
UDONE:  LD      HL,MSG
        LD      DE,0300H
        CALL    PUTS            ; 直した後
        RET

MSG:    DB      "Hello, g850 world!",0

        INCLUDE "show.asm"      ; 表示の道具
        END
