; random.inc: 乱数です（16 ビットの LFSR。65535 回で一回り）
;
;           CALL  random            ; A = 0〜255
;           LD    C,10
;           CALL  random_below      ; A = 0〜9
;
; 始めに random_seed（2 バイト、0 以外）を変えると、別の並びになります。キーを待つ間に
; 数え続けた値や、LD A,R の値を混ぜると、動かすたびに違う並びになります。
; INCLUDE はプログラムの後ろ（最後の RET の後）に置きます。

random_seed:    DW    0ACE1H    ; 種（0 にしない）

; A に 0〜255 の乱数を返す。右へ 1 ビットずらし、出たビットが 1 なら B400h と XOR する、を 8 回。
; 壊すもの: AF、B
random:
        PUSH  HL
        LD    HL,(random_seed)
        LD    B,8
random1:
        SRL   H
        RR    L
        JR    NC,random2
        LD    A,H
        XOR   0B4H
        LD    H,A
random2:
        DJNZ  random1
        LD    (random_seed),HL
        LD    A,L
        POP   HL
        RET

; A に 0〜C−1 の乱数を返す（C = 1〜255）。乱数 × C の上の 8 ビットなので、
; 割った余りより偏りが少ない。壊すもの: AF、B
random_below:
        PUSH  HL
        PUSH  DE
        CALL  random
        LD    E,A
        LD    D,0
        LD    HL,0
        LD    A,C
        LD    B,8
random_below1:
        ADD   HL,HL
        RLA
        JR    NC,random_below2
        ADD   HL,DE
random_below2:
        DJNZ  random_below1
        LD    A,H               ; HL = 乱数 × C
        POP   DE
        POP   HL
        RET
