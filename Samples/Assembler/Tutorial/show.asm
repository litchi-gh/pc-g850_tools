; show.asm: 講座の表示の道具（PC-G850 / Z80、g850asm）
; どれも D 行 E 桁（行 0〜5、桁 0〜23）から出し、出した文字の数だけ E を進める。
; 行の終わりで折り返さない。中で ROM の PUTCHR（BE62h）を呼ぶ。

; PUTS: HL の 0 終わりの文字列を出す。HL は 0 の次へ進む。AF が壊れる
PUTS:   LD      A,(HL)
        INC     HL
        OR      A               ; 0 なら終わり
        RET     Z
        CALL    PUTC
        JR      PUTS

; PUTHL: HL を 16 進 4 桁で出す。AF が壊れる
PUTHL:  LD      A,H
        CALL    PUTHEX
        LD      A,L
        CALL    PUTHEX
        RET

; SHOWAF: A を 16 進 2 桁、空白、フラグ 8 文字で出す。AF は変えない
SHOWAF: PUSH    AF
        CALL    PUTHEX
        LD      A,' '
        CALL    PUTC
        POP     AF
; SHOWF: フラグを 8 文字で出す。1 のビットは名前の文字、0 は '.'。AF は変えない
SHOWF:  PUSH    AF
        PUSH    BC
        PUSH    HL
        PUSH    AF
        POP     BC              ; C = F
        LD      HL,FLGNAM
        LD      B,8
SHOWF1: LD      A,'.'
        RLC     C               ; 左のビットから順に C フラグへ
        JR      NC,SHOWF2
        LD      A,(HL)          ; 1 なら名前の文字
SHOWF2: CALL    PUTC
        INC     HL
        DJNZ    SHOWF1
        POP     HL
        POP     BC
        POP     AF
        RET
FLGNAM: DB      "SZ.H.PNC"      ; ビット 7〜0 の名前（5 と 3 は '.'）

; PUTHEX: A を 16 進 2 桁で出す。AF が壊れる
PUTHEX: PUSH    AF
        RRCA
        RRCA
        RRCA
        RRCA                    ; 上の 4 ビットを下へ
        CALL    PUTHX1
        POP     AF              ; 下の 4 ビット
PUTHX1: AND     0FH             ; 0〜15 にする
        CP      10
        JR      C,PUTHX2        ; 0〜9 ならそのまま
        ADD     A,'A'-'0'-10    ; 10〜15 は A〜F へ
PUTHX2: ADD     A,'0'
; PUTC: A の文字を出し、E を 1 進める。AF が壊れる
PUTC:   PUSH    BC
        PUSH    HL
        CALL    0BE62H          ; ROM の PUTCHR。AF、BC、HL を壊す
        POP     HL
        POP     BC
        INC     E
        RET
