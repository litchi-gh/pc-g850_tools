; screen_part.inc: 仮想画面の四角い一部だけを液晶に送ります（screen.inc と g850.inc が要ります）
;
;           LD    A,40
;           LD    (screen_part_x),A ; 左端の x（0〜143）
;           LD    A,64
;           LD    (screen_part_w),A ; 幅（1〜144。x + 幅は 144 まで）
;           LD    A,0EH             ; 送る行のビット（ビット 0〜5 が行 0〜5）。ここでは行 1〜3
;           CALL  screen_part
;
; 送るのは (screen_part_x) から (screen_part_w) 列ぶんで、選んだ行だけです。変わった所だけを
; 送れば、screen_show（864 バイト）より速く終わります。screen_show と同じく表示開始ライン
; （YLINES）を見て送り、1 バイトごとに液晶の BUSY を待ちます。
; INCLUDE はプログラムの後ろ（最後の RET の後）に置きます。

screen_part_x:  DB    0         ; 左端の x
screen_part_w:  DB    0         ; 幅
screen_part_rows: DB  0         ; 作業用

; 仮想画面の四角い一部を液晶に送る。A = 送る行のビット。壊すもの: AF、BC、DE、HL
screen_part:
        AND   3FH
        RET   Z
        LD    (screen_part_rows),A
        LD    A,(screen_part_w)
        OR    A
        RET   Z
        LD    E,0               ; 行
screen_part1:
        LD    HL,screen_part_rows
        SRL   (HL)
        JR    NC,screen_part3   ; この行は送らない
        LD    A,(YLINES)
        ADD   A,E
        AND   07H
        OR    0B0H              ; Bn: 段
        CALL  screen_cmd
        LD    A,(screen_part_x)
        LD    C,A
        AND   0FH               ; 0n: 列の下 4 ビット
        CALL  screen_cmd
        LD    A,C
        RRCA
        RRCA
        RRCA
        RRCA
        AND   0FH
        OR    10H               ; 1n: 列の上 4 ビット
        CALL  screen_cmd
        LD    A,E
        CALL  screen_addr       ; HL = 仮想画面の行 E、列 C
        LD    A,(screen_part_w)
        LD    B,A
screen_part2:
        IN    A,(40H)           ; BUSY（ビット 7）が 0 になるまで待つ
        RLCA
        JR    C,screen_part2
        LD    A,(HL)
        OUT   (41H),A           ; 列は 1 つずつ右へ進む
        INC   HL
        DJNZ  screen_part2
screen_part3:
        INC   E
        LD    A,(screen_part_rows)
        OR    A
        JR    NZ,screen_part1
        RET
