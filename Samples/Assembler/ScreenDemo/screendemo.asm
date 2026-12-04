; ScreenDemo: 仮想画面に背景、玉、文字を描き、変わった所だけを液晶に送るデモ（PC-G850 / Z80、g850asm）
; 拡張機能の INCLUDE ファイル（screen、sprite、text、screen_part、pad、game、random）の使い方の例。
;
;   CALL &H100     玉が 4 つ跳ね回る。SPACE で玉を 1 つ足す（8 つまで）。BREAK で BASIC に戻る。
;
; 行 0 は見出し（玉の数とコマの数）、行 1〜5 は玉の場。1 コマごとに、場（行 1〜5）は背景を写して
; 玉を描き直してから screen_part で送り、見出しは変わった数の所だけを送る。
; テストは screendemo_test.asm（このファイルを INCLUDE する）から呼ぶ。
        INCLUDE "g850.inc"      ; ROM の名前（PUTCHRS、YLINES、CURPAGE など）
        INCLUDE "hardware.inc"  ; ポートの名前
        ORG   0100H

MAXBALL EQU   8                 ; 玉の数の上限
NUMBERX EQU   30                ; 見出しの玉の数の x（"BALLS" の後ろ）
FRAMEX  EQU   114               ; 見出しのコマの数の x（右端の 5 桁）

start:  CALL  game_start        ; 割り込みを止め、キーが全部離されるまで待つ
        LD    A,R               ; 動かすたびに違う乱数にする
        LD    HL,random_seed
        XOR   (HL)
        OR    01H               ; 種を 0 にしない
        LD    (HL),A
        CALL  init
        CALL  screen_show       ; 最初の 1 回だけ全部を送る
loop:   CALL  pad_read
        LD    A,(pad_new)
        AND   PAD_SPACE
        CALL  NZ,add_ball       ; SPACE を押したところで玉を足す
        CALL  frame             ; 玉を動かして場を描き直す
        LD    A,3EH             ; 行 1〜5
        LD    HL,0 * 256 + 144  ; x = 0、幅 144
        CALL  send
        CALL  show_frames       ; コマの数を描いて、その所だけを送る
        LD    A,2
        CALL  game_wait         ; 約 20 ミリ秒
        LD    A,(pad_now)
        AND   PAD_BREAK
        JR    Z,loop
        JP    game_end          ; 画面を消して BASIC に戻る

; 玉を決まった 4 つにし、背景と見出しを仮想画面に描く。壊すもの: AF、BC、DE、HL
init:   LD    HL,first
        LD    DE,balls
        LD    BC,4 * 4
        LDIR
        LD    A,4
        LD    (nballs),A
        LD    HL,0
        LD    (frames),HL
        LD    HL,bg
        CALL  screen_load
        XOR   A
        LD    (text_x),A
        LD    (text_row),A
        LD    HL,title
        CALL  text_draw         ; "BALLS"
        CALL  draw_count
        JP    draw_frames

; 玉を 1 つ足す（乱数の場所と向き）。MAXBALL なら何もしない。壊すもの: AF、BC、DE、HL、IX
add_ball:
        LD    A,(nballs)
        CP    MAXBALL
        RET   NC
        LD    E,A
        INC   A
        LD    (nballs),A
        LD    D,0
        LD    IX,balls
        ADD   IX,DE
        ADD   IX,DE
        ADD   IX,DE
        ADD   IX,DE             ; IX = balls + 4 × 番号
        LD    C,137
        CALL  random_below
        LD    (IX+0),A          ; x = 0〜136
        LD    C,33
        CALL  random_below
        ADD   A,8
        LD    (IX+1),A          ; y = 8〜40
        CALL  random
        AND   01H
        INC   A                 ; 1 か 2
        LD    (IX+2),A
        CALL  random
        RLCA
        JR    NC,add_ball1
        LD    A,(IX+2)
        NEG                     ; 左向き
        LD    (IX+2),A
add_ball1:
        CALL  random
        AND   02H
        DEC   A                 ; −1 か 1
        LD    (IX+3),A
        CALL  draw_count
        LD    A,01H             ; 行 0
        LD    HL,NUMBERX * 256 + 30
        JP    send

; 1 コマ: コマの数を足し、玉を動かし、場（行 1〜5）に背景を写して玉を描く。
; 壊すもの: AF、BC、DE、HL、IX
frame:  LD    HL,(frames)
        INC   HL
        LD    (frames),HL
        LD    IX,balls
        LD    A,(nballs)
        LD    B,A
frame1: CALL  move
        LD    DE,4
        ADD   IX,DE
        DJNZ  frame1
        LD    HL,bg+144         ; 場の背景を写す
        LD    DE,screen+144
        LD    BC,5 * 144
        LDIR
        LD    IX,balls
        LD    A,(nballs)
        LD    B,A
frame2: PUSH  BC
        PUSH  IX
        LD    B,(IX+0)
        LD    C,(IX+1)
        LD    A,(frames)
        RRCA
        RRCA
        AND   01H               ; 4 コマごとに白と黒を入れ替える
        LD    IX,ball
        CALL  sprite_draw
        POP   IX
        POP   BC
        LD    DE,4
        ADD   IX,DE
        DJNZ  frame2
        RET

; IX の玉を 1 コマ動かす。場の端（x = 0〜136、y = 8〜40）で跳ね返る。壊すもの: AF
move:   LD    A,(IX+0)
        ADD   A,(IX+2)
        CP    137
        JR    C,move1           ; 0〜136 ならそのまま（負は 80h 以上になる）
        LD    A,(IX+2)
        NEG
        LD    (IX+2),A
        ADD   A,(IX+0)
move1:  LD    (IX+0),A
        LD    A,(IX+1)
        ADD   A,(IX+3)
        CP    8
        JR    C,move2
        CP    41
        JR    C,move3
move2:  LD    A,(IX+3)
        NEG
        LD    (IX+3),A
        ADD   A,(IX+1)
move3:  LD    (IX+1),A
        RET

; 見出しに玉の数を描く。壊すもの: AF、BC、DE、HL
draw_count:
        LD    A,NUMBERX
        LD    (text_x),A
        XOR   A
        LD    (text_row),A
        LD    A,(nballs)
        LD    L,A
        LD    H,0
        JP    number_draw

; 見出しにコマの数を描く。壊すもの: AF、BC、DE、HL
draw_frames:
        LD    A,FRAMEX
        LD    (text_x),A
        XOR   A
        LD    (text_row),A
        LD    HL,(frames)
        JP    number_draw

; コマの数を描いて、その所だけを送る。壊すもの: AF、BC、DE、HL
show_frames:
        CALL  draw_frames
        LD    A,01H
        LD    HL,FRAMEX * 256 + 30
                                ; send へそのまま進む

; 仮想画面の一部を送る。A = 行のビット、H = x、L = 幅。壊すもの: AF、BC、DE、HL
send:   PUSH  AF
        LD    A,H
        LD    (screen_part_x),A
        LD    A,L
        LD    (screen_part_w),A
        POP   AF
        JP    screen_part

title:  DB    "BALLS",0
first:  DB    10,10,1,1         ; 初めの玉: x、y、x の向き、y の向き
        DB    40,20,2,-1
        DB    90,30,-1,1
        DB    120,12,-2,1
nballs: DB    0                 ; 玉の数
frames: DW    0                 ; コマの数
balls:  DS    MAXBALL * 4       ; 玉: x、y、x の向き、y の向き

        INCLUDE "screen.inc"
        INCLUDE "sprite.inc"
        INCLUDE "text.inc"
        INCLUDE "screen_part.inc"
        INCLUDE "pad.inc"
        INCLUDE "game.inc"
        INCLUDE "random.inc"
bg:     INCBIN "bg.lcd"         ; 背景（ドットエディタで開ける）
ball:   INCBIN "ball.spr"       ; 玉（8 × 8 ドット、2 コマ、マスクあり）
screen: DS    864               ; 仮想画面
