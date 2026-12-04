; game.inc: ゲームの始まりと終わり、時間待ち、音です（g850.inc と hardware.inc、または e200.inc か g815.inc が要ります）
;
;           INCLUDE "g850.inc"      ; 名前だけなので先頭に置ける
;           INCLUDE "hardware.inc"
;           ORG   0100H
;   start:  CALL  game_start        ; 最初に 1 回（CALL を打った RETURN が離されるまで待つ）
;   loop:   ...                     ; 1 コマぶんの仕事
;           LD    A,3
;           CALL  game_wait         ; 約 30 ミリ秒待つ
;           ...
;           CALL  game_end          ; BASIC に戻る前に 1 回
;           RET
;           INCLUDE "game.inc"      ; ルーチンなので、プログラムの後ろ（最後の RET の後）に置く
;
; game_end は、音を止め、全部のキー（BREAK を含む）が離されるのを待ってから、画面を消します。
; 押したままのキーが BASIC の入力に入ったり、BREAK でプログラムが止まったりしないためです。
; 時間はステート数を数えて待つので、CPU の速さで変わります。待つ回数は CPU_KHZ（hardware.inc は 8000、
; e200.inc と g815.inc は 4000）から決めます。PC-G850 は実機（PC-G850VS で測った約 8 MHz）もエミュレータも 8 MHz です。
; PC-E200 / E220 と PC-G815 の画面は 24 桁 × 4 行なので、game_end は 96 文字を消します。

; 始める: 割り込みを止め、音を止め、全部のキーが離されるまで待つ。壊すもの: AF、B
game_start:
        DI                      ; BASIC の CALL から来たときは、もう止まっている
        CALL  sound_off
        JP    game_keys_up

; 終わる: 音を止め、全部のキーが離されるまで待ち、画面を消す。壊すもの: AF、BC、DE、HL
game_end:
        CALL  sound_off
        CALL  game_keys_up
        LD    A,' '
        LD    B,LCD_ROWS*LCD_COLUMNS ; 24 桁 × 6 行（E200、G815 は × 4 行）
        LD    DE,0000H
        JP    PUTCHRS           ; ROM で空白を並べる（ROM の覚えている画面の文字も消える）

; 何かキー（BREAK を含む）を押していれば Z = 0。壊すもの: AF、B
game_key_any:
        LD    A,0FFH
        OUT   (PORT_KEYROW),A   ; 行 0〜7 を全部選ぶ
        LD    A,0C3H
        OUT   (PORT_KEYROW2),A  ; 行 8、9 も（ビット 6、7 は ROM と同じく 1 のまま）
        LD    B,146             ; 選んでから読むまで待つ
game_key_any1:
        DJNZ  game_key_any1
        IN    A,(PORT_KEY)
        LD    B,A
        XOR   A
        OUT   (PORT_KEYROW),A
        LD    A,0C0H
        OUT   (PORT_KEYROW2),A
        IN    A,(PORT_BREAK)
        AND   IN_BREAK
        OR    B
        RET

; 全部のキー（BREAK を含む）が離されるまで待つ。壊すもの: AF、B
game_keys_up:
        CALL  game_key_any
        JR    NZ,game_keys_up
        RET

; A × 約 10 ミリ秒（8 MHz のとき 80,000 ステート、4 MHz のとき 40,000 ステート）待つ。A = 0 なら 256 回。
; 壊すもの: AF、BC
game_wait:
        LD    C,A
game_wait1:
        LD    A,0+(CPU_KHZ+167)/334 ; 8 MHz で 24、4 MHz で 12
game_wait2:
        LD    B,0
game_wait3:
        DJNZ  game_wait3        ; 3,323 ステート
        DEC   A
        JR    NZ,game_wait2
        DEC   C
        JR    NZ,game_wait1
        RET

; 四角い波の音を DE 回出す。HL = 半周期の長さ N（1 以上）。周波数は、8 MHz のとき
; 8,000,000 ÷ (52 × N + 110) Hz（N = 348 で約 440 Hz。4 MHz なら N = 172 で約 440 Hz）。BREAK を押すと途中で止まる。
; 割り込みを止めて呼ぶ。壊すもの: AF、BC、DE
sound_tone:
        IN    A,(PORT_OUT)
        OR    OUT_BUZZER        ; 上げる
        OUT   (PORT_OUT),A
        LD    B,H
        LD    C,L
sound_tone1:
        DEC   BC
        LD    A,B
        OR    C
        JR    NZ,sound_tone1
        IN    A,(PORT_OUT)
        AND   0FFH-OUT_BUZZER   ; 下げる（ほかのビットは残す）
        OUT   (PORT_OUT),A
        LD    B,H
        LD    C,L
sound_tone2:
        DEC   BC
        LD    A,B
        OR    C
        JR    NZ,sound_tone2
        IN    A,(PORT_BREAK)
        RLCA
        RET   C                 ; BREAK で止める
        DEC   DE
        LD    A,D
        OR    E
        JR    NZ,sound_tone
        RET

; 音の線を下げる（ほかのビットは残す）。壊すもの: AF
sound_off:
        IN    A,(PORT_OUT)
        AND   0FFH-OUT_BUZZER
        OUT   (PORT_OUT),A
        RET
