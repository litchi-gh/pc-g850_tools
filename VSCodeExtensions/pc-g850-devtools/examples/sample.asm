; PC-G850 シリーズ（Z80）のサンプル。間違いの表示、候補、説明、定義へ移動を試す。
; 5 行目に文字列を出して戻る。エミュレータ（PC-G850V の ROM）で CALL &H100 を確かめてある。
        INCLUDE "g850.inc"      ; ROM の呼び出し口の名前
        INCLUDE "hardware.inc"  ; ポートの名前
        ORG   0100H

start:  LD    HL,msg            ; 文字列の先頭
        LD    B,msg_end-msg     ; 文字数
        LD    DE,0500H          ; 5 行目の左端
        CALL  PRINT
        CALL  sum
        RET

; アドレッシングの例: table の 4 バイトを足して total と WORK に置く。壊すもの: AF、B、HL、IX
sum:    LD    HL,table          ; 即値
        LD    IX,table          ; インデックスレジスタ
        XOR   A
        LD    B,4
sum1:   ADD   A,(HL)            ; レジスタ間接
        INC   HL
        DJNZ  sum1
        LD    (IX+4),A          ; インデックス + 変位（table の 4 バイト後ろ = total）
        LD    (WORK),A          ; 直接（番地）
        IN    A,(PORT_BREAK)    ; ポート（hardware.inc の名前）
        RET

WORK:   DB    0                 ; 結果を置く所（プログラムの中に取る）
table:  DB    1,2,3,4
total:  DB    0
msg:    DB    "HELLO, Z80!"
msg_end:
        DW    msg_end-msg
        END
