; 講座 7 回「ROM のルーチンを使う」の例 7-1（docs/course/07_ROM_CALLS.md）
; 07-1: 画面を消し、まん中に文字列を出して、キーを待ってから戻る
PUTCHRS EQU     0BFEEH          ; A の文字を B 個、D 行 E 桁から（画面の下で止まる）
PRINT   EQU     0BFF1H          ; HL からの B 文字を D 行 E 桁から
GETCHR  EQU     0BCFDH          ; キーを待ち、A にキーコードを返す

        ORG     0100H

START:  LD      A,' '
        LD      B,144           ; 24 桁 × 6 行
        LD      DE,0000H
        CALL    PUTCHRS         ; 画面を全部空白にする
        LD      HL,TITLE
        LD      B,TITLEE-TITLE  ; 文字数
        LD      DE,0207H        ; 2 行 7 桁（(24 - 10) / 2 = 7）
        CALL    PRINT
        LD      HL,PUSHK
        LD      B,PUSHKE-PUSHK
        LD      DE,0405H        ; 4 行 5 桁
        CALL    PRINT
        CALL    GETCHR          ; 何かキーを押すまで待つ
        RET

TITLE:  DB      "G850 COURSE"
TITLEE:
PUSHK:  DB      "PUSH ANY KEY"
PUSHKE:
