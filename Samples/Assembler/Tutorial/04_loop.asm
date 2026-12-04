; 講座 4 回「比較、分岐、ループ」の例 4-3（docs/course/04_BRANCH_LOOP.md）
; 04-3: 1 + 2 + 3 + … を、和が 100 以上になるまで足す（WHILE の形）

        ORG     0100H

START:  LD      HL,0            ; 和
        LD      B,0             ; いくつまで足したか
WHILE:  LD      A,H             ; 和 < 100 の間くり返す
        OR      A               ; H が 0 でなければ 256 以上
        JR      NZ,WEND
        LD      A,L
        CP      100
        JR      NC,WEND         ; L >= 100 なら終わり
        INC     B               ; 次の数
        LD      E,B
        LD      D,0             ; DE = B
        ADD     HL,DE           ; 和に足す
        JR      WHILE
WEND:   LD      DE,0200H
        LD      A,B
        CALL    PUTHEX          ; いくつまで足したか
        INC     E               ; 1 桁あける
        CALL    PUTHL           ; 和
        RET

        INCLUDE "show.asm"      ; 表示の道具
        END
