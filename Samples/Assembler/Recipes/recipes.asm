; 逆引きレシピのルーチン集（docs/tools/13_RECIPES.md）（PC-G850 / Z80、g850asm）
; どれも CALL で呼び、RET で戻る。;@名前 の行が区切り。壊すレジスタは各ルーチンの頭に書いた。
; CALL &H100 は、12 × 34 を計算して 10 進で出し、短い音を鳴らす。CALL &H103 から下は、キーを使う
; ルーチンを BASIC から試す入口（番地が変わらないように先頭に並べた）。
        INCLUDE "g850.inc"      ; ROM の呼び出し口の名前（PUTCHR、PUTCHRS、LCDRDPT など）
        ORG     0100H

start:  JP      demo            ; 0100h
        JP      trykey          ; 0103h: キーを待って、文字のコードを KEYGOT に置く
        JP      tryinkey        ; 0106h: キーが押されるまで数え、キーコードを KEYGOT に置く
        JP      COUNTUP         ; 0109h: BREAK を押すまで数える

;@puts
; HL の 0 で終わる文字列を D 行 E 桁から出す。右端で次の行へ移り、6 行目より下には書かない。
; 戻ると HL = 0 の番地、DE = 次に書く位置。壊すもの: AF、BC（13.4）
PUTS:   LD      A,D
        CP      6
        RET     NC              ; 画面の下まで来た
        LD      A,(HL)
        OR      A
        RET     Z               ; 0 なら終わり
        PUSH    HL
        CALL    PUTCHR          ; DE は残る
        POP     HL
        INC     HL
        INC     E
        LD      A,E
        CP      24
        JR      C,PUTS
        LD      E,0             ; 次の行の左端へ
        INC     D
        JR      PUTS

;@cls
; 画面を空白で消す（ROM の PUTCHRS で空白を 144 個）。壊すもの: AF、BC、DE、HL（13.5）
CLS:    LD      A,' '
        LD      B,144           ; 24 桁 × 6 行
        LD      DE,0000H
        JP      PUTCHRS

;@puthex
; A を 16 進 2 桁で D 行 E 桁に出す。E は 2 進む。壊すもの: AF、BC、HL（13.6）
PUTHEX: PUSH    AF
        RRCA                    ; 上の 4 ビットを下へ
        RRCA
        RRCA
        RRCA
        CALL    PUTNIB
        POP     AF
PUTNIB: AND     0FH
        ADD     A,'0'
        CP      '9'+1
        JR      C,PN1
        ADD     A,'A'-'9'-1     ; 10〜15 は A〜F
PN1:    CALL    PUTCHR
        INC     E
        RET

;@putdec
; HL（0〜65535）を 10 進で D 行 E 桁から左詰めで出す。E は桁数だけ進む。壊すもの: AF、BC、HL（13.7）
PUTDEC: LD      C,0             ; 積んだ桁の数
PD1:    CALL    DIV10           ; HL = HL ÷ 10、A = 余り
        PUSH    AF              ; 下の桁から積む
        INC     C
        LD      A,H
        OR      L
        JR      NZ,PD1
PD2:    POP     AF              ; 上の桁から取り出す
        ADD     A,'0'
        PUSH    BC
        CALL    PUTCHR
        POP     BC
        INC     E
        DEC     C
        JR      NZ,PD2
        RET

;@div10
; HL = HL ÷ 10、A = 余り。壊すもの: AF、B（13.7）
DIV10:  LD      B,16
        XOR     A
DV1:    ADD     HL,HL           ; HL の上のビットを A へ送る
        RLA
        CP      10
        JR      C,DV2
        SUB     10              ; 引けたら商のビットを立てる
        INC     L
DV2:    DJNZ    DV1
        RET

;@getkey
; キーを待ち、文字のコードを A に返す（GETCHR と KEY2CHR）。壊すもの: AF、BC（13.8）
KEYCHR: CALL    GETCHR          ; A = キーコード（A のキーなら 09h）
        JP      KEY2CHR         ; A = 文字のコード（41h）

;@waitup
; 何も押されていなくなるまで待つ（CALL を打った ENTER や、押したままのキーを離すまで）。
; 壊すもの: AF、B（13.9）
WAITUP: CALL    INKEY           ; 押されていればキャリー = 1
        JR      C,WAITUP
        RET

;@inkey
; キーが押されるまで、BC を数えながら待つ。A = キーコード、BC = 回った回数。壊すもの: AF、BC（13.9）
WAITKEY:
        LD      BC,0
WK1:    INC     BC
        PUSH    BC
        CALL    INKEY           ; 待たずに調べる
        POP     BC
        JR      NC,WK1          ; ここでほかの仕事をしてよい
        RET

;@brkchk
; BREAK を押すまで COUNT を数え続ける。壊すもの: AF、HL（13.10）
COUNTUP:
        LD      HL,0
CU1:    INC     HL              ; ここで仕事をする
        LD      (COUNT),HL
        CALL    BRKCHK          ; ON（BREAK）を押していれば Z = 0
        JR      Z,CU1
        RET
COUNT:  DW      0

;@pset
; 点 (HL, DE) を点ける / 消す。HL = x（0〜143）、DE = y（0〜47）。HL、DE は残る。
; 壊すもの: AF、BC（13.11）
PSET:   CALL    LCDRDPT         ; A = その点のビット、C = 今のバイト
        RET     C               ; 画面の外
        OR      C
        LD      B,A
        JP      LCDWRPT         ; バイトを書き戻す
PRESET: CALL    LCDRDPT
        RET     C
        CPL
        AND     C
        LD      B,A
        JP      LCDWRPT

;@hline
; y = DE の横線を x = 0〜143 に引く。壊すもの: AF、BC、HL（13.12）
HLINE:  LD      HL,0
HL1:    CALL    LCDRDPT         ; DE と HL は残る
        OR      C
        LD      B,A
        CALL    LCDWRPT
        INC     HL
        LD      A,L
        CP      144
        JR      C,HL1
        RET

;@pattern
; HEART（6 バイト、1 バイトが縦 8 点の 1 列）を D 行 E 桁に描く（WRPSTR）。
; 壊すもの: AF、BC、DE、HL（13.13）
HEARTAT:
        LD      HL,HEART
        LD      B,6
        JP      WRPSTR
HEART:  DB      0CH,1EH,3CH,1EH,0CH,00H   ; ビット 0 が上

;@tone
; ポート 18h の bit 7 と bit 6 を上げ下げして音を出す。B = 波の数（0 は 256）、
; C = 高さ（1〜255。大きいほど低い）。壊すもの: AF、B（13.14）
TONE:   LD      A,0C0H
        OUT     (18H),A         ; 上げる
        LD      A,C
TN1:    DEC     A
        JR      NZ,TN1
        XOR     A
        OUT     (18H),A         ; 下げる
        LD      A,C
TN2:    DEC     A
        JR      NZ,TN2
        DJNZ    TONE
        RET

;@args
; ARG1 + ARG2 を RESULT（2 バイト、下位が先）に置く。BASIC から POKE と PEEK で使う。
; 壊すもの: AF、DE、HL（13.16）
ADDARGS:
        LD      A,(ARG1)
        LD      L,A
        LD      H,0
        LD      A,(ARG2)
        LD      E,A
        LD      D,0
        ADD     HL,DE           ; HL = ARG1 + ARG2
        LD      (RESULT),HL     ; 下位、上位の順に置く
        RET
ARG1:   DB      0
ARG2:   DB      0
RESULT: DW      0

;@farcall
; 頁 14 の LCD_RDB（CA08h）を呼ぶ: 点 (HL, DE) を含む液晶のバイト。A = その点のビット、
; C = 液晶のバイト。FARCALL は後ろの 3 バイトを読み、頁を切り替えて飛ぶ（13.17）
RDPT14: CALL    FARCALL         ; 93CBh
        DB      14              ; 頁
        DW      LCD_RDB         ; 番地（CA08h）

;@fill
; HL から BC バイト（2 以上）を A で埋める。壊すもの: BC、DE、HL（13.18）
FILL:   LD      (HL),A          ; 1 バイト目を書き
        LD      D,H
        LD      E,L
        INC     DE
        DEC     BC
        LDIR                    ; それを次へ次へと写す
        RET

;@rand
; 16 ビットの線形合同法。SEED = SEED × 5 + 3619h。A = 上の 8 ビット。壊すもの: AF、DE、HL（13.19）
RAND:   LD      HL,(SEED)
        LD      D,H
        LD      E,L
        ADD     HL,HL           ; × 2
        ADD     HL,HL           ; × 4
        ADD     HL,DE           ; × 5
        LD      DE,3619H        ; 奇数を足す
        ADD     HL,DE
        LD      (SEED),HL
        LD      A,H
        RET
SEED:   DW      1234H           ; 種

;@mul8
; HL = A × E（8 ビット × 8 ビット）。壊すもの: AF、B、D（13.20）
MUL8:   LD      HL,0
        LD      D,0
        LD      B,8
ML1:    ADD     HL,HL           ; 答えを 2 倍
        ADD     A,A             ; A の上のビットをキャリーへ
        JR      NC,ML2
        ADD     HL,DE           ; 1 なら E を足す
ML2:    DJNZ    ML1
        RET

;@div8
; HL = HL ÷ C、A = 余り（C は 1〜127）。壊すもの: AF、B（13.20）
DIV8:   XOR     A
        LD      B,16
DI1:    ADD     HL,HL           ; HL の上のビットを A へ送る
        RLA
        CP      C
        JR      C,DI2
        SUB     C               ; 引けたら商のビットを立てる
        INC     L
DI2:    DJNZ    DI1
        RET

;@demo
; 12 × 34 を計算して 2 行目に「12*34=408」と出し、短い音を鳴らす。
demo:   LD      HL,MSG
        LD      DE,0200H
        CALL    PUTS
        LD      A,12
        LD      E,34
        CALL    MUL8            ; HL = 408
        LD      DE,0206H
        CALL    PUTDEC
        LD      BC,(30 * 256) + 60      ; B = 波の数、C = 高さ
        CALL    TONE
        RET
MSG:    DB      "12*34=",0

;@try
; テストと BASIC から試すための入口と、作業用の場所。
trykey: CALL    WAITUP          ; CALL を打った ENTER が離されるまで待つ
        CALL    KEYCHR
        LD      (KEYGOT),A
        JP      WAITUP          ; 押したキーが BASIC に入らないように
tryinkey:
        CALL    WAITUP
        CALL    WAITKEY
        LD      (KEYGOT),A
        JP      WAITUP
; 画面を消し、点を 2 つ点けて 1 つ消し、横線とハートを描く
trydraw:
        CALL    CLS
        LD      HL,100
        LD      DE,44
        CALL    PSET            ; (100, 44) を点ける
        LD      HL,102
        CALL    PSET
        CALL    PRESET          ; (102, 44) を点けて消す
        LD      DE,46
        CALL    HLINE           ; y = 46 の横線
        LD      DE,040AH        ; 4 行目、10 桁目（x = 60）
        JP      HEARTAT
KEYGOT: DB      0
BUF:    DS      32
        END
