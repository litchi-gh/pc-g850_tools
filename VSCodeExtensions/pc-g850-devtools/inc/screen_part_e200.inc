; screen_part_e200.inc: 仮想画面の四角い一部だけを液晶に送ります（PC-E200 / E220、screen_e200.inc が要ります）
;
; screen_part.inc の PC-E200 / E220 版です。ルーチンの名前と使い方は screen_part.inc と同じで、行は 0〜3 です。
;
;           LD    A,40
;           LD    (screen_part_x),A ; 左端の x（0〜143）
;           LD    A,64
;           LD    (screen_part_w),A ; 幅（1〜144。x + 幅は 144 まで）
;           LD    A,06H             ; 送る行のビット（ビット 0〜3 が行 0〜3）。ここでは行 1、2
;           CALL  screen_part
;
; 送る仕事は screen_e200.inc の screen_send がします（screen_show も同じものを使う）。
; INCLUDE はプログラムの後ろ（最後の RET の後）に置きます。

screen_part_x:  DB    0         ; 左端の x
screen_part_w:  DB    0         ; 幅

; 仮想画面の四角い一部を液晶に送る。A = 送る行のビット。壊すもの: AF、BC、DE、HL
screen_part:
        PUSH  AF
        LD    A,(screen_part_w)
        LD    B,A
        LD    A,(screen_part_x)
        LD    C,A
        POP   AF
        JP    screen_send
