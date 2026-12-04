# BASIC から機械語を呼ぶ

`DATA` の機械語を `POKE` で置き、2 つの数（0〜65535）を掛けます。機械語は[講座 15 回の例 15-1](../../Assembler/Tutorial/15_basic_link.asm) で、`DATA` の 39 バイトはそれをアセンブルしたバイトと同じです。

## プログラム

[MCALL.BAS](MCALL.BAS)

```basic
5 IF PEEK &H7FFE+256*PEEK &H7FFF<&H200 THEN PRINT "USER?":END
10 S=0
20 FOR I=0 TO 38
30 READ X:POKE &H100+I,X:S=S+X
40 NEXT I
50 IF S<>3656 THEN PRINT "DATA ERROR":END
60 INPUT "A=";A,"B=";B
70 POKE &H1F0,A-256*INT (A/256),INT (A/256)
80 POKE &H1F2,B-256*INT (B/256),INT (B/256)
90 CALL &H100
95 PRINT PEEK &H1F4+256*PEEK &H1F5+65536*PEEK &H1F6+16777216*PEEK &H1F7
100 DATA &HED,&H4B,&HF0,&H01,&HED,&H5B,&HF2,&H01
110 DATA &HCD,&H13,&H01,&H22,&HF4,&H01,&HED,&H53
120 DATA &HF6,&H01,&HC9,&H21,&H00,&H00,&H3E,&H10
130 DATA &H29,&HCB,&H13,&HCB,&H12,&H30,&H04,&H09
140 DATA &H30,&H01,&H13,&H3D,&H20,&HF2,&HC9
```

## 説明

| 行 | 内容 |
|---|---|
| 5 | 機械語エリアが `0200h` より前で終わっていたら（確保していない、または狭い）止める。エリアの終わり + 1 は `7FFEh`〜`7FFFh` にある |
| 10〜50 | 39 バイトを `0100h` から入れ、和が 3656 でなければ止める |
| 60〜80 | 2 つの数を `01F0h` と `01F2h` に、下位、上位の順に置く |
| 90 | 機械語を呼ぶ。`RET` で次の行へ戻る |
| 95 | 4 バイトの積を、下位から順に重みを付けて足す |

## 動かし方

先にモニタで機械語エリアを確保します（[機械語を実機で動かす](../../../docs/analysis/11_MACHINE_CODE.md) §11.2）。

1. RUN モードで `MON`、`USER1FF`（`FREE:0100-01FF` と出る）。
2. `BASIC` キーで戻り、`RUN`。
3. `A=` と `B=` に数を打つ。

確保していないと、`0100h` から上には BASIC のプログラムが入っているので、5 行目で止めています。

## テスト

[mcall.g850test.json](mcall.g850test.json) は、確保していないと `USER?` で止まることと、`MON`、`USER1FF`、`BASIC` キー、`RUN` の順に打って 1000 × 1000 = 1000000 が出ることを確かめます。BASIC に戻ったときの `RUN MODE` の表示は、テストが「BASIC の外」と見分けないように `CLS` キーで消してから `RUN` を打っています。

## 変えてみる

- 講座 15 回のほかの例（A$ を逆さまにする）の機械語に入れ替える。バイト列は `g850asm -l` のリストで分かる
