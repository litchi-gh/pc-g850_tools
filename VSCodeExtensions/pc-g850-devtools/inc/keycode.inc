; keycode.inc: キーコード（GETCHR、INKEY、KEYSCAN が返す番号）に名前を付けたものです（EQU だけ）
;
;           INCLUDE "g850.inc"
;           INCLUDE "keycode.inc"
;           ORG   0100H
;   wait:   CALL  GETCHR            ; A = キーコード
;           CP    KEY_RETURN
;           RET   Z
;           CP    KEY_LEFT
;           JR    Z,go_left
;
; キーコードはキーの場所の番号で、文字のコードではありません（A のキーは 09h、文字の A は 41h）。
; 8 × 行 + 列 + 1 で、行と列はキーの行列（ポート 11h、12h の行、10h の列）のものです。
; SHIFT を押していると 80h が足されます（KEY_SHIFT。KEY_BREAK には足されない）。
; 文字にするには KEY2CHR（BE56h）を呼びます。pad.inc の pad_key は、この番号のキーを直接読みます。
; 根拠は docs/analysis の 6 章（キーボード）§6.6 です。

KEY_NONE        EQU   00H       ; 何も押していない
KEY_OFF         EQU   01H
KEY_Q           EQU   02H
KEY_W           EQU   03H
KEY_E           EQU   04H
KEY_R           EQU   05H
KEY_T           EQU   06H
KEY_Y           EQU   07H
KEY_U           EQU   08H
KEY_A           EQU   09H
KEY_S           EQU   0AH
KEY_D           EQU   0BH
KEY_F           EQU   0CH
KEY_G           EQU   0DH
KEY_H           EQU   0EH
KEY_J           EQU   0FH
KEY_K           EQU   10H
KEY_Z           EQU   11H
KEY_X           EQU   12H
KEY_C           EQU   13H
KEY_V           EQU   14H
KEY_B           EQU   15H
KEY_N           EQU   16H
KEY_M           EQU   17H
KEY_COMMA       EQU   18H       ; ,
KEY_BASIC       EQU   19H
KEY_TEXT        EQU   1AH
KEY_CAPS        EQU   1BH
KEY_KANA        EQU   1CH       ; カナ
KEY_TAB         EQU   1DH
KEY_SPACE       EQU   1EH
KEY_DOWN        EQU   1FH       ; ↓
KEY_UP          EQU   20H       ; ↑
KEY_LEFT        EQU   21H       ; ←
KEY_RIGHT       EQU   22H       ; →
KEY_ANS         EQU   23H
KEY_0           EQU   24H
KEY_PERIOD      EQU   25H       ; .
KEY_EQUAL       EQU   26H       ; =
KEY_PLUS        EQU   27H       ; +
KEY_RETURN      EQU   28H       ; RETURN（ENTER）
KEY_L           EQU   29H
KEY_SEMICOLON   EQU   2AH       ; ;
KEY_CONST       EQU   2BH
KEY_1           EQU   2CH
KEY_2           EQU   2DH
KEY_3           EQU   2EH
KEY_MINUS       EQU   2FH       ; −
KEY_MPLUS       EQU   30H       ; M+
KEY_I           EQU   31H
KEY_O           EQU   32H
KEY_INS         EQU   33H
KEY_4           EQU   34H
KEY_5           EQU   35H
KEY_6           EQU   36H
KEY_ASTERISK    EQU   37H       ; *
KEY_RCM         EQU   38H       ; R・CM
KEY_P           EQU   39H
KEY_BS          EQU   3AH
KEY_PI          EQU   3BH       ; π
KEY_7           EQU   3CH
KEY_8           EQU   3DH
KEY_9           EQU   3EH
KEY_SLASH       EQU   3FH       ; /
KEY_RPAREN      EQU   40H       ; )
KEY_NPR         EQU   41H       ; nPr
KEY_DEG         EQU   42H       ; →DEG
KEY_ROOT        EQU   43H       ; √
KEY_SQUARE      EQU   44H       ; x²
KEY_POWER       EQU   45H       ; y^x
KEY_LPAREN      EQU   46H       ; (
KEY_RECIP       EQU   47H       ; 1/x
KEY_MDF         EQU   48H
KEY_2NDF        EQU   49H
KEY_SIN         EQU   4AH
KEY_COS         EQU   4BH
KEY_LN          EQU   4CH
KEY_LOG         EQU   4DH
KEY_TAN         EQU   4EH
KEY_FE          EQU   4FH       ; F←→E
KEY_CLS         EQU   50H
KEY_BREAK       EQU   51H       ; ON（BREAK）。行列の外のキー
KEY_MANY        EQU   52H       ; 2 つ以上を同時に押している
KEY_SHIFT       EQU   80H       ; SHIFT を押しているときに足される

; KEY2CHR（BE56h）が返す、文字でないもの（docs/analysis の 9 章 §9.5.2 で確かめたもの）
CHR_BASIC       EQU   01H       ; BASIC のキー
CHR_TEXT        EQU   02H       ; TEXT のキー
CHR_OFF         EQU   06H       ; OFF のキー
CHR_RETURN      EQU   0DH       ; RETURN（ENTER）のキー
CHR_2NDF        EQU   10H       ; 2ndF のキー
CHR_CAPS        EQU   14H       ; CAPS のキー
CHR_KEYWORD     EQU   0FEH      ; SIN などのキーワードのキー（B = 中間コードの 2 バイト目）
