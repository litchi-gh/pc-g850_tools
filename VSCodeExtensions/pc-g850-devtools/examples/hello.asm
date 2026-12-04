; エミュレータでのデバッグとテストのサンプル（PC-G850 / Z80、g850asm）。
; F5（エミュレータでデバッグ）で、機械語エリアを確保して書き込み、BASIC で CALL &H100 を実行する。
; テストは hello.g850test.json（テスト エクスプローラーから実行）。
        INCLUDE "g850.inc"      ; ROM の呼び出し口の名前（PRINT など）
        ORG   0100H

; 5 行目（いちばん下）の左端に文字列を出して BASIC へ戻る。
start:  LD    HL,msg            ; 文字列の先頭
        LD    B,msg_end-msg     ; 文字数
        LD    DE,0500H          ; D = 行（0〜5）、E = 桁（0〜23）
        CALL  PRINT             ; AF、BC、DE、HL が壊れる
        RET                     ; BASIC へ戻る

; WORK と WORK+1 を足して WORK+2 に置く（A に結果、桁上がりはキャリー）。
add2:   LD    A,(WORK+1)
        LD    B,A
        LD    A,(WORK)
        ADD   A,B
        LD    (WORK+2),A
        RET

WORK:   DB    0,0,0             ; add2 の入力 2 バイトと結果
msg:    DB    "HELLO, PC-G850!"
msg_end:
        END
