# 説明書（TXT）と本体の使い方

<!-- Copied from pc-e500_tools/skills/pc-e500/references/manual.md (2026-12-02) and made over for the PC-G850 (Z80). -->

プログラムができたら、遊ぶ人、使う人のための短い説明書を 1 つ作ります。**最後の `g850 bin` と確認が終わってから書きます**（番地や大きさが変わるため）。説明書に書く本体の操作は、この下の「本体の使い方」にまとめてあります（pc-g850_tools の `docs/manual` から）。

- 場所と名前: ソースの隣に `名前_MANUAL.txt`（`calc.asm` なら `CALC_MANUAL.txt`）。UTF-8 の普通のテキスト（Markdown の記号を使わない）。1 行は全角 38 文字くらい、全体で 1〜2 画面。
- 直したら説明書も直します。利用者が書いた同じ名前のファイルは上書きせず、名前を変えます。
- **数と行は `g850 bin prog.asm` の出力を写します**（`--json` なら `file` `bytes` `origin` `end` `entry` `reserve` `call`）。自分で計算しません。
- 操作、画面、得点の決まりは、**プログラムにある通りに書きます**。キーは `g850 run --keys` で効くことを確かめたものだけ。
- **ROM の版と「確かめたこと」は書きません**（確認の結果は、会話の報告に書く）。構造化の命令（`WHILE` など）を使ったときは、機種を「PC-G850 シリーズ」とし、PC-G815 などでは動かないことを書きます。
- 個人の名前、PC のパスを書きません。利用者が英語なら英語で書きます。

## 本体の使い方（説明書に書くときの元）

| すること | 操作 | 資料 |
|---|---|---|
| RUN モード（計算、`RUN`、`CALL`） | `BASIC` キー。PRO モードからも `BASIC` | `docs/manual/01_OVERVIEW.md` §1.6 |
| PRO モード（プログラムを打つ、直す） | RUN モードで `BASIC` | `docs/manual/05_BASIC_PROGRAMMING.md` |
| TEXT モード | `TEXT` キー。メニューは `Edit Del Print` `Sio File Basic Rfile` | `docs/manual/06_TEXT_MODE.md` |
| モニタに入る | RUN モードで `MON` `ENTER`。`*` が出る。ほかのモードのキーで出る | `docs/manual/09_MONITOR.md` §9.1 |
| 機械語エリアを取る | モニタで `USER` と終わりの番地（`USER0130`）。`FREE:0100-0130` と出る。`USER` だけで今の範囲、`USER00FF` で返す（`FREE:NOT RESERVED`） | `docs/manual/09_MONITOR.md` §9.2 |
| 機械語を打つ | モニタで `S0100`。今の値が出るので 2 桁の 16 進を打って `ENTER`、次の番地へ進む。`D0100` で 16 バイトずつ見る（左の数は 16 バイトの和の下位） | `docs/tools/11_TRANSFER.md` §11.2 |
| 機械語を動かす | RUN モードで `CALL &H010A`（`:` でつながず 1 行に `CALL` だけ）、モニタなら `G010A` | `docs/analysis/11_MACHINE_CODE.md` §11.4 |
| PC から受ける | TEXT → `Sio` → `Format` で設定（最初は 1200 bps、8 ビット、パリティなし、CR LF、`line number` yes、RS/CS）→ `Load`。PC から最後に `1Ah` を送る | `docs/manual/06_TEXT_MODE.md` §6.5 |
| TEXT を BASIC にする | TEXT → `Basic` → `B`。`BASIC` キーで RUN モードへ | `docs/manual/06_TEXT_MODE.md` §6.7 |
| データファイルを作る | TEXT → `Rfile` → `Init` で名前と大きさを決める（BASIC の `OPEN` では作れない） | `docs/manual/06_TEXT_MODE.md` §6.8 |
| プログラムを残す | `SAVE "名前"`、`LOAD "名前"`、`FILES` | `docs/manual/04_BASIC_BASICS.md` §4.3 |
| 動かなくなった | `ON` を押してから `RESET` を押して離す。`MEMORY CLEAR O.K.?` に `N`（データは残る）。`Y` は全部消える | `docs/manual/01_OVERVIEW.md` §1.10 |

## 機械語のとき

`g850 bin prog.asm` の出力の例です。

```text
calc.bin: 49 バイト、0100〜0130、開始 010A
  MON  USER0130
  CALL &H010A
```

`origin` は先頭の番地（= `ORG`）、`end` は最後の番地、`reserve` は確保の行、`call` は動かす行です。**入れ方は、大きさで選びます**: 数十バイトならモニタの `S` で打つ、数百バイトなら `DATA` と `POKE` の BASIC（`docs/tools/11_TRANSFER.md` §11.3 のスクリプトで作る。和で打ちまちがいを見つける）にして渡します。`{ }` を埋めます。

```text
{プログラムの名前}
{何をするプログラムか、1〜2 行}

■ 要るもの
  機種      PC-G850 シリーズ（PC-G850、G850S、G850V、G850VS）
  機械語    {origin}〜{end} の {bytes} バイト

■ 1. 機械語エリアを確保する（最初の 1 回だけ）
  RUN モードで MON と打って ENTER を押し、モニタ（* が出る）で
  次を打ちます。

    {reserve の USER の部分}

  FREE:0100-{end} と出れば確保できています。BASIC キーで戻ります。

■ 2. 機械語を入れる
  モニタで S{origin} と打ち、下の 16 進を 2 桁ずつ打って ENTER を
  押します（1 つ打つと次の番地へ進みます）。
    {16 進の並び。1 行 8 バイトくらい}
  入れ終わったら D{origin} で表示し、左の和が下と同じか確かめます。
    {D の行ごとの和}

■ 3. 動かす
  RUN モードで、次を打ちます。

    {call}

  次からは {call} だけで動きます。

■ 操作
  {キー}  {働き}
  BREAK   {やめて BASIC に戻る、など}

■ 画面と決まり
  {画面の見方、得点、終わる条件、計算の範囲など}

■ 片付け
  機械語エリアを返すには（中身は使えなくなります。ほかの機械語を
  入れているときは打たないでください）、MON のあと USER00FF と打ち、
  BASIC キーで戻ります。

■ 困ったとき
  CALL の後、止まる・おかしくなる  2 をやり直し、D の和を確かめます
  ERROR 10                       CALL を 1 行に 1 つだけ打ちます（: でつながない）
  MEMORY ERROR（USER のとき）     BASIC のプログラムやファイルを減らします
  固まる                         ON を押してから RESET を押し、
                                 MEMORY CLEAR O.K.? には N を押します
  オールリセットした              1 からやり直します
```

- `S` で打つ 16 進の並びとチェックサムは、`g850 asm prog.asm -l prog.lst` のリストか BIN から作ります（`docs/tools/03_WORKFLOW.md` §3.5.1 に和を出すスクリプト）。手で打つのが長すぎるとき（数百バイト以上）は、`DATA` と `POKE` の BASIC にして、BASIC のときの形で渡します。
- `g850 bin` が「機械語の領域（0100h から 76FFh まで）ではありません」と言ったら、`reserve` はありません。`ORG` を直します。
- BASIC から呼ぶルーチンなら、「操作」の代わりに、値の渡し方（どの番地に `POKE` し、どこを `PEEK` するか）と BASIC の例を書きます。
- 確保、入れる、動かすの 3 つは、エミュレータでは `g850 run` がしています。説明書の行が動くかは、`g850 bin` が出した行をそのまま写していることで確かめます。

## BASIC のとき

実機に送るファイルは `g850 bin prog.bas` で作ります（本体の文字で、行の終わりが CR LF のテキスト `prog.txt`）。PC から TEXT モードの `Sio` で受けて BASIC に変えるか、PRO モードで手で打ちます。ケーブルで受ける手順は資料（ユーザーガイド）に基づくもので、このツールでは実機で試していません。報告にもそう書きます。

```text
{プログラムの名前}
{何をするプログラムか、1〜2 行}

■ 要るもの
  機種      PC-G850 シリーズ
  ファイル  {prog.txt}（{bytes} バイト）

■ 入れ方
  ケーブルがあるとき:
    1. TEXT キー → S（Sio）→ F（Format）で、PC と同じ速さにし、
       line number を yes にします。
    2. S（Sio）→ L（Load）で待ち、PC から {prog.txt} を送ります
       （最後に 1Ah を送ります）。
    3. TEXT のメニューで B（Basic）→ B を押して BASIC にします。
  ケーブルがないとき:
    RUN モードで BASIC キーを押して PRO モードにし、行を打ちます。

■ 動かし方
  BASIC キーで RUN モードにし、RUN と打ちます。
  本体に残すには  SAVE "{名前}"

■ 操作
  {キー}  {働き}
  BREAK   止めます（もう一度動かすには RUN）

■ 画面と決まり
  {画面の見方、得点、入力できる値、保存するファイルなど}

■ 変えるところ
  {行番号}  {DATA や数の意味}

■ 困ったとき
  ERROR {番号} IN {行}  {よくある原因と直し方}
```

データファイルを使うときは、「入れ方」の後に、TEXT → `Rfile` → `Init` で作る名前と大きさを書きます。BASIC と機械語の両方を使うときは、機械語の形の 1〜2 の後に、BASIC を入れて `RUN` する手順を足します。

## 書いた後に

1. `{` と `}` が残っていない。
2. 番地、バイト数、`USER` と `CALL` の行が、今の `g850 bin` の出力と同じ。
3. 「操作」のキーが、プログラムの読んでいるキーとすべて合っている。
