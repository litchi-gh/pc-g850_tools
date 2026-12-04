; pad.inc: ゲーム用のキー入力です（押している間と、同時押しが分かります）
;
;           CALL  pad_read          ; A = (pad_now) = 押されているキー
;           AND   PAD_LEFT
;           JR    NZ,go_left
;           LD    A,(pad_new)       ; 今押されたところのキー
;           AND   PAD_SPACE
;
; 何度も押し直さなくてよいものは pad_now、1 回だけ効かせるものは pad_new を見ます。
; ほかのキーは、keycode.inc のキーコードを A に入れて pad_key を呼ぶと調べられます。
; キーの行列（ポート 11h、10h）と BREAK（ポート 1Fh）を直接読みます。BASIC の CALL から
; 入ったときのように、割り込みが止まっているときに使います。読んだ後、11h は 0 に戻します。
; INCLUDE はプログラムの後ろ（最後の RET の後）に置きます。

PAD_LEFT        EQU   01H       ; ←
PAD_RIGHT       EQU   02H       ; →
PAD_UP          EQU   04H       ; ↑
PAD_DOWN        EQU   08H       ; ↓
PAD_SPACE       EQU   10H       ; SPACE
PAD_RETURN      EQU   20H       ; RETURN
PAD_BREAK       EQU   80H       ; BREAK（ON）

pad_now:        DB    0         ; 押されているキー
pad_new:        DB    0         ; 前に読んだときは押されていなかったキー

; キーを読んで pad_now と pad_new を決め、A = pad_now で返す。壊すもの: AF、BC
pad_read:
        LD    C,0
        LD    A,08H             ; 行 3: ↓ 40h、↑ 80h、SPACE 20h
        CALL  pad_row
        BIT   6,A
        JR    Z,pad_read1
        SET   3,C
pad_read1:
        BIT   7,A
        JR    Z,pad_read2
        SET   2,C
pad_read2:
        BIT   5,A
        JR    Z,pad_read3
        SET   4,C
pad_read3:
        LD    A,10H             ; 行 4: ← 01h、→ 02h、RETURN 80h
        CALL  pad_row
        BIT   0,A
        JR    Z,pad_read4
        SET   0,C
pad_read4:
        BIT   1,A
        JR    Z,pad_read5
        SET   1,C
pad_read5:
        BIT   7,A
        JR    Z,pad_read6
        SET   5,C
pad_read6:
        IN    A,(1FH)           ; ビット 7 が BREAK
        AND   80H
        OR    C
        LD    C,A
        LD    A,(pad_now)
        CPL
        AND   C
        LD    (pad_new),A
        LD    A,C
        LD    (pad_now),A
        RET

; 行のビット A を選んで列のビットを A に返す。壊すもの: AF、B
pad_row:
        OUT   (11H),A
        LD    B,146             ; 行を選んでから読むまで少し待つ
pad_row1:
        DJNZ  pad_row1
        IN    A,(10H)
        PUSH  AF
        XOR   A
        OUT   (11H),A
        POP   AF
        RET

; キーコード A（01h〜51h。keycode.inc の KEY_ の名前）のキーを押していれば Z = 0（A ≠ 0）。
; 行列の 1 行だけを読むので、どのキーでも調べられる（SHIFT は行列の外なので調べられない）。
; 壊すもの: AF
pad_key:
        CP    51H               ; BREAK（KEY_BREAK）は行列の外
        JR    Z,pad_key3
        PUSH  BC
        DEC   A
        LD    C,A               ; C = 8 × 行 + 列
        AND   07H
        CALL  pad_bit           ; A = 列のビット
        PUSH  AF
        LD    A,C
        RRCA
        RRCA
        RRCA
        AND   1FH               ; A = 行（0〜9）
        CP    8
        JR    NC,pad_key1
        CALL  pad_bit           ; 行 0〜7 はポート 11h
        CALL  pad_row
        JR    pad_key2
pad_key1:
        ADD   A,0C1H-8          ; 行 8、9 はポート 12h のビット 0、1（ビット 6、7 は 1 のまま）
        OUT   (12H),A
        LD    B,146
pad_key4:
        DJNZ  pad_key4
        IN    A,(10H)
        LD    B,A
        LD    A,0C0H            ; ROM のふだんの値に戻す
        OUT   (12H),A
        LD    A,B
pad_key2:
        POP   BC                ; B = 列のビット
        AND   B
        POP   BC
        RET
pad_key3:
        IN    A,(1FH)
        AND   80H
        RET

; A（0〜7）のビットだけが 1 の値を A に返す。壊すもの: AF、B
pad_bit:
        LD    B,A
        INC   B
        LD    A,80H
pad_bit1:
        RLCA
        DJNZ  pad_bit1
        RET

; BREAK が離されるまで待つ（BREAK で BASIC に戻る前に）。壊すもの: AF
pad_wait_break:
        IN    A,(1FH)
        RLCA
        JR    C,pad_wait_break
        RET
