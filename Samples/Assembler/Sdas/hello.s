; 画面に文字を出して戻る（PC-G850 / Z80、SDCC の sdasz80）
; Basics/hello.asm を sdasz80 の書き方にしたものです。4 行目の左端に HELLO SDAS! と出します。
	.module	hello
	.include "g850_sdas.inc"	; PRINT、PUTCHR などの ROM の番地

	.area	_CODE			; 0100h から（リンカの -b _CODE=0x100）
start::
	ld	hl,#msg			; 文字列の先頭
	ld	b,#msg_end-msg		; 文字数
	ld	de,#0x0400		; D = 4 行目、E = 0 桁目
	call	PRINT			; 戻ると DE は最後の文字の位置
	inc	e			; 1 桁右へ
	ld	a,#'!
	call	PUTCHR
	ret

msg:	.ascii	"HELLO SDAS"
msg_end:
