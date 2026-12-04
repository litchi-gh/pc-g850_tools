; keycode_sdas.inc: キーコードに名前を付けたものです（SDCC の sdasz80 の書式。名前 = 値 だけ）
; syntax: sdas
;
; 拡張の inc/keycode.inc（g850asm の書式）から scripts/sdas-includes.js で作ったものです。直すときは
; keycode.inc を直して、node scripts/sdas-includes.js で作り直します。名前と値と説明は keycode.inc と同じです。
;
;           .include "keycode_sdas.inc"
;
; sdasz80 は名前の大文字と小文字を区別します。名前は大文字で書きます。docs/tools/34_SDAS.md も見てください。

KEY_NONE        =     0x00      ; 何も押していない
KEY_OFF         =     0x01
KEY_Q           =     0x02
KEY_W           =     0x03
KEY_E           =     0x04
KEY_R           =     0x05
KEY_T           =     0x06
KEY_Y           =     0x07
KEY_U           =     0x08
KEY_A           =     0x09
KEY_S           =     0x0A
KEY_D           =     0x0B
KEY_F           =     0x0C
KEY_G           =     0x0D
KEY_H           =     0x0E
KEY_J           =     0x0F
KEY_K           =     0x10
KEY_Z           =     0x11
KEY_X           =     0x12
KEY_C           =     0x13
KEY_V           =     0x14
KEY_B           =     0x15
KEY_N           =     0x16
KEY_M           =     0x17
KEY_COMMA       =     0x18      ; ,
KEY_BASIC       =     0x19
KEY_TEXT        =     0x1A
KEY_CAPS        =     0x1B
KEY_KANA        =     0x1C      ; カナ
KEY_TAB         =     0x1D
KEY_SPACE       =     0x1E
KEY_DOWN        =     0x1F      ; ↓
KEY_UP          =     0x20      ; ↑
KEY_LEFT        =     0x21      ; ←
KEY_RIGHT       =     0x22      ; →
KEY_ANS         =     0x23
KEY_0           =     0x24
KEY_PERIOD      =     0x25      ; .
KEY_EQUAL       =     0x26      ; =
KEY_PLUS        =     0x27      ; +
KEY_RETURN      =     0x28      ; RETURN（ENTER）
KEY_L           =     0x29
KEY_SEMICOLON   =     0x2A      ; ;
KEY_CONST       =     0x2B
KEY_1           =     0x2C
KEY_2           =     0x2D
KEY_3           =     0x2E
KEY_MINUS       =     0x2F      ; −
KEY_MPLUS       =     0x30      ; M+
KEY_I           =     0x31
KEY_O           =     0x32
KEY_INS         =     0x33
KEY_4           =     0x34
KEY_5           =     0x35
KEY_6           =     0x36
KEY_ASTERISK    =     0x37      ; *
KEY_RCM         =     0x38      ; R・CM
KEY_P           =     0x39
KEY_BS          =     0x3A
KEY_PI          =     0x3B      ; π
KEY_7           =     0x3C
KEY_8           =     0x3D
KEY_9           =     0x3E
KEY_SLASH       =     0x3F      ; /
KEY_RPAREN      =     0x40      ; )
KEY_NPR         =     0x41      ; nPr
KEY_DEG         =     0x42      ; →DEG
KEY_ROOT        =     0x43      ; √
KEY_SQUARE      =     0x44      ; x²
KEY_POWER       =     0x45      ; y^x
KEY_LPAREN      =     0x46      ; (
KEY_RECIP       =     0x47      ; 1/x
KEY_MDF         =     0x48
KEY_2NDF        =     0x49
KEY_SIN         =     0x4A
KEY_COS         =     0x4B
KEY_LN          =     0x4C
KEY_LOG         =     0x4D
KEY_TAN         =     0x4E
KEY_FE          =     0x4F      ; F←→E
KEY_CLS         =     0x50
KEY_BREAK       =     0x51      ; ON（BREAK）。行列の外のキー
KEY_MANY        =     0x52      ; 2 つ以上を同時に押している
KEY_SHIFT       =     0x80      ; SHIFT を押しているときに足される

; KEY2CHR（BE56h）が返す、文字でないもの（docs/analysis の 9 章 §9.5.2 で確かめたもの）
CHR_BASIC       =     0x01      ; BASIC のキー
CHR_TEXT        =     0x02      ; TEXT のキー
CHR_OFF         =     0x06      ; OFF のキー
CHR_RETURN      =     0x0D      ; RETURN（ENTER）のキー
CHR_2NDF        =     0x10      ; 2ndF のキー
CHR_CAPS        =     0x14      ; CAPS のキー
CHR_KEYWORD     =     0xFE      ; SIN などのキーワードのキー（B = 中間コードの 2 バイト目）
