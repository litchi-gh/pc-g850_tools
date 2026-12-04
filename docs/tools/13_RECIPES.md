# 13. 逆引きレシピ

この章は「〇〇したい」から探す、短いプログラムと手順の集まりです。料理の本のように、必要なところだけを開いて使ってください。どのプログラムも `g850asm` でアセンブルし、エミュレータで動かして結果を確かめてあります。確かめた画面や値は、それぞれの「結果」に書きました。詳しい説明は各レシピの最後に示した章にあります。

[目次へ戻る](README.md)

## この章で分かること

- 画面に文字、数、点、線を出す方法
- キーを待つ、押しているキーを見る、BREAK で止める方法
- 音を出す、時間を待つ方法
- BASIC から呼んで値をやり取りする方法、ROM の別の頁を呼ぶ方法
- メモリを埋める、写す、乱数、掛け算と割り算
- ツールの使い方（別のソースのラベルを使う、ROM を逆アセンブルする、BIN を比べる など）

## 13.1 使い方

どのレシピも `ORG 0100H` から置き、`RET` で BASIC に戻る形です。`INCLUDE "g850.inc"` で ROM の番地の名前（`PUTCHR` など）を使っています（[ファイル形式](12_FILE_FORMATS.md) §12.6）。

1. 本体で `MON` → `USER3FF`（`0100h`〜`03FFh` を取る）→ `BASIC` で RUN モードへ戻る。
2. PC でアセンブルする。

   ```powershell
   g850asm putc.asm -I C:\PockeCom\pc-g850-tools\include -o putc.bin
   ```

3. 本体に入れる。短いものは `POKE` の行（[作って動かす流れ](03_WORKFLOW.md) §3.3.2）、長いものは `DATA` と `POKE` の BASIC（[実機へ送る](11_TRANSFER.md) §11.3）、エミュレータならデバッグ画面の「BIN書込み」（[エミュレータの使い方](16_EMULATOR.md) §16.6）。
4. `CLS` のあと `CALL &H100`。

結果はエミュレータでこの手順（`POKE` の行を RUN モードで打ち、`CLS`、`CALL &H100`）で動かしたときのものです。画面の行は 0〜5 で数え、0 が一番上です。`CALL &H100` の行が 0 行目、戻ったあとの `>` が 1 行目に出るので、例は 2 行目より下に書いています。

> [!NOTE]
> ルーチンが壊すレジスタは、ROM のルーチンのものも合わせて書きました。残したいものは呼ぶ前に `PUSH` します。ROM のルーチンの細かい決まりは [ROM のエントリ](../analysis/09_ROM_ENTRIES.md) にあります。

## 13.2 一覧

| 分類 | レシピ |
|---|---|
| 画面 | [1 文字を出す](#133-1-文字を出す)、[文字列を出す](#134-0-で終わる文字列を出す)、[画面を消す](#135-画面を消す)、[16 進で出す](#136-数を-16-進で出す)、[10 進で出す](#137-数を-10-進で出す) |
| キー | [キーを待つ](#138-キーを待って文字にする)、[押しているキーを見る](#139-押しているキーを見る)、[BREAK で止める](#1310-break-で止める) |
| 絵と音 | [点を描く](#1311-点を描いて消す)、[横線](#1312-横線を引く)、[8 ドットの並び](#1313-8-ドットの並びを描く)、[音](#1314-音を出す)、[時間を待つ](#1315-時間を待つ) |
| BASIC と ROM | [値を渡す](#1316-basic-から呼んで値を渡す)、[ROM の頁を呼ぶ](#1317-rom-の別の頁を呼ぶ) |
| 計算とメモリ | [埋める、写す](#1318-メモリを埋めて写す)、[乱数](#1319-乱数を作る)、[掛け算と割り算](#1320-掛け算と割り算) |
| ツール | [別のソースのラベル](#1321-別のソースのラベルを使う)、[定数を外から変える](#1322-定数を外から変える)、[POKE の BASIC にする](#1323-bin-を-basic-の-poke-にする)、[ROM の逆アセンブル](#1324-rom-を逆アセンブルする)、[BIN を比べる](#1325-bin-を比べる)、[エミュレータに入れる](#1326-エミュレータに-bin-を入れる) |

## 13.3 1 文字を出す

| 呼ぶもの | 渡すもの | 壊れるもの |
|---|---|---|
| `PUTCHR`（`BE62h`） | A = 文字コード、D = 行（0〜5）、E = 桁（0〜23） | AF、BC、HL（DE は残る） |

```asm
        INCLUDE "g850.inc"
        ORG     0100H
        LD      A,'G'           ; 文字コード
        LD      DE,020AH        ; D = 2 行目、E = 10 桁目
        CALL    PUTCHR          ; AF、BC、HL が壊れる。DE は残る
        RET
```

結果: 2 行目の 10 桁目に `G` が出ました（実験）。カーソルは動かず、画面も送られません。

詳しく: [ROM のエントリ](../analysis/09_ROM_ENTRIES.md) §9.4.1

## 13.4 0 で終わる文字列を出す

ROM の `PRINT`（`BFF1h`）は文字数を B で渡す形です。文字列の終わりに 0 を置く形のほうが書きやすいときは、`PUTCHR` を並べる小さなルーチンを作ります。

| 呼ぶもの | 渡すもの | 返るもの | 壊れるもの |
|---|---|---|---|
| `PUTS` | HL = 文字列、D = 行、E = 桁 | HL = 0 の番地、DE = 次に書く位置 | AF、BC |

```asm
        INCLUDE "g850.inc"
        ORG     0100H
        LD      HL,MSG
        LD      DE,0214H        ; 2 行目、20 桁目から
        CALL    PUTS
        RET
MSG:    DB      "ZERO END",0

; 0 で終わる文字列を出す。HL = 文字列、D = 行、E = 桁。
; 右端で次の行へ移る。6 行目より下には書かない。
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
```

結果: 2 行目の右端に `ZERO`、3 行目の左端に ` END`（空白から）が出ました（実験）。右端で次の行へ移っています。

詳しく: 文字数で渡す `PRINT` は [ROM のエントリ](../analysis/09_ROM_ENTRIES.md) §9.4.1、[機械語を実機で動かす](../analysis/11_MACHINE_CODE.md) §11.9

## 13.5 画面を消す

`PUTCHRS`（`BFEEh`）は同じ文字を B 個並べます。空白を 144 個（24 桁 × 6 行）並べると画面が消えます。ROM も画面を消すのにこの形を使っています。

| 呼ぶもの | 渡すもの | 壊れるもの |
|---|---|---|
| `PUTCHRS`（`BFEEh`） | A = `20h`、B = 144、DE = 0 | AF、BC、DE、HL |

```asm
        INCLUDE "g850.inc"
        ORG     0100H
        LD      A,' '           ; 空白を
        LD      B,144           ; 24 桁 × 6 行ぶん
        LD      DE,0000H        ; 左上から
        CALL    PUTCHRS         ; 並べる
        LD      A,'*'
        LD      DE,0300H
        CALL    PUTCHR
        RET
```

結果: `PRINT` で 4 行ぶん文字を出しておいてから呼ぶと、画面が消えて 3 行目に `*` だけが残り、`>` は 5 行目に出ました（実験）。BASIC は「次に書く行」を自分で覚えているので、画面を消しても `>` の位置は元のままです。

詳しく: [ROM のエントリ](../analysis/09_ROM_ENTRIES.md) §9.4.1（PUTCHRS、CLSPROMPT）

## 13.6 数を 16 進で出す

| 呼ぶもの | 渡すもの | 返るもの | 壊れるもの |
|---|---|---|---|
| `PUTHEX` | A = 値、D = 行、E = 桁 | E = 2 進む | AF、BC、HL |

```asm
        INCLUDE "g850.inc"
        ORG     0100H
        LD      A,3AH
        LD      DE,0200H
        CALL    PUTHEX
        INC     E               ; 1 桁あける
        LD      A,0C5H
        CALL    PUTHEX
        RET

; A を 16 進 2 桁で D 行 E 桁に出す。E は 2 進む。AF、BC、HL が壊れる。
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
```

結果: 2 行目に `3A C5` が出ました（実験）。16 ビットの値は上のバイト、下のバイトの順に 2 回呼びます。

詳しく: ROM の `AOUT`（`BD09h`）、`HLOUT`（`BD0Fh`）でも値を見られます（キーを待つ）。[ROM のエントリ](../analysis/09_ROM_ENTRIES.md) §9.10.4

## 13.7 数を 10 進で出す

16 ビットの数を 10 で割っていき、余りを下の桁から積んで、上の桁から出します。

| 呼ぶもの | 渡すもの | 返るもの | 壊れるもの |
|---|---|---|---|
| `PUTDEC` | HL = 0〜65535、D = 行、E = 桁 | E = 桁数だけ進む | AF、BC、HL |
| `DIV10` | HL | HL = 商、A = 余り | AF、B、HL |

```asm
        INCLUDE "g850.inc"
        ORG     0100H
        LD      HL,12345
        LD      DE,0200H
        CALL    PUTDEC
        LD      HL,0
        LD      DE,0210H
        CALL    PUTDEC
        LD      HL,65535
        LD      DE,0300H
        CALL    PUTDEC
        RET

; HL（0〜65535）を 10 進で D 行 E 桁から左詰めで出す。E は桁数だけ進む。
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

; HL = HL ÷ 10、A = 余り。B が壊れる。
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
```

結果: 2 行目に `12345` と、16 桁目に `0`、3 行目に `65535` が出ました（実験）。

詳しく: 小数や大きな数は ROM の数の処理（`NUMSTR` `BDEAh` など）を使います。[ROM のエントリ](../analysis/09_ROM_ENTRIES.md) §9.6.4、§9.6.6

## 13.8 キーを待って文字にする

| 呼ぶもの | 渡すもの | 返るもの | 壊れるもの |
|---|---|---|---|
| `GETCHR`（`BCFDh`） | − | A = キーコード（文字コードではない） | AF |
| `KEY2CHR`（`BE56h`） | A = キーコード | A = 文字コード | AF、BC |

```asm
        INCLUDE "g850.inc"
        ORG     0100H
        CALL    GETCHR          ; キーを待つ。A = キーコード（A キーなら 09h）
        CALL    KEY2CHR         ; A = 文字のコード（41h）
        LD      DE,0300H
        CALL    PUTCHR
        RET
```

結果: `CALL &H100` のあと `A` を押すと、3 行目に `A` が出ました（実験）。`GETCHR` の値はキーの場所の番号（キーコード）です。`CAPS` の状態などで文字が変わるので、文字がほしいときは `KEY2CHR` で直します。

詳しく: キーコードの表は [キーボード](../analysis/06_KEYBOARD.md)、[ROM のエントリ](../analysis/09_ROM_ENTRIES.md) §9.5

## 13.9 押しているキーを見る

ゲームのように、キーを待たずに動き続けたいときは `INKEY`（`BE53h`）を使います。

| 呼ぶもの | 渡すもの | 返るもの | 壊れるもの |
|---|---|---|---|
| `INKEY`（`BE53h`） | − | キャリー = 1 なら A = キーコード。押していなければキャリー = 0、A = 0 | AF、B、裏のレジスタ |

```asm
        INCLUDE "g850.inc"
        ORG     0100H
WAITUP: CALL    INKEY           ; CALL を打った ENTER が離れるまで待つ
        JR      C,WAITUP
WAITDN: CALL    INKEY           ; 待たずに調べる。押されていればキャリー = 1
        JR      NC,WAITDN       ; ここでほかの仕事をしてよい
        LD      DE,0300H
        CALL    PUTHEX          ; キーコードを 16 進で出す
        RET
; PUTHEX は 13.6 と同じ
```

結果: `CALL &H100` のあと `A` を押すと、3 行目に `09` が出ました（実験）。

- 最初の `WAITUP` がないと、`CALL &H100` を打った `ENTER` がまだ押されているうちに読んでしまいます。
- 戻ったとき `A` がまだ押されていたので、BASIC の入力の行に `A` が入りました（実験）。BASIC に戻る前にもキーが離れるのを待てば、押したままのキーの文字が BASIC の入力に入りません（[講座 7 回](../course/07_ROM_CALLS.md) §7.7）。
- 2 つ以上同時に押すと A = `52h` です。同時押しを 1 つずつ見るときは、ポートを直接読みます（[キーボード](../analysis/06_KEYBOARD.md)）。

詳しく: [ROM のエントリ](../analysis/09_ROM_ENTRIES.md) §9.5.1

## 13.10 BREAK で止める

長いループの中で `BRKCHK`（`BFB5h`）を呼ぶと、`ON`（`BREAK`）キーで抜けられます。

| 呼ぶもの | 渡すもの | 返るもの | 壊れるもの |
|---|---|---|---|
| `BRKCHK`（`BFB5h`） | − | Z = 0 なら押されている | AF |

```asm
        INCLUDE "g850.inc"
        ORG     0100H
        LD      HL,0
LOOP:   INC     HL              ; ここで仕事をする
        LD      (COUNT),HL
        CALL    BRKCHK          ; ON（BREAK）を押していれば Z = 0
        JR      Z,LOOP
        RET
COUNT:  DW      0               ; 回った回数（010Dh）
```

結果: 0.5 秒ほど回してから `BREAK` を押すと `>` に戻り、`PRINT PEEK &H10D+256*PEEK &H10E` は `41292` でした（8 MHz のエミュレータで、テストのファイルの `"keys": ["wait:0.5", "ON/BRK"]` で実験）。回数は CPU の速さと待ち時間で変わります。

止まらなくなるプログラムを試すときは、まずこの形を入れておくと、RESET をせずに済みます。

詳しく: [ROM のエントリ](../analysis/09_ROM_ENTRIES.md) §9.5.1

## 13.11 点を描いて消す

`LCDRDPT`（`BC40h`）で点を含む液晶のバイトを読み、ビットを立てて（消して）`LCDWRPT`（`BC46h`）で書き戻します。

| 呼ぶもの | 渡すもの | 壊れるもの |
|---|---|---|
| `PSET`、`PRESET` | HL = x（0〜143）、DE = y（0〜47） | AF、BC（HL、DE は残る） |

```asm
        INCLUDE "g850.inc"
        ORG     0100H
        LD      HL,100          ; x
        LD      DE,44           ; y
        CALL    PSET
        LD      HL,102
        CALL    PSET
        CALL    PRESET          ; 点けた (102, 44) を消す
        RET

; 点 (HL, DE) を点ける。HL = x（0〜143）、DE = y（0〜47）。AF、BC が壊れる。
PSET:   CALL    LCDRDPT         ; A = その点のビット、C = 今のバイト
        RET     C               ; 画面の外
        OR      C
        LD      B,A
        JP      LCDWRPT         ; バイトを書き戻す

; 点 (HL, DE) を消す。
PRESET: CALL    LCDRDPT
        RET     C
        CPL
        AND     C
        LD      B,A
        JP      LCDWRPT
```

結果: `PRINT POINT (100,44);POINT (102,44);POINT (101,44)` は `1.0.0.` でした（実験）。

画面の文字の行と同じ所（y = 0〜47 は文字の 0〜5 行目に重なる）に描くので、BASIC がそこに文字を書くと消えます。試すときは下の方（y = 40 以上）に描きました。

詳しく: [ROM のエントリ](../analysis/09_ROM_ENTRIES.md) §9.4.2、液晶のしくみは [液晶](../analysis/05_LCD.md)

## 13.12 横線を引く

`LCDRDPT` と `LCDWRPT` は HL と DE を壊さないので、x を増やしながら続けて呼べます。

```asm
        INCLUDE "g850.inc"
        ORG     0100H
        LD      DE,46           ; y = 46 に
        CALL    HLINE           ; 横いっぱいの線
        RET

; y = DE の横線を x = 0〜143 に引く。AF、BC、HL が壊れる。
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
```

結果: 画面の一番下に線が出て、`PRINT POINT (0,46);POINT (143,46);POINT (70,45)` は `1.1.0.` でした（実験）。

1 点ずつ ROM を呼ぶので遅めです。速く描くときは液晶のポートに 8 点ずつ書きます（[液晶](../analysis/05_LCD.md)）。

## 13.13 8 ドットの並びを描く

`WRPSTR`（`BFD0h`）は 1 バイトを縦 8 点の 1 列として、B バイトを横に並べて描きます。自分で作った字や小さな絵に使えます。

| 呼ぶもの | 渡すもの | 壊れるもの |
|---|---|---|
| `WRPSTR`（`BFD0h`） | HL = データ、B = バイト数、D = 行、E = 桁（x = E × 6 から） | AF、BC、DE、HL |

```asm
        INCLUDE "g850.inc"
        ORG     0100H
        LD      HL,HEART        ; 6 バイト = 横 6 点
        LD      B,6
        LD      DE,040AH        ; 4 行目、10 桁目（x = 60）
        CALL    WRPSTR          ; 1 バイトが縦 8 点の 1 列
        RET
HEART:  DB      0CH,1EH,3CH,1EH,0CH,00H   ; ビット 0 が上
```

結果: 4 行目の 10 桁目にハートの形が出ました。`PRINT POINT (60,34);POINT (60,32);POINT (62,36)` は `1.0.1.` で、バイトのビット 0 が一番上の点だと分かります（実験）。

詳しく: [ROM のエントリ](../analysis/09_ROM_ENTRIES.md) §9.4.2

## 13.14 音を出す

ブザーの線はポート `18h` の bit 7（と bit 6）です。上げ下げを繰り返すと音になります。

| 呼ぶもの | 渡すもの | 壊れるもの |
|---|---|---|
| `TONE` | B = 波の数（0 は 256）、C = 高さ（1〜255。大きいほど低い） | AF、B |

```asm
        ORG     0100H
        LD      C,60            ; 高さ（大きいほど低い）
        LD      B,0             ; 長さ（波の数。0 は 256）
        CALL    TONE
        RET

; ポート 18h の bit 7 と bit 6 を上げ下げして音を出す。B = 波の数、C = 高さ。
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
```

結果: エミュレータで呼んで、`>` に戻ることを確かめました（実験）。音そのものは確かめていません（未確認）。半周期は約 16 × C ステートなので、CPU が 8 MHz なら C = 60 で約 4 kHz です（計算）。

- `18h` は 11 ピンの出力も兼ねます。終わったら 0 に戻しておきます。
- 本体にスピーカーがあるかは機種と資料で違います（[11 ピンの端子](../manual/14_11PIN.md) §14.8）。
- BASIC の `BEEP` と同じ処理（頁 14 の `D0EAh`）を呼ぶ方法は [主なルーチン](../analysis/17_ROM_ROUTINES.md) §17.9、高さの式は [起動、割り込み、タイマ、音](../analysis/07_SYSTEM.md) §7.5 にあります。

## 13.15 時間を待つ

`TICKWAIT`（`BC8Bh`）は本体のタイマの合図（約 0.39 秒ごと）を B 回数えて待ちます。途中でキーを押すと戻ります。

| 呼ぶもの | 渡すもの | 返るもの | 壊れるもの |
|---|---|---|---|
| `TICKWAIT`（`BC8Bh`） | B = 回数（0 は 256） | 待ち終えたら B = 0、キーで止めたら B ≠ 0 と A = キーコード | AF、B |

```asm
        INCLUDE "g850.inc"
        ORG     0100H
        LD      B,5             ; 約 0.39 秒 × 5
        CALL    TICKWAIT        ; キーを押すと途中で戻る（B ≠ 0）
        LD      A,'!'
        LD      DE,0300H
        CALL    PUTCHR
        RET
```

結果: `CALL &H100` の直後は `>` が出ず、3 秒後には 3 行目に `!` が出て `>` に戻っていました（実験）。1 回目の待ちは合図の間隔より短いことがあります。

もっと短い待ちは `DJNZ` などのループの回数で作ります。そのときの時間は CPU の速さで決まります。エミュレータは 8 MHz で、実機の PC-G850VS も約 8 MHz（約 8.03 MHz と測った）なので、ほぼ同じ時間になります。ほかの機種の実機は測っていません（[CPU（Z80）](../analysis/02_CPU.md) §2.2）。

詳しく: [ROM のエントリ](../analysis/09_ROM_ENTRIES.md) §9.5.1、タイマは [起動、割り込み、タイマ、音](../analysis/07_SYSTEM.md) §7.4

## 13.16 BASIC から呼んで値を渡す

BASIC の `CALL` には値を渡す口がないので、決まった番地を使います。BASIC が `POKE` で置き、機械語が読んで答えを置き、BASIC が `PEEK` で読みます。

```asm
        ORG     0100H
ARG1    EQU     0180H           ; BASIC が POKE で置く
ARG2    EQU     0181H
RESULT  EQU     0182H           ; BASIC が PEEK で読む（2 バイト）
        LD      A,(ARG1)
        LD      L,A
        LD      H,0
        LD      A,(ARG2)
        LD      E,A
        LD      D,0
        ADD     HL,DE           ; HL = ARG1 + ARG2
        LD      (RESULT),HL     ; 下位、上位の順に置く
        RET
```

```basic
10 POKE &H180,123,45
20 CALL &H100
30 PRINT PEEK &H182+256*PEEK &H183
```

結果: RUN モードで直接 `POKE &H180,200,100`、`CALL &H100`、`PRINT PEEK &H182+256*PEEK &H183` と 1 行ずつ打つと `300.`、上のプログラムを `RUN` すると `168.` でした（実験）。

- 置く番地も `USER` で取った範囲の中にします（ここでは `0180h`〜`0183h`）。
- RUN モードで直接打つときは、`CALL` を行の最後に置きます（`CALL &H100:PRINT …` は `ERROR 10` になる。[機械語を実機で動かす](../analysis/11_MACHINE_CODE.md) §11.4.1）。

詳しく: [機械語を実機で動かす](../analysis/11_MACHINE_CODE.md) §11.4、[BASIC と組み合わせる](../course/15_BASIC_LINK.md)

## 13.17 ROM の別の頁を呼ぶ

`C000h`〜`FFFFh` にある頁 1〜21 のルーチンは頁を切り替えてから呼びます。頁 0 の `FARCALL`（`93CBh`）は `CALL` の後ろに置いた頁と番地を読んで、頁を切り替えて呼び、戻ると頁を元に戻します。

```asm
        INCLUDE "g850.inc"
        ORG     0100H
        LD      HL,100          ; x
        LD      DE,44           ; y
        CALL    RDPT14          ; 頁 14 の CA08h を呼ぶ
        LD      (0180H),A       ; その点のビット
        LD      A,C
        LD      (0181H),A       ; 液晶のバイト
        RET

; 頁 14 の CA08h（LCD_RDB）を呼ぶ小さなルーチン。
; FARCALL は後ろの 3 バイトを読み、頁を切り替えて飛び、戻ると頁を戻す。
; 戻る先は RDPT14 を呼んだ所（3 バイトの後ろではない）。
RDPT14: CALL    FARCALL         ; 93CBh
        DB      14              ; 頁
        DW      LCD_RDB         ; 番地（CA08h）
```

結果: BASIC で `PSET (100,44)` を打ってから呼ぶと、`PRINT PEEK &H180;PEEK &H181` は `16.16.` でした（実験）。y = 44 は 8 点のうち 4 番目なので、ビットは `10h` = 16 です。

- `FARCALL` は `CALL FARCALL` の後ろの 3 バイトには戻りません。「`CALL FARCALL` と 3 バイト」を小さなルーチンにして、それを `CALL` します。
- 頁 14 の `CA08h` は呼び出し口 `LCDRDPT`（`BC40h`）の行き先と同じものです。呼び出し口があるものは、そちらを使うほうが簡単です。
- 頁を自分でポート `69h` に出して切り替えたときは、`7900h` にも同じ値を書きます。ROM は `7900h` を見て頁を戻します。

詳しく: [主なルーチン](../analysis/17_ROM_ROUTINES.md) §17.1、[ROM のエントリ](../analysis/09_ROM_ENTRIES.md) §9.2

## 13.18 メモリを埋めて写す

| 呼ぶもの | 渡すもの | 壊れるもの |
|---|---|---|
| `FILL` | HL = 先頭、BC = バイト数（2 以上）、A = 値 | BC、DE、HL |
| `LDIR` | HL = 元、DE = 先、BC = バイト数 | BC、DE、HL |

```asm
        ORG     0100H
        LD      HL,0200H        ; 0200h〜020Fh を 41h で埋める
        LD      BC,16
        LD      A,41H
        CALL    FILL
        LD      HL,0200H        ; 0200h〜0207h を 0210h へ写す
        LD      DE,0210H
        LD      BC,8
        LDIR
        RET

; HL から BC バイト（2 以上）を A で埋める。BC、DE、HL が壊れる。
FILL:   LD      (HL),A          ; 1 バイト目を書き
        LD      D,H
        LD      E,L
        INC     DE
        DEC     BC
        LDIR                    ; それを次へ次へと写す
        RET
```

結果: `PRINT PEEK &H200;PEEK &H20F;PEEK &H210;PEEK &H217;PEEK &H218` は `65.65.65.65.0.` でした（実験）。

- `LDIR` は前から順に写すので、写す先が元の少し後ろで重なっていると、元を壊しながら写します。`FILL` はそれを利用しています。後ろへずらすときは、終わりから `LDDR` で写します。
- BC = 0 で `LDIR` を呼ぶと 65536 バイト写してしまいます。

詳しく: [Z80 の命令](../analysis/14_Z80_INSTRUCTIONS.md)

## 13.19 乱数を作る

16 ビットの数を「5 倍して奇数を足す」で次々に変えていき、上の 8 ビットを使います（線形合同法）。65536 回で一回りします。

| 呼ぶもの | 返るもの | 壊れるもの |
|---|---|---|
| `RAND` | A = 0〜255 | AF、DE、HL |

```asm
        INCLUDE "g850.inc"
        ORG     0100H
        LD      DE,0200H
        LD      B,6
RLOOP:  PUSH    BC
        PUSH    DE
        CALL    RAND            ; A = 0〜255
        POP     DE
        CALL    PUTHEX
        INC     E
        POP     BC
        DJNZ    RLOOP
        RET

; 16 ビットの線形合同法。SEED = SEED × 5 + 3619h。A = 上の 8 ビット。
; DE、HL が壊れる。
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
SEED:   DW      1234H           ; 種。LD A,R などで変えると毎回違う並びになる
; PUTHEX は 13.6 と同じ
```

結果: 2 行目に `91 0B 70 68 3F 71` が出ました。PC で同じ計算をした値と同じです（実験）。

- ラベルを `R1` にしたら `Duplicate symbol: R1` になりました。`g850.inc` に `R1`（数のレジスタ `7F18h`）があるためです（実験）。
- 下の方のビットは周期が短いので、範囲を絞るときは上のビットを使います（`AND` より、掛けて上のバイトを取る形がよい）。

## 13.20 掛け算と割り算

Z80 には掛け算と割り算の命令がないので、ずらして足す、ずらして引く、を繰り返します。

| 呼ぶもの | 渡すもの | 返るもの | 壊れるもの |
|---|---|---|---|
| `MUL8` | A、E | HL = A × E | AF、B、D |
| `DIV8` | HL、C（1〜127） | HL = 商、A = 余り | AF、B |

```asm
        ORG     0100H
        LD      A,200
        LD      E,100
        CALL    MUL8            ; HL = 20000
        LD      (0180H),HL
        LD      HL,50000
        LD      C,7
        CALL    DIV8            ; HL = 7142、A = 6
        LD      (0182H),HL
        LD      (0184H),A
        RET

; HL = A × E（8 ビット × 8 ビット）。AF、B、D が壊れる。
MUL8:   LD      HL,0
        LD      D,0
        LD      B,8
ML1:    ADD     HL,HL           ; 答えを 2 倍
        ADD     A,A             ; A の上のビットをキャリーへ
        JR      NC,ML2
        ADD     HL,DE           ; 1 なら E を足す
ML2:    DJNZ    ML1
        RET

; HL = HL ÷ C、A = 余り（C は 1〜127）。B が壊れる。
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
```

結果: `PRINT PEEK &H180+256*PEEK &H181;PEEK &H182+256*PEEK &H183;PEEK &H184` は `20000.7142.6.` でした（実験）。

- `DIV8` は C が 128 以上だと、途中で A があふれて正しくなりません。
- 10 で割るだけなら 13.7 の `DIV10` が同じ形です。小数や大きな数は ROM の数の処理（`FMUL`、`FDIV`）を使います（[ROM のエントリ](../analysis/09_ROM_ENTRIES.md) §9.6.2）。

## 13.21 別のソースのラベルを使う

よく使うルーチンを別のソース（ここでは `lib.asm`、`ORG 0300H`）にしておき、本体のプログラムから呼ぶ方法です。`-s` で作るシンボル表には `INCLUDE` した `g850.inc` の名前も全部入るので、そのまま `g850.inc` と一緒に `INCLUDE` すると `Duplicate symbol` になります。使う名前だけを取り出した小さなファイルを作ります。

```powershell
g850asm lib.asm -I C:\PockeCom\pc-g850-tools\include -o lib.bin -s lib.sym
Select-String -Path lib.sym -Pattern '^PUTHEX ' | ForEach-Object Line | Set-Content lib_pub.inc
```

```sh
g850asm lib.asm -I ~/pockecom/pc-g850-tools/include -o lib.bin -s lib.sym
grep -E '^PUTHEX ' lib.sym > lib_pub.inc
```

```asm
        INCLUDE "g850.inc"
        INCLUDE "lib_pub.inc"   ; PUTHEX EQU $0300
        ORG     0100H
        LD      A,ROW           ; ROW は -D で与える（13.22）
        LD      DE,0300H
        CALL    PUTHEX
        RET
```

結果: `lib.sym` は 744 行あり、そのまま `INCLUDE` すると `Duplicate symbol: ANSDISP` で止まりました。`lib_pub.inc`（`PUTHEX EQU $0300` の 1 行）にすると通り、`lib.bin` を `0300h` に、本体を `0100h` に入れて `CALL &H100` すると 3 行目に `07` が出ました（実験。`lib.asm` の中身は 13.6 の `PUTHEX` に `ORG 0300H` を付けたもの）。

詳しく: [ファイル形式](12_FILE_FORMATS.md) §12.5、[g850asm の使い方](01_ASSEMBLER.md) §1.5.5

## 13.22 定数を外から変える

`-D 名前=値` で、ソースの外から定数を与えられます。

```powershell
g850asm main.asm -I C:\PockeCom\pc-g850-tools\include -o main.bin -D ROW=7
```

結果: 13.21 の `main.asm` で、`LD A,ROW` は `3E 07` になりました。`-D` を付けないと `Undefined symbol: ROW`、ソースの中にも `ROW EQU 3` があると `Duplicate symbol: ROW` です（実験）。`g850asm` には `IF` のような条件で切り替える疑似命令はないので、「既定の値をソースに書いて、外から上書きする」使い方はできません。

## 13.23 BIN を BASIC の POKE にする

| したいこと | 方法 |
|---|---|
| RUN モードで打つ `POKE` の行 | [作って動かす流れ](03_WORKFLOW.md) §3.3.2 のスクリプト |
| `RUN` で入る `DATA` と `POKE` のプログラム（行ごとに和を確かめる） | [実機へ送る](11_TRANSFER.md) §11.3 の `bin2bas.py` / `bin2bas.ps1` |
| モニタで打つときのチェックサム | [作って動かす流れ](03_WORKFLOW.md) §3.5.1 のスクリプト |

## 13.24 ROM を逆アセンブルする

```powershell
g850dasm D:\MyROM\PC-G850.ROM --page 3 -o rom\p03.asm
g850dasm D:\MyROM\PC-G850.ROM -o rom\g850.asm
```

`D:\MyROM\PC-G850.ROM` は ROM ファイルの場所の例です。自分の ROM のある場所（エミュレータの `rom` のフォルダなど）に読み替えます。1 行目は頁 3 だけ、2 行目は全部の頁を `g850_p00.asm` … のように頁ごとに書きます。頁 0 は `ORG $8000`、ほかは `ORG $C000` になります。

結果: 頁 3 は 9,819 行（8,672 命令、`DB` 0 バイト）になり、それをアセンブルし直すと、ROM ファイルの頁 3 の 16 KB と同じバイト列になりました（実験）。

ROM の中身と逆アセンブルの結果は、配ったり公開したりしないでください。読むときのこつは [g850dasm の使い方](02_DISASSEMBLER.md) §2.8 にあります。

## 13.25 BIN を比べる

ソースを直したとき、逆アセンブルしてアセンブルし直したときに、バイトが同じかを確かめます。

```powershell
fc.exe /b old.bin new.bin
```

```sh
cmp old.bin new.bin
```

結果: 13.7 の BIN を `g850dasm --org 100` で戻してアセンブルし直すと、`cmp` は何も出さず（同じ）、6 バイト目を変えたファイルと比べると次のように出ました（実験）。

```text
Comparing files ..\REC\r05_dec.bin and R05_BAD.BIN
00000005: 02 00
```

```text
r05_dec.bin r05_bad.bin differ: char 6, line 1
```

`fc` の番地は 0 から、`cmp` は 1 から数えます。PowerShell では `fc` が別のコマンドになるので、`fc.exe` と書きます。

## 13.26 エミュレータに BIN を入れる

エミュレータのデバッグ画面（`Ctrl`+`D`）で、メモリの表示の `0100` をクリックしてカーソルを置き、「BIN書込み」で BIN を選びます。`USER` で場所を取るのは別に必要です。

詳しく: [エミュレータの使い方](16_EMULATOR.md) §16.6

## まとめ

| したいこと | 使うもの |
|---|---|
| 文字、文字列 | `PUTCHR` `BE62h`、`PRINT` `BFF1h`、`PUTS`（13.4） |
| 画面を消す | `PUTCHRS` `BFEEh`（A = 空白、B = 144） |
| 数を出す | `PUTHEX`（13.6）、`PUTDEC`（13.7） |
| キー | `GETCHR` `BCFDh` + `KEY2CHR` `BE56h`、`INKEY` `BE53h`、`BRKCHK` `BFB5h` |
| 点 | `LCDRDPT` `BC40h` + `LCDWRPT` `BC46h`、`WRPSTR` `BFD0h` |
| 音、時間 | ポート `18h`、`TICKWAIT` `BC8Bh` |
| BASIC と値をやり取り | 決まった番地に `POKE`、`PEEK` |
| 別の頁 | `CALL FARCALL` の後ろに頁と番地 |

## 根拠の印

| 印 | 意味 |
|---|---|
| （実験） | `g850asm` でアセンブルし、エミュレータで動かして確かめた。エミュレータは実機そのものではない |
| （計算） | ステートの数などから計算した |
| （未確認） | 試していない |

## 次に読むもの

- [Z80 アセンブラ講座](../course/README.md): 1 つずつ順に学ぶ
- [ROM のエントリ](../analysis/09_ROM_ENTRIES.md): 呼び出し口の一覧
- [困ったとき](15_TROUBLESHOOTING.md): 動かないとき
