; sprite.inc: キャラクタ（.spr）を仮想画面に描きます（screen.inc か screen_e200.inc、screen_g815.inc が要ります）
;
; .spr は、拡張機能のドット絵エディタで作るキャラクタのファイルです。
;   バイト 0 = 幅（1〜64）、1 = 高さ / 8（1〜4）、2 = コマの数、3 = 1 ならマスクあり
;   その後にコマが並ぶ。1 コマは縦 8 ドットごとの段が上から、段の中は列が左から。
;   1 列は 1 バイト（ビット 0 が上）。マスクありは 1 列 2 バイトで、先がマスク（1 の所を描く）、
;   次が絵（1 が点灯、0 が消灯）。マスクなしは絵の 1 の所だけを点ける。
;
;           LD    IX,player         ; .spr の先頭
;           LD    A,0               ; コマの番号（0 から）
;           LD    BC,(40 * 256) + 12 ; B = x（0〜143）、C = y（0〜47。E200、G815 は 0〜31）
;           CALL  sprite_draw
;           ...
;   player: INCBIN "player.spr"
;
; INCLUDE は screen.inc と同じく、プログラムの後ろ（最後の RET の後）に置きます。
; 右や下にはみ出した所は描きません。左や上にはみ出す位置（負の座標）には置けません。

sprite_x:       DB    0         ; 作業用
sprite_y:       DB    0
sprite_w:       DB    0         ; 幅
sprite_rows:    DB    0         ; 残りの段の数
sprite_step:    DB    0         ; 1 列のバイト数（1 か 2）
sprite_row:     DB    0         ; 今の段の上の端がある画面の行
sprite_shift:   DB    0         ; y を 8 で割った余り
sprite_m:       DB    0         ; 今の列のマスク
sprite_d:       DB    0         ; 今の列の絵
sprite_mm:      DW    0         ; ずらしたマスク
sprite_dd:      DW    0         ; ずらした絵

; IX の .spr のコマ A を、左上が (B, C) になるように描く。壊すもの: AF、BC、DE、HL
sprite_draw:
        PUSH  AF
        LD    A,B
        LD    (sprite_x),A
        LD    A,C
        LD    (sprite_y),A
        AND   07H
        LD    (sprite_shift),A
        LD    A,C
        RRCA
        RRCA
        RRCA
        AND   1FH
        LD    (sprite_row),A
        LD    A,(IX+0)
        LD    (sprite_w),A
        LD    A,(IX+3)
        AND   01H
        INC   A
        LD    (sprite_step),A
        ; 1 コマのバイト数 = 幅 × 段 × 1 列のバイト数
        LD    B,(IX+1)
        CP    2
        JR    NZ,sprite_draw1
        SLA   B
sprite_draw1:
        LD    E,(IX+0)
        LD    D,0
        LD    HL,0
sprite_draw2:
        ADD   HL,DE
        DJNZ  sprite_draw2
        EX    DE,HL             ; DE = 1 コマのバイト数
        PUSH  IX
        POP   HL
        LD    BC,4
        ADD   HL,BC             ; HL = コマ 0
        POP   AF
        OR    A
        JR    Z,sprite_draw4
sprite_draw3:
        ADD   HL,DE
        DEC   A
        JR    NZ,sprite_draw3
sprite_draw4:
        LD    A,(IX+1)
        LD    (sprite_rows),A
sprite_draw5:                   ; 段ごと
        LD    A,(sprite_w)
        LD    B,A
        LD    A,(sprite_x)
        LD    C,A
sprite_draw6:                   ; 列ごと
        PUSH  BC
        LD    A,(sprite_step)
        CP    2
        LD    A,(HL)
        INC   HL
        JR    NZ,sprite_draw7
        LD    (sprite_m),A      ; マスクあり: マスク、絵の順
        LD    A,(HL)
        INC   HL
        JR    sprite_draw8
sprite_draw7:
        LD    (sprite_m),A      ; マスクなし: 絵の 1 の所だけ
sprite_draw8:
        LD    (sprite_d),A
        PUSH  HL
        CALL  sprite_column
        POP   HL
        POP   BC
        INC   C
        DJNZ  sprite_draw6
        LD    A,(sprite_row)
        INC   A
        LD    (sprite_row),A
        LD    A,(sprite_rows)
        DEC   A
        LD    (sprite_rows),A
        JR    NZ,sprite_draw5
        RET

; 列 C に、sprite_m と sprite_d の 8 ドットを、行 sprite_row の上から sprite_shift ドット下に描く。
sprite_column:
        LD    A,C
        CP    144
        RET   NC
        LD    A,(sprite_shift)
        LD    B,A
        INC   B
        LD    A,(sprite_m)
        LD    E,A
        LD    D,0
        LD    A,(sprite_d)
        LD    L,A
        LD    H,0
sprite_column1:
        DEC   B
        JR    Z,sprite_column2
        SLA   E
        RL    D
        ADD   HL,HL
        JR    sprite_column1
sprite_column2:
        LD    (sprite_mm),DE
        LD    (sprite_dd),HL
        LD    A,(sprite_row)
        CP    screen_rows       ; 仮想画面の行の数（screen.inc は 6、screen_e200.inc、screen_g815.inc は 4）
        JR    NC,sprite_column3
        CALL  screen_addr       ; 上の行: 下位バイト
        LD    A,(sprite_mm)
        CPL
        AND   (HL)
        LD    B,A
        LD    A,(sprite_dd)
        OR    B
        LD    (HL),A
sprite_column3:
        LD    A,(sprite_shift)
        OR    A
        RET   Z                 ; 行の境に揃っていれば下の行には掛からない
        LD    A,(sprite_row)
        INC   A
        CP    screen_rows
        RET   NC
        CALL  screen_addr       ; 下の行: 上位バイト
        LD    A,(sprite_mm+1)
        CPL
        AND   (HL)
        LD    B,A
        LD    A,(sprite_dd+1)
        OR    B
        LD    (HL),A
        RET
