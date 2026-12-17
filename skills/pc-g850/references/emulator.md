# エミュレータで確かめる

ソースから動かして確かめるときは、まず `g850 run` と `g850 test` を使います（アセンブル、機械語エリアの確保、`CALL`、`RUN` までしてくれる。SKILL.md の「コマンド `g850`」）。この資料は、エミュレータのコマンドライン `pokecom-g850` を直接使うときのものです。BIN や Intel HEX をそのまま動かす、状態のファイルを続けて使う、キーを押したり離したりを細かく決める、音を WAV に録る、ときに使います。

`pokecom-g850` は、PC-G850 エミュレータのフォルダの `pokecom-g850.exe`（Windows。Ubuntu と macOS では `pokecom-g850`）です。画面なしで、PC の速さいっぱいで本体を動かし、画面のあるエミュレータの RAM や設定には触れません。ROM は含まれていません。`--rom ROM のファイル`、環境変数 `POKECOM_G850_ROM`、またはエミュレータの `rom` フォルダの ROM が使われます。`g850.inc` の番地は PC-G850V 系の ROM のものなので、PC-G850V か PC-G850VS の ROM で確かめます。`rom` フォルダに ROM がいくつもあると、PC-G850V 以外の ROM が選ばれることがあります（`PC-G850_V2.ROM` が選ばれた。`info` の `ROM:` で分かる）。`--rom` で ROM のファイルを書くか、`pokecom-g850 roms` で一覧を見てから選びます。どのコマンドも `pokecom-g850 help コマンド` で使い方が出ます。

## よく使う形

```text
pokecom-g850 run prog.bin --address 100 --call 100 --png s.png
pokecom-g850 run prog.ihx --call 100
pokecom-g850 run prog.bas --input "12
34"
pokecom-g850 exec "PRINT PEEK &H106"
```

| コマンド | すること |
|---|---|
| `run 機械語` | 機械語エリアを確保して書き込み、`--call` の番地を `CALL` する（`--address` は BIN の置き場所。どちらも 16 進） |
| `run プログラム.bas` | BASIC のプログラムを入れて `RUN`。`--input` は `INPUT` に打つ行（改行で区切る）。`--seconds` は待つ秒（既定 60） |
| `load ファイル` | 入れるだけで動かさない |
| `reserve 大きさ` / `load-bin ファイル 番地` | 機械語エリアを確保する（16 進のバイト数。0 で返す）/ RAM に書く |
| `exec 行`、`type 文字`、`key キー…` | 1 行実行する、文字を打つ（`\n` が ENTER）、キーを順に押す（`--hold 秒`、`SHIFT+Q` で同時押し） |
| `wait 秒`、`wait-text 文字` | 本体を進める、画面に文字が出るまで進める |
| `screen --png s.png` | 画面の文字と表示シンボル、絵（`--scale` で 1 ドットの画素数。既定 4） |
| `memory 番地 長さ`、`poke 番地 バイト` | メモリを 16 進で見る、RAM に書く |
| `registers`、`ram-map` | Z80 のレジスタ、RAM の並び（機械語、ファイル、BASIC、空き、変数） |
| `record 音.wav --seconds 3` | 動かしながら音（BEEP）を WAV に録る（`--line` で先に打つ BASIC の行） |
| `info`、`roms` | ROM、クロック、機械語の領域、空き / 見つかった ROM の一覧 |
| `script ファイル` | 1 行に 1 つのコマンドを同じ本体で続けて動かす。`key-down`、`key-up` も使える。エラーか時間切れの行でそこで止まる |
| `mcp` | MCP サーバー（標準入出力）。AI のツールからつなぐ |

`--state ファイル` を付けると、前のコマンドの続きから動かし、終わりの状態を書き戻します。機械語を入れてから BASIC を動かすときや、ゲームにキーを送りながら様子を見るときに使います。`--json` で結果を JSON で受け取れます。

```text
pokecom-g850 reserve 100 --state s.state
pokecom-g850 load-bin prog.bin 100 --state s.state
pokecom-g850 run prog.bas --input "1234
5678" --state s.state
pokecom-g850 key RIGHT --hold 1 --state s.state --png s.png
```

`script` で画面を何枚か撮るときは、`run` ではなく `load` と `type "RUN\n"` で始めます（`run` は終わらないプログラムだと時間切れで止まり、続きの行を動かさない）。例は [video.md](video.md) の「動画が要らないとき」にあります。

## 結果の読み方

- 終了コード: 0 正常、1 エラー、2 使い方の誤り、3 時間内に終わらなかった（動いている途中か入力待ち）、4 BASIC のエラー。
- ゲームのように回り続けるものは 3 になります。機械語が `>` の行より下に文字を出して戻ったときも 3 になることがあるので、画面の文字で確かめます。
- 絵は `--png` の PNG を見ます（1 ドットが 4 × 4 の点）。
- エミュレータは液晶の BUSY をまねないので、BUSY を待たないプログラムがエミュレータで動いても、実機では点が抜けるかもしれません。ROM のルーチンと `screen.inc` は待っています。
- エミュレータは 1 秒 8,000,000 サイクルです（実機の PC-G850VS で、曲の高さから測った約 8.03 MHz に合わせた）。
