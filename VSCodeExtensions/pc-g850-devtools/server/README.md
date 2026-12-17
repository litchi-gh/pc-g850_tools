# g850dbg（デバッグサーバー）

`g850dbg` は、PC-G850 シリーズのエミュレータのコア（`g850core.dll`）を動かすプロセスです。VS Code 拡張（`pc-g850-devtools`）とコアの間に立ち、実行・停止・ステップ・メモリとレジスタの読み書き・画面を、1 行ずつの JSON でやり取りします。作りは pc-e500_tools の `e500dbg` に合わせています。

コアはこのツールに含めません。PC-G850 エミュレータ（PokeComG850、GPL-2.0-or-later）の `g850core.dll` を、実行するときに読み込みます。ROM も含めません。

## 動かし方

```console
g850dbg --core <g850core.dll のパス> [--lang ja|en]
```

`--core` を省くと、`g850dbg` と同じフォルダの `g850core.dll` を読みます。起動のときに、コアにデバッグ用の関数（`g850_debug_run` など）があるかを確かめ、なければ `fatal` を送って終わります。

標準入力に要求を 1 行に 1 つ書くと、標準出力に応答を 1 行で返します。標準入力が閉じたら終わります。

```json
{"id":1,"cmd":"open","args":{"rom":"PC-G850V.ROM"}}
{"id":1,"ok":true,"body":{"family":"G850V/VS","romKB":352,"pages":22,"cpuHz":8000000,"width":144,"height":48,"basicKey":"BASIC"}}
```

要求とは別に、`ready`（準備ができた）、`frame`（画面）、`stopped`（止まった理由と PC）、`continued`、`output`、`fatal` の通知を送ります。

## コマンド

| コマンド | 引数 | 内容 |
|---|---|---|
| `open` | `rom` | 本体を作る |
| `info` | − | 系統、ROM の大きさと頁の数、CPU の速さ、液晶の大きさ、BASIC キーの名前 |
| `boot` | − | RAM を消して起動し、「MEMORY CLEAR O.K.?」に Y で答え、BASIC の RUN モードまで動かす |
| `reset` | `clear` | RESET（`clear` なら RAM を消してから） |
| `continue` / `pause` | `speed` | 実時間で動かす、止める |
| `speed` | `speed` | 速さ（0 = 最高速） |
| `step` / `stepOver` / `stepOut` | − | 1 命令、CALL・RST を飛ばす、戻るまで |
| `breakpoints` | `addresses` | ブレークポイント |
| `watchReads` | `addresses` `after` | その番地を読んだら止まる（`after` があれば、読んだ命令のあとの PC がその番地のときだけ） |
| `registers` / `setRegister` | `name` `value` | レジスタ（A F BC DE HL IX IY SP PC AF' BC' DE' HL' I R。IFF1 IM HALT PAGE は読むだけ） |
| `read` / `write` | `address` `length` / `data` | メモリ（base64）。書けるのは RAM（0000h〜7FFFh）だけ |
| `callstack` | − | 呼び出しの記録（古いほうから `site` `target` `sp` `interrupt`） |
| `disassemble` | `address` `count` `before` | 逆アセンブル（`g850dasm` の Core） |
| `key` / `tap` / `type` / `releaseKeys` | `name` `down` / `text` | キー |
| `screen` | − | 液晶の点（`width` × `height`、1 バイトに 8 点）、表示シンボル、文字 |
| `frames.on` | `on` | 画面の通知を送るか |
| `lcd` | `mode` | 画面の通知に残像の濃さ（`shades`）を付けるか（`none`、`smooth`、`real`。`info` の `lcdModes` にあるもの） |
| `mode` | − | BUSY、RUN、PRO |
| `area` / `reserve` | `size` | 機械語の領域（0100h から）、モニタの `USER` での確保 |
| `call` | `entry` `registers` | ルーチンを呼ぶ準備（戻り先は 0066h） |
| `run` | `cycles` `settle` `untilTyped` | 最高速で動かす（テスト、準備） |
| `state.save` / `state.load` / `state.loadFile` | `data` / `path` | 状態（RAM を含む。`state.loadFile` はエミュレータの `.g850state`） |
| `audio` | − | ブザーの音（48 kHz、16 ビット） |
| `status` | − | 実行中か、サイクル数 |

`run` と `stopped` の `reason` は、`breakpoint`、`return`（`call` で呼んだルーチンが戻った。レジスタを返し、CPU を呼ぶ前の状態に戻す）、`step`、`pause`、`read`、`timeout`、`idle` のどれかです。

## コアの関数

ふつうの関数（`g850_create`、`g850_reset`、`g850_key`、`g850_pixels` など）のほかに、デバッグ用に次を使います。どれも PokeComG850 のコア（`src/native/api.cpp`）にあります。

| 関数 | 内容 |
|---|---|
| `g850_debug_run` | ブレークポイントか、決めたサイクルまで動かす。呼び出しの記録が `depth` より少なくなったら止まる |
| `g850_debug_step` | 1 命令 |
| `g850_debug_breakpoints` | ブレークポイント |
| `g850_debug_watch_reads`、`g850_debug_read_hit` | 読み出しで止める |
| `g850_debug_frames`、`g850_debug_clear_frames` | 呼び出しの記録。CALL・RST で積んだものと、割り込みで積んだものを分けて記録する |
| `g850_debug_call` | 戻り先を積んで飛ぶ |
| `g850_debug_halt`、`g850_debug_status` | CPU の HALT と、電源 OFF |
| `g850_set_reg` | レジスタに書く |

## 確かめたこと

PC-G850V・PC-E220・PC-G815 の ROM で、Python から要求を送って次を確かめました（実験）。

- `boot` で RUN モードになり、`type` と `run` で `PRINT 1+2` が `3.` になる。
- `reserve` でモニタの `USER` が働き、機械語の領域が 0100h〜013Fh になる。
- `call` で 0100h のルーチンを呼ぶと `return` で止まり、A に 41h が入っている。
- ブレークポイントで止まり、`callstack` に `call` の記録と CALL の記録が並ぶ。`step`、`stepOut`、`stepOver`（CALL を飛ばして次の命令で止まる）が働く。
- `watchReads` で、`LD A,(6000h)` が 6000h を読んだところで止まる。
- `state.save` と `state.load` で RAM が元に戻る。`continue` と `pause` で実時間で動き、止まる。

## ビルド

```console
dotnet build -c Release
```

`G850Disassembler.Core`（`DisAssembler/src`）を参照します。
