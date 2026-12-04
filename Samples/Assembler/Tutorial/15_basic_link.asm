; 講座 15 回「BASIC と組み合わせる」の例 15-1（docs/course/15_BASIC_LINK.md）
; BASIC から渡された 2 つの数（0〜65535）を掛けて、32 ビットの積を返す（PC-G850 / g850asm）
; 受け渡しの場所（BASIC から POKE / PEEK する）
NUMA    EQU     01F0H           ; 2 バイト（下位が先）
NUMB    EQU     01F2H           ; 2 バイト
RESULT  EQU     01F4H           ; 4 バイト（下位が先）

        ORG     0100H

START:  LD      BC,(NUMA)
        LD      DE,(NUMB)
        CALL    MUL16           ; DE:HL = BC × DE
        LD      (RESULT),HL     ; 下の 2 バイト
        LD      (RESULT+2),DE   ; 上の 2 バイト
        RET

; DE:HL = BC × DE（符号なし 16 ビット × 16 ビット → 32 ビット）
; DE の上のビットから順に押し出しながら、空いた所に積の上の半分を作っていく
; 壊すもの: AF
MUL16:  LD      HL,0
        LD      A,16
MUL16A: ADD     HL,HL           ; DE:HL を 32 ビットとして左へ 1 ビット
        RL      E
        RL      D               ; 押し出された掛ける数のビットがキャリーへ
        JR      NC,MUL16B
        ADD     HL,BC           ; ビットが 1 なら BC を足す
        JR      NC,MUL16B
        INC     DE              ; 繰り上がりを上の半分へ
MUL16B: DEC     A
        JR      NZ,MUL16A
        RET
        END
