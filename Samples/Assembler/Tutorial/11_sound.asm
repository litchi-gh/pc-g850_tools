; 講座 11 回「音を鳴らす」の例 11-1（docs/course/11_SOUND.md）
; ポート 18h で音を出す: ラ（440 Hz）を 0.5 秒（PC-G850 / g850asm）
; 周波数 = クロック ÷ (52 × N + 134)。N = (クロック ÷ 周波数 − 134) ÷ 52
CLOCK   EQU     8000000         ; CPU のクロック（8 MHz）
FREQ    EQU     440             ; 出したい周波数
N       EQU     (CLOCK/FREQ-134+26)/52   ; +26 は四捨五入のため。8 MHz なら 347

        ORG     0100H

START:  DI                      ; 割り込みを止めておく（CALL で来たときも止まっている）
        LD      HL,N            ; 半周期の長さ
        LD      DE,FREQ/2       ; 波の数 = 周波数 × 0.5 秒
        CALL    TONE
        RET

; 四角い波を DE 回出す。HL = 半周期の長さ N。BREAK で途中で止まる
; 壊すもの: AF、BC、DE
TONE:   LD      (HALF),HL
TONE1:  IN      A,(18H)         ; 11  ほかのビットは残して
        OR      0C0H            ; 7   ビット 7 と 6 を 1（ROM の BEEP と同じ）
        OUT     (18H),A         ; 11
        LD      BC,(HALF)       ; 20
TONE2:  DEC     BC              ; 6   26 × N − 5 ステート待つ
        LD      A,B             ; 4
        OR      C               ; 4
        JR      NZ,TONE2        ; 12/7
        IN      A,(18H)         ; 11
        AND     3FH             ; 7   ビット 7 と 6 を 0
        OUT     (18H),A         ; 11
        LD      BC,(HALF)       ; 20
TONE3:  DEC     BC              ; 6   同じだけ待つ
        LD      A,B             ; 4
        OR      C               ; 4
        JR      NZ,TONE3        ; 12/7
        IN      A,(1FH)         ; 11  BREAK（ビット 7）を見る
        RLCA                    ; 4
        RET     C               ; 5   押されていれば止める（音は 0 で終わっている）
        DEC     DE              ; 6
        LD      A,D             ; 4
        OR      E               ; 4
        JR      NZ,TONE1        ; 12/7
        RET

HALF:   DW      0
        END
