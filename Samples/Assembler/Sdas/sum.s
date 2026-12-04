; 表の数を足し、いちばん大きい数も探す（PC-G850 / Z80、SDCC の sdasz80）
; .area で命令（_CODE）とデータ（_DATA）を分け、マクロと 1$ のラベルを使う例です。
; BASIC から CALL &H100 で呼びます。結果は total（2 バイト）と biggest（1 バイト）に置きます。
	.module	sum

COUNT	=	5			; 表の数の個数

	; HL の指す 1 バイトを DE に足す（DE = DE + (HL)）
	.macro	add_byte
	ld	a,e
	add	a,(hl)
	ld	e,a
	ld	a,d
	adc	a,#0			; 下の桁からの繰り上がり
	ld	d,a
	.endm

	.area	_CODE			; 0100h から
start::
	ld	hl,#table
	ld	de,#0			; DE = 合計
	ld	c,#0			; C = いちばん大きい数
	ld	b,#COUNT
1$:	add_byte
	ld	a,(hl)
	cp	c
	jr	c,2$			; A < C なら C はそのまま
	ld	c,a
2$:	inc	hl
	djnz	1$
	ld	(total),de
	ld	a,c
	ld	(biggest),a
	ret

	.area	_DATA			; _CODE のすぐ後ろに置かれる
table:	.db	3, 1, 4, 1, 5
total:	.dw	0
biggest:	.db	0
