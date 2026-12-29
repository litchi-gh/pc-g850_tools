# 11. 実機へ送る

この章は PC の `g850asm` で作った機械語を PC-G850 の本体に入れる方法を、すべて並べて説明します。モニタで 1 バイトずつ打つ、BASIC の `DATA` と `POKE` のプログラムにする、Intel HEX をモニタの `R` で受ける、本体どうしの `BSAVE M` / `BLOAD M`、の 4 つです。ケーブルと SIO の設定、本体から PC へ読み戻す方法もまとめます。

エミュレータには 11 ピンの端子（SIO）がないので、ケーブルを使う方法は ROM を読んで調べたところまでで、実機では試していません。試していないことは、その場所に「未確認」と書きました。

[目次へ戻る](README.md)

## この章で分かること

- 4 つの入れ方と、それぞれに向いている場面
- BIN から、`DATA` と `POKE` で機械語を入れる BASIC のプログラムを作るスクリプト（Python、PowerShell）と、エミュレータで動かした結果
- モニタの `R` が受け付ける Intel HEX の形（ROM を読んで分かったこと）と、PC から送る手順
- モニタの `W` で本体から送られる Intel HEX の形と、`g850dasm` で読むときの注意
- ケーブル、SIO の設定（速さ、行の終わり、流れの制御）の合わせ方

## 11.0 はじめに

どの方法でも、まず本体のモニタで `USER` を打って機械語エリアを取り、そこへ入れてから `CALL` か `G` で動かします。違うのは「入れる」ところだけです。

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart LR
  A["prog.asm"] -->|"g850asm -l"| L["リスト<br>.lst"]
  A -->|"g850asm"| B["BIN"]
  A -->|"g850asm -f hex"| H["Intel HEX"]
  B -->|"bin2bas"| P["DATA と POKE の<br>BASIC"]
  L -->|"手で打つ"| S["モニタの S、E"]
  P -->|"手で打つ<br>TEXT の Sio"| R1["BASIC で RUN"]
  H -->|"ケーブル"| M["モニタの R"]
  S --> U["本体の 0100h〜"]
  R1 --> U
  M --> U
  U -->|"CALL、G"| G["動く"]
```

| 方法 | PC で作るもの | 要るもの | 向いている場面 | 確かめたこと |
|---|---|---|---|---|
| モニタで打つ（§11.2） | リスト（`-l`） | 手だけ | 数十バイトまで | エミュレータで実験 |
| `DATA` と `POKE` の BASIC（§11.3） | `.bas`（§11.3 のスクリプト） | 手だけ。ケーブルがあれば TEXT の `Sio` で送れる | 数百バイトまで。BASIC と一緒に残したいとき | エミュレータで実験。ケーブルで送るのは未確認 |
| Intel HEX をモニタの `R` で受ける（§11.4） | `.ihx`（`-f hex`） | ケーブル、通信ソフト | 大きいもの。何度も入れ直すとき | ROM を読んだ。実機は未確認 |
| `BSAVE M` / `BLOAD M`（§11.6） | − | もう 1 台の本体かカセット | 本体どうしで配る | エミュレータのテープ（WAV）で実験。実機は未確認 |

エミュレータに入れるだけなら、デバッグ画面の「BIN書込み」がいちばん速い方法です（[エミュレータの使い方](16_EMULATOR.md) §16.6）。

> [!TIP]
> ケーブルで送り受けするときは、Windows のアプリ `G850Transfer` が PC の側を受け持ち、本体ですることを機種に合わせて画面に出します（BASIC と機械語の両方。PC-E200 / E220、PC-G815 シリーズも）。使い方と、エミュレータで各機種の ROM を相手に確かめたこと（PC-G850 シリーズの `R` は、終わりの行のあとにファイルの終わりのコードを待つ、など）は [送り受けのアプリ](29_TRANSFER_APP.md) にあります。

> [!WARNING]
> 機械語を入れる前に、本体の BASIC のプログラム、TEXT、RAM ディスクのファイルを PC などに控えておきます。入れた機械語が暴走すると、それらが壊れることがあります（ユーザーガイド p.129〜130）。

## 11.1 先に場所を取る

本体の RAM では、`0100h` から上は RAM ディスクや BASIC のプログラムが使っています。モニタの `USER` で機械語エリアを取ってから入れます（[機械語を実機で動かす](../analysis/11_MACHINE_CODE.md) §11.2、[機械語モニタ](../manual/09_MONITOR.md) §9.2）。

1. RUN モードで `MON` `ENTER`。
2. `USER` と、エリアの終わりの番地を打つ。`0100h`〜`01FFh` なら `USER1FF` `ENTER`。
3. `FREE:0100-01FF` と出れば取れています。

終わりの番地はアセンブルしたときの `OK: 31 bytes, origin=0100h` から計算します（`0100h` + 31 − 1 = `011Eh`）。データを置く場所も機械語エリアの中にするので、少し大きめに取ります。取った範囲はオールリセットでメモリを消すまで残ります。

## 11.2 モニタで打つ

いちばん道具の要らない方法です。PC でリストを作り、それを見ながら本体のモニタで打ちます。

```powershell
g850asm prog.asm -o prog.bin -l prog.lst
```

| 本体のコマンド | すること |
|---|---|
| `S0100` | `0100:00-` のように今の値が出る。2 桁の 16 進を打って `ENTER`。次の番地へ進む |
| `E0100` | 画面の 16 進を直接書き換える。テンキーの `.` `=` `+` `-` `*` `/` が `A`〜`F` になる |
| `D0100` | 16 バイトずつ見る。左の `(A7)` のような数は 16 バイトの和の下位バイト |
| `G0100` | 動かす。`RET` でモニタに戻る |

`D` のチェックサムを PC でも計算しておくと、打ちまちがいがすぐ分かります。PC で計算するスクリプトは [作って動かす流れ](03_WORKFLOW.md) §3.5.1、モニタのコマンドの細かい動きは [機械語モニタ](../manual/09_MONITOR.md) §9.3 にあります。

## 11.3 BASIC の DATA と POKE のプログラムにする

機械語を BASIC のプログラムの `DATA` 文に 16 進の文字列で入れておき、`READ` して `POKE` で書く方法です。`RUN` するだけで機械語が入るので、BASIC のプログラムと一緒に保存したり、人に渡したりするのに向いています。1 行ごとに和を持たせておくので、手で打ちまちがえても見つかります。

### 11.3.1 プログラムの形

§11.3.2 のスクリプトが作るプログラムです。31 バイトの機械語（§11.3.4 の `loaded.asm`）から作りました。

```basic
10 DIM H$(0)*32
20 A=&H100:E=&H11E:L=1000
30 IF PEEK &H7FFE+256*PEEK &H7FFF<=E THEN PRINT "MON:USER11E":END
40 READ H$(0),S:IF H$(0)="*" THEN 90
50 T=0:FOR I=1 TO LEN H$(0) STEP 2:V=VAL("&H"+MID$(H$(0),I,2))
60 POKE A,V:A=A+1:T=T+V:NEXT I
70 IF T<>S THEN PRINT "SUM ERROR ";L:END
80 L=L+10:GOTO 40
90 PRINT "OK &H100-&H11E"
100 CALL &H100
1000 DATA "210C010613110003CDF1BFC94C4F4144",1217
1010 DATA "454420425920444154412B504F4B45",984
1020 DATA "*",0
```

| 行 | 働き |
|---|---|
| 10 | 32 文字入る文字列の配列を作る。1 文字の名前の文字列変数（`H$`）は 7 文字、2 文字の名前でも 16 文字までしか入らないため（[プログラムの基礎](../manual/04_BASIC_BASICS.md) §4.2） |
| 20 | `A` = 書く番地、`E` = 最後の番地、`L` = 読んでいる `DATA` の行番号 |
| 30 | `7FFEh`〜`7FFFh`（機械語エリアの終わり + 1）を見て、`USER` で取った場所が足りなければ止める |
| 40 | 16 進の文字列と、その行のバイトの和を読む。`"*"` で終わり |
| 50、60 | 2 文字ずつ数にして `POKE` し、和を数える |
| 70 | 和が合わなければ、その `DATA` の行番号を出して止める |
| 90、100 | 書き終えたら知らせて、`CALL` で動かす（スクリプトに `--call` を付けたときだけ 100 行ができる） |
| 1000〜 | 機械語。1 行 16 バイトと、その和（10 進） |

`VAL("&H"+…)` で 16 進の文字列を数にできることは [BASIC の関数](../manual/12_BASIC_FUNCTIONS.md) §12.3.8 にあります。

### 11.3.2 Python のスクリプト

```python
# bin2bas.py: BIN から、DATA と POKE で機械語を入れる BASIC を作る
# 使い方: python bin2bas.py 入力.bin 番地(16進) 出力.bas [--call]
import sys

src, org, out = sys.argv[1], int(sys.argv[2], 16), sys.argv[3]
call = "--call" in sys.argv[4:]
data = open(src, "rb").read()
end = org + len(data) - 1
per = 16                                    # 1 行の DATA に入れるバイト数
lines = [
    "10 DIM H$(0)*%d" % (per * 2),
    "20 A=&H%X:E=&H%X:L=1000" % (org, end),
    '30 IF PEEK &H7FFE+256*PEEK &H7FFF<=E THEN PRINT "MON:USER%X":END' % end,
    '40 READ H$(0),S:IF H$(0)="*" THEN 90',
    '50 T=0:FOR I=1 TO LEN H$(0) STEP 2:V=VAL("&H"+MID$(H$(0),I,2))',
    "60 POKE A,V:A=A+1:T=T+V:NEXT I",
    '70 IF T<>S THEN PRINT "SUM ERROR ";L:END',
    "80 L=L+10:GOTO 40",
    '90 PRINT "OK &H%X-&H%X"' % (org, end),
]
if call:
    lines.append("100 CALL &H%X" % org)
n = 1000
for i in range(0, len(data), per):
    part = data[i:i + per]
    lines.append('%d DATA "%s",%d' % (n, part.hex().upper(), sum(part)))
    n += 10
lines.append('%d DATA "*",0' % n)
with open(out, "w", newline="\r\n") as f:
    f.write("\n".join(lines) + "\n")
```

```text
python bin2bas.py loaded.bin 100 loaded.bas --call
```

番地は `g850asm` の `OK:` の行の `origin=` と同じ値を 16 進で渡します。改行は CR LF にしています（TEXT の `Sio` の `end of line` の最初の値に合わせたもの。§11.7.2）。

### 11.3.3 PowerShell のスクリプト

Python のない Windows ではこちらを使います。Windows PowerShell 5.1 で動かし、§11.3.2 と 1 バイトも違わないファイルができることを確かめました（実験）。

```powershell
# bin2bas.ps1: BIN から、DATA と POKE で機械語を入れる BASIC を作る
# 使い方: .\bin2bas.ps1 入力.bin 番地(16進) 出力.bas [-Call]
param([string]$Bin, [string]$Org, [string]$Out, [switch]$Call)
$data = [IO.File]::ReadAllBytes((Resolve-Path $Bin))
$a = [Convert]::ToInt32($Org, 16)
$e = $a + $data.Length - 1
$per = 16                                   # 1 行の DATA に入れるバイト数
$lines = @(
  "10 DIM H`$(0)*$($per * 2)"
  '20 A=&H{0:X}:E=&H{1:X}:L=1000' -f $a, $e
  '30 IF PEEK &H7FFE+256*PEEK &H7FFF<=E THEN PRINT "MON:USER{0:X}":END' -f $e
  '40 READ H$(0),S:IF H$(0)="*" THEN 90'
  '50 T=0:FOR I=1 TO LEN H$(0) STEP 2:V=VAL("&H"+MID$(H$(0),I,2))'
  '60 POKE A,V:A=A+1:T=T+V:NEXT I'
  '70 IF T<>S THEN PRINT "SUM ERROR ";L:END'
  '80 L=L+10:GOTO 40'
  '90 PRINT "OK &H{0:X}-&H{1:X}"' -f $a, $e
)
if ($Call) { $lines += '100 CALL &H{0:X}' -f $a }
$n = 1000
for ($i = 0; $i -lt $data.Length; $i += $per) {
  $part = $data[$i..([Math]::Min($i + $per, $data.Length) - 1)]
  $hex = ($part | ForEach-Object { $_.ToString('X2') }) -join ''
  $sum = ($part | Measure-Object -Sum).Sum
  $lines += '{0} DATA "{1}",{2}' -f $n, $hex, $sum
  $n += 10
}
$lines += '{0} DATA "*",0' -f $n
[IO.File]::WriteAllText((Join-Path (Get-Location) $Out), ($lines -join "`r`n") + "`r`n", [Text.Encoding]::ASCII)
```

```powershell
powershell -ExecutionPolicy Bypass -File .\bin2bas.ps1 loaded.bin 100 loaded.bas -Call
```

### 11.3.4 エミュレータで試した結果（実験）

`PRINT`（`BFF1h`）で 3 行目に文字を出すだけの機械語で試しました。

```asm
; DATA と POKE で入れて動かす例（PC-G850 / Z80、g850asm）
        INCLUDE "g850.inc"
        ORG     0100H
START:  LD      HL,MSG          ; 文字列
        LD      B,MSGEND-MSG    ; 文字数
        LD      DE,0300H        ; 3 行目、0 桁目
        CALL    PRINT
        RET
MSG:    DB      "LOADED BY DATA+POKE"
MSGEND:
        END
```

```text
> g850asm loaded.asm -I C:\PockeCom\pc-g850-tools\include -o loaded.bin
OK: 31 bytes, origin=0100h -> ...\loaded.bin
```

できた `loaded.bas`（§11.3.1 のもの）を、エミュレータの PRO モードで 13 行まとめて打ち込み、RUN モードで動かしました。

| 試したこと | 画面 |
|---|---|
| `USER` を取らずに `RUN` | `MON:USER11E` と出て止まる |
| `MON` → `USER1FF` の後、BASIC に戻って `RUN` | `OK &H100-&H11E` と出て、3 行目に `LOADED BY DATA+POKE` |
| 続けて `PRINT PEEK &H100;PEEK &H11E` | `33.69.`（`21h` と `45h`。BIN の最初と最後のバイト） |
| 1010 行の文字列の 1 文字を変えて `RUN` | `SUM ERROR 1010.` と出て止まる |

`USER` は、プログラムを打ち込んだ後に取っても、プログラムは消えずに残りました（実験）。

### 11.3.5 本体に入れる

| 方法 | 手順 | 確かめたこと |
|---|---|---|
| 手で打つ | PRO モードで 1 行ずつ打つ。`DATA` の行の打ちまちがいは 70 行が見つける | エミュレータで実験 |
| TEXT の `Sio` で受ける | §11.5 の手順で TEXT に受け、`Basic` の `B` で BASIC に変えて `RUN` | 未確認 |
| エミュレータ | 「プログラム読込」でファイルを選ぶか、ウィンドウにファイルを落とす。BASIC の RUN か PRO の表示で。どの行にも行番号があるので、RAM へ直接入る（[エミュレータの使い方](16_EMULATOR.md) §16.5.1） | 実験（確認用の `--shot` の `type:` で、キー入力として送った） |

エミュレータの貼り付けと、キー入力として送るテキストは、1 回に 4096 文字までです（エミュレータのソース。[エミュレータの使い方](16_EMULATOR.md) §16.5）。1 行 16 バイトで約 50 文字なので、この送り方では機械語は 1 回でおよそ 1 KB までです。「プログラム読込」で RAM へ直接入れるときは 4096 文字の上限はなく、ファイルは 64 KB まで、入る量は RAM の空きで決まります（エミュレータのソース）。

## 11.4 Intel HEX をモニタの R で受ける

ケーブルがあれば、`g850asm -f hex` で作った Intel HEX を、本体のモニタの `R` で直接受けられます（ユーザーガイド p.135）。この節の本体側の動きは ROM を読んで調べたもので、実機では試していません（未確認）。

### 11.4.1 HEX を作る

```powershell
g850asm loaded.asm -I C:\PockeCom\pc-g850-tools\include -f hex -o loaded.ihx
```

できたファイルは次の 3 行です（実験）。

```text
:10010000210C010613110003CDF1BFC94C4F41442E
:0F011000454420425920444154412B504F4B4508
:00000001FF
```

`g850asm` の HEX は 1 行 16 バイトまでのデータの行（種類 `00`）と、最後の終わりの行（種類 `01`）だけで、16 進の英字は大文字です。Windows で作ると行の終わりは CR LF でした（実験）。行の形は [ファイル形式](12_FILE_FORMATS.md) §12.3 にあります。

### 11.4.2 本体の R が受け付けるもの（ROM）

`R` は頁 14 の `CF7Ah`（HEXRECV、[内蔵の言語とモニタの作り](../analysis/22_LANGUAGES.md) §22.2.4）で HEX を読みます。読んで分かった決まりです（ROM）。

| 項目 | 決まり |
|---|---|
| 行の始まり | `:` が来るまで、ほかの文字は読み捨てる |
| 16 進の文字 | `0`〜`9` と大文字の `A`〜`F` だけ。小文字の `a`〜`f` はエラーになる |
| 行の途中の CR、LF、ファイルの終わりのコード | 読み飛ばす |
| 種類 | `00`（データ）と `01`（終わり）だけ。`02`、`04` などはエラーになる。開始番地の `03`、`05` も、そこまでのデータを書いたあと `I/O DEVICE ERROR` で止まる（2026-12-02、`pokecom-g850` の `sio-send` で確かめた。実験） |
| チェックサム | 合わないとエラーになる |
| 置く場所（`R`） | 各行の番地のとおり |
| 置く場所（`R0200` のように番地を付けたとき） | 行の番地は使わず、指定した番地から**届いた順に詰めて**置く。HEX に飛び飛びの所があると、詰まってしまう |
| `8000h` 以上の番地 | 読むが、書かない（ROM の範囲） |
| 終わり | 終わりの行（種類 `01`）を受けたら終える。受けた範囲を画面に出す |

`g850asm` の HEX はこの決まりにすべて合っています（`--start-record` を付けたものを除く）。ほかのツールで作った HEX を送るときは、小文字の英字と、種類 `02`、`04` の行がないかを確かめます。エラーのときに本体が出す表示が何になるか（`I/O DEVICE ERROR` か）は確かめていません。

### 11.4.3 手順（未確認）

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
sequenceDiagram
  participant P as PC
  participant E as 本体
  E->>E: TEXT の Sio → Format で設定（§11.7）
  E->>E: MON → USER1FF
  E->>E: R ENTER（待つ）
  P->>E: loaded.ihx を 1 行ずつ送る
  E-->>E: 終わりの行で受け終える。範囲が出る
  E->>E: D0100 で見る、G0100 で動かす
```

1. 本体と PC をケーブルでつなぐ（§11.7.1）。
2. 本体の TEXT → `Sio` → `Format` で、速さなどを PC の側と同じにする（§11.7.2）。
3. モニタで `USER` を取り、`R` `ENTER` を打って待つ。
4. PC から HEX を送る（§11.4.4）。
5. 受けた範囲が出たら、`D0100` で中身を見て、`G0100` か BASIC の `CALL &H100` で動かす。
6. 止めるときは、`*` が出るまで `BREAK` を押し続ける（ユーザーガイド p.135）。

### 11.4.4 PC から送るスクリプト（未確認）

本体は 1 行を受けるたびに RTS を下ろして、その行を処理します（ROM。[11 ピンの通信の処理](../analysis/23_SIO.md) §23.3.4）。流れの制御（RTS/CTS）を使うと PC は自動で待ちますが、念のため 1 行ごとに少し休んでから次の行を送ります。

```powershell
# send-hex.ps1: Intel HEX を 1 行ずつ COM ポートへ送る
param([string]$Hex, [string]$Port = 'COM3', [int]$Baud = 1200)
$sp = New-Object System.IO.Ports.SerialPort $Port, $Baud, 'None', 8, 'One'
$sp.Handshake = 'RequestToSend'        # RTS/CTS（本体の flow = RS/CS）
$sp.Open()
try {
  foreach ($line in Get-Content $Hex) {
    if ($line.Trim() -eq '') { continue }
    $sp.Write($line.Trim() + "`r`n")   # 本体の end of line = CR LF に合わせる
    Start-Sleep -Milliseconds 100
  }
  $sp.Write([string][char]0x1A)        # ファイルの終わりのコード
} finally { $sp.Close() }
```

```python
# send_hex.py（pyserial を使う）
import sys, time, serial
with serial.Serial(sys.argv[2], int(sys.argv[3]), rtscts=True) as s:
    for line in open(sys.argv[1]):
        if line.strip():
            s.write(line.strip().encode("ascii") + b"\r\n")
            time.sleep(0.1)
    s.write(b"\x1a")
```

どちらも COM ポートのない PC で、書き方の誤りがないことまでしか確かめていません。速さは本体の `baud rate` と同じにします。1200 ビット/秒では 1 秒に約 120 文字なので、16 バイトの行（約 45 文字）は 1 行約 0.4 秒、1 KB の機械語は約 30 秒かかります（計算）。

このリポジトリの [RomDump](../../RomDump/README.md)（ROM の吸い出しのツール）も、補助プログラムを送るのに同じ方法を使います。小さな機械語を本体のモニタの `R` に Intel HEX で送ります（CR LF の行を 1 行送るごとに約 150 ms 休み、PC-G850 系には最後に `1Ah` を送る）。補助プログラムは、ふだん（「おまかせ」）は ROM の頁を `C000h` に出して自分で Intel HEX にして送り、「1 頁ずつ」では頁を RAM に写して、本体の `W` で送らせます。PC の側は 8 ビット、ストップ 1、パリティなしで、速さは 1200〜9600、流れの制御は RTS/CTS が最初の値です（RomDump のソース。実機では確かめていない）。

### 11.4.5 本体から PC へ（W）

モニタの `W0100,011E` は範囲のメモリを Intel HEX にして送ります（ユーザーガイド p.135）。送る形は次のとおりです（ROM、頁 14 の `CEA7h`）。

| 部分 | 形 |
|---|---|
| データの行 | `:`、バイト数、番地、`00`、データ、チェックサム。1 行 16 バイトまで。英字は大文字 |
| 行の終わり | `end of line` の設定（CR、LF、CR LF） |
| 最後 | `:00000001FF`、行の終わり、そのあとに `end of file` のコード（最初は `1Ah`）を 1 文字 |

送る前に、相手が受けられるか（本体の CTS、ピン 9）を待ちます。この待ちには時間切れがありません（[11 ピンの通信の処理](../analysis/23_SIO.md) §23.3.2）。PC の側で RTS を上げておかないと、本体は送り始めません。

本体が送る形（行の終わりが CR だけのときも、最後に `1Ah` が付いたままでも）は、`g850dasm` がそのまま読めます。同じ形のファイルを PC で作って試しました（実験）。

| 受けたファイル | `g850dasm` | 直し方 |
|---|---|---|
| 最後に `1Ah` が付いたまま | 読める（`1Ah` は読み飛ばす） | − |
| 行の終わりが CR だけ（`end of line` = CR で送った） | 読める | − |
| 行の終わりが CR LF か LF | 読める | − |
| 終わりの行のあとに別の行がある | `data after the end record` で止まる | 余分な行を消す |

受けて保存する PowerShell の例です（未確認）。`1Ah` が来たら止めて、それより前を保存します。

```powershell
# receive-hex.ps1: 本体の W が送る Intel HEX を受けて保存する
param([string]$Out = 'dump.ihx', [string]$Port = 'COM3', [int]$Baud = 1200)
$sp = New-Object System.IO.Ports.SerialPort $Port, $Baud, 'None', 8, 'One'
$sp.Handshake = 'RequestToSend'
$sp.ReadTimeout = 30000                # 30 秒来なければやめる
$sp.Open()
$text = New-Object System.Text.StringBuilder
try {
  while ($true) {
    $c = $sp.ReadChar()
    if ($c -eq 0x1A) { break }         # ファイルの終わりのコード
    [void]$text.Append([char]$c)
  }
} finally { $sp.Close() }
[IO.File]::WriteAllText((Join-Path (Get-Location) $Out), $text.ToString(), [Text.Encoding]::ASCII)
```

先に PC でこれを動かしてから、本体で `W` を打ちます。受けたファイルは `g850dasm dump.ihx -o dump.asm` で ASM に戻せます（[g850dasm の使い方](02_DISASSEMBLER.md)）。

## 11.5 TEXT の Sio で BASIC やソースを送る

§11.3 の BASIC のプログラムや、本体の内蔵アセンブラで読むソースは、TEXT モードの `Sio` で送れます（[TEXT モード](../manual/06_TEXT_MODE.md) §6.5、§6.7）。

| 段 | 本体 | PC |
|---|---|---|
| 1 | TEXT → `Sio` → `Format` で設定。行番号のあるファイルなら `line number` = yes | − |
| 2 | TEXT → `Sio` → `Load`。`--- RECEIVING ---` が出て待つ | − |
| 3 | − | `.bas` を送り、最後に `end of file` のコード（`1Ah`）を送る |
| 4 | TEXT → `Basic` → `B` で BASIC のプログラムにする | − |
| 5 | `BASIC` キーで RUN モードへ。`MON` → `USER` を取ってから `RUN` | − |

`Load` は `end of file` のコードを受けるまで受け続けます（ROM。[11 ピンの通信の処理](../analysis/23_SIO.md) §23.3.4）。通信ソフトが `1Ah` を付けないときは、自分で送るか、ファイルの最後に `1Ah` を足しておきます。§11.4.4 のスクリプトに `.bas` を渡すと、1 行ずつ送って最後に `1Ah` を送ります（未確認）。

## 11.6 BSAVE M と BLOAD M（本体どうし、カセット）

機械語は `BSAVE M 始まり,終わり[,読み込む所]` で送り、相手の本体の `BLOAD M [始まり]` で受けられます（ユーザーガイド p.179〜181、[BASIC の命令](../manual/13_BASIC_COMMANDS.md)）。相手はもう 1 台の PC-G850（ケーブル EA-129C など）か、CE-126P につないだテープレコーダです（[11 ピンの端子](../manual/14_11PIN.md) §14.5）。

- パルスの幅で 0 と 1 を表す、本体だけの形です。TEXT の `Sio` の設定は使いません。PC とのやり取りには使えません（ユーザーガイド p.179）。
- 受ける側で先に `BLOAD M` を打ち、送る側で `BSAVE M` を打ちます。
- 受ける側でも `USER` を先に取っておきます。
- エミュレータの 0.3.2 の次の版のカセット（WAV のファイルをテープにする）で、`BSAVE M "MM";&H6000,&H6004` の音を WAV にし、`6000h` からを消してから `BLOAD M` で読み戻すと、同じ 5 バイトが戻りました（エミュレータの試験 `--smoke-test`、2026-12-30）。実機のカセットと、本体どうしでは試していません（未確認）。エミュレータでの使い方は [エミュレータの使い方](16_EMULATOR.md) §16.5.1 です。パルスの形は [11 ピンの通信の処理](../analysis/23_SIO.md) §23.7 にあります。

## 11.7 ケーブルと SIO の設定

### 11.7.1 ケーブル

11 ピンの信号は 0 V / 5 V で、論理は RS-232C と同じ向き（ふつうの TTL の UART とは反対）です。PC の RS-232C の端子に直接つなぐと本体が壊れます（ユーザーガイド p.246。[11 ピンの端子](../manual/14_11PIN.md) §14.2.2）。

| ケーブル | 中身 | 注意 |
|---|---|---|
| CE-T800 / CE-T801 | レベル変換とクロスの配線が入っている。PC 側は DB-25 | PC につなぐときはクロスの変換を足さない（ユーザーガイド p.246〜247） |
| 5 V の USB-UART ケーブル（FT232R など）で自作 | 線を交差させる。RXD、TXD、RTS、CTS を設定ツールで反転にする。ピン 4 とピン 3 の間に 10 kΩ | ユーザーガイド p.248。[11 ピンの端子](../manual/14_11PIN.md) §14.3.2 |

どちらも試していません（未確認）。

### 11.7.2 設定を合わせる

本体の設定は TEXT → `Sio` → `Format` で決めます。BASIC の `OPEN "COM:"`、モニタの `R` / `W`、TEXT の `Sio` が同じ設定を使います（ユーザーガイド p.60〜62）。PC の側を次のように合わせます。

| 本体の項目 | 最初の値 | PC の側 | 気をつけること |
|---|---|---|---|
| `baud rate` | 1200 | 同じ速さ | 300〜9600。ROM の待ちのループは CPU が約 8 MHz のときに合う形で、9600 は約 1.4% 速い（[11 ピンの通信の処理](../analysis/23_SIO.md) §23.3.5、推定） |
| `data bit` | 8 | 8 | Intel HEX とテキストは 7 でも通るはずだが、8 にしておく |
| `stop bit` | 1 | 1 | − |
| `parity` | none | なし | − |
| `end of line` | CR LF | 送るファイルの改行を CR LF に | 本体は 1 行をこの設定で区切る。LF だけのファイル（Linux、macOS で作ったもの）を CR LF の設定で送ると、行の終わりが分からない。そのときは設定を LF にするか、ファイルを CR LF に直す（ROM） |
| `end of file` | 1A | 最後に `1Ah` を送る | `Sio` の `Load` はこれを受けるまで終わらない。`W` は最後にこれを送る |
| `line number` | yes | − | `Sio` だけが使う。行番号のないファイルを受けるときは no |
| `flow` | RS/CS | RTS/CTS（ハードウェア） | 本体は送る前に CTS を待つ。設定を none にしても待つかは未確認（[11 ピンの通信の処理](../analysis/23_SIO.md) §23.10） |

（最初の値はエミュレータで見たもの。ユーザーガイド p.60 とも同じ。[11 ピンの端子](../manual/14_11PIN.md) §14.2.3）

## 11.8 確かめられなかったこと

| 項目 | 状態 |
|---|---|
| ケーブル（CE-T800 / CE-T801、自作）でつなぐこと | この章の手順は実機で試していない。G850Transfer では PC-G850VS の実機で転送が動いた（利用者の確認。試した操作は記録していない。[29 章](29_TRANSFER_APP.md)） |
| `R` が `g850asm` の HEX を受けること | ROM を読んで、形が合うことまで確かめた |
| `R` のエラーの表示 | ROM はエラーのコード（8、10）を返す。画面に何が出るかは見ていない |
| `W` の出力 | ROM を読んで形を確かめた。`g850dasm` で読むときの注意は、同じ形のファイルを PC で作って確かめた |
| 送るスクリプト（§11.4.4）、受けるスクリプト（§11.4.5） | COM ポートで動かしていない |
| TEXT の `Sio` の `Load` で §11.3 の BASIC を受けること | 未確認。BASIC のプログラムとしてはエミュレータで動いた |
| `BSAVE M` / `BLOAD M` | エミュレータのテープ（WAV）では往復できた。実機のカセットと本体どうしは未確認 |
| PC-G850 / G850S | ユーザーガイドは PC-G850V / G850VS 向けで、ROM は PC-G850V 系のものを読んだ（PC-G850S の ROM は頁の数を見ただけ。[ファイル形式](12_FILE_FORMATS.md) §12.7） |

## 11.9 よくある失敗

| 起きたこと | 原因 | 直し方 |
|---|---|---|
| `POKE` や `R` の後で BASIC のプログラムやファイルが壊れた | `USER` で場所を取っていない | 先に `MON` → `USER`。§11.3 のプログラムは 30 行で止まる |
| `RUN` で `MON:USER…` と出る | 取った場所が足りない | 出た番地で `USER` を打つ |
| `SUM ERROR 1010.` | その行の `DATA` の打ちまちがい | その行を見直す |
| 文字列が途中で切れて `SUM ERROR` | 文字列変数に入る長さ（7 文字、16 文字）を超えた | `DIM H$(0)*32` のように長さを付けた配列を使う |
| `CALL` で暴走する | `ORG` と入れた番地が違う | `OK:` の行の `origin=` と同じ番地に入れる |
| `R` が終わらない | 終わりの行がない、行の終わりが設定と違う、速さが違う | `BREAK` を押し続けて止め、設定とファイルを見直す |
| `R` でエラー | 小文字の 16 進、種類 `02`、`04` の行、チェックサムの誤り | `g850asm -f hex` で作り直す |
| `R0200` で入れたら番地がずれた | 番地を付けた `R` は、HEX の飛び飛びの所を詰める | 番地を付けずに `R` だけで受ける |
| `W` で何も届かない | PC の側の RTS（本体の CTS）が上がっていない | PC の流れの制御を RTS/CTS にする |
| `g850dasm` が `data after the end record` | 終わりの行（`:00000001FF`）のあとに別の行がある（2 回分を続けて受けたなど） | 1 回分ずつのファイルに分ける |

## まとめ

| 覚えること | 内容 |
|---|---|
| どの方法でも | 先に `MON` → `USER` |
| ケーブルがないとき | 短いものはモニタの `S`、長いものは `DATA` と `POKE` の BASIC（bin2bas） |
| ケーブルがあるとき | `g850asm -f hex` → 本体の `R`。大文字、種類 `00` と `01` だけ |
| 本体から PC へ | `W 先頭,終わり`。受けたファイルはそのまま `g850dasm` で読める |
| 設定 | 速さ、8 ビット、ストップ 1、パリティなし、改行 CR LF、RTS/CTS |
| 本体どうし | `BSAVE M` / `BLOAD M`（PC とは使えない） |

## 根拠の印

| 印 | 意味 |
|---|---|
| （ユーザーガイド p.N） | PC-G850V(S) Users Guide 第 3.0 版の印刷のページ |
| （ROM） | 手元の PC-G850V 系の ROM（22 頁）を逆アセンブルして読んだ |
| （実験） | エミュレータか、PC のツールで動かして確かめた。エミュレータは実機そのものではなく、11 ピンを持たない |
| （未確認） | 試していない |

## 次に読むもの

- [ファイル形式](12_FILE_FORMATS.md): BIN、Intel HEX、リストの形
- [エミュレータの使い方](16_EMULATOR.md): デバッグ画面の「BIN書込み」と「プログラム読込」
- [11 ピンの端子](../manual/14_11PIN.md): ピンの役目とケーブル
- [11 ピンの通信の処理](../analysis/23_SIO.md): ROM の SIO の処理
- [機械語を実機で動かす](../analysis/11_MACHINE_CODE.md): 置く場所、呼び方、戻り方
