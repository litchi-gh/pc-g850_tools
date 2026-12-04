; 講座 2 回「レジスタと LD」の例 2-3（docs/course/02_REGISTERS.md）
; 02-3: メモリに書いて、BASIC の PEEK で見る
WORK    EQU     0180H           ; 結果を置く番地

        ORG     0100H

START:  LD      A,200           ; A = 200（C8h）
        LD      (WORK),A        ; 0180h に A を書く
        LD      HL,1234H
        LD      (WORK+2),HL     ; 0182h に L（34h）、0183h に H（12h）
        LD      A,(WORK)        ; メモリから A へ読む
        LD      (WORK+1),A      ; 0181h にも同じ値
        RET
        END
