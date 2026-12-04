# ScreenDemo

拡張機能の INCLUDE ファイルの使い方の例です（[INCLUDE ファイル](../../../docs/tools/26_INCLUDE_FILES.md)）。仮想画面に背景、玉、文字を描き、変わった所だけを液晶に送ります。E500 版の GrayDemo（4 階調）に当たるものですが、PC-G850 の液晶は白黒の 2 階調なので、階調の代わりに「一部だけを送る」を見せる例にしました。

`CALL &H100` で動きます。3,167 バイト（`0100h`〜`0D5Eh`）なので、実機ではモニタで `USER0DFF` 以上を確保します。

| キー | 働き |
|---|---|
| SPACE | 玉を 1 つ足す（8 つまで。場所と向きは乱数） |
| BREAK | 画面を消して BASIC に戻る |

| 画面の所 | 描き方 |
|---|---|
| 行 0（見出し） | `text.inc` で `BALLS` と玉の数、右端にコマの数。数が変わった所だけを `screen_part` で送る |
| 行 1〜5（場） | 毎コマ、背景 `bg.lcd` の行 1〜5 を仮想画面に写し、玉（`ball.spr`）を `sprite.inc` で描いて、`screen_part` で行 1〜5 を送る |

玉は場の端（x = 0〜136、y = 8〜40）で跳ね返り、4 コマごとに白と黒が入れ替わります。1 コマの終わりに `game_wait` で約 20 ミリ秒待ちます。

| 使う INCLUDE ファイル | 使うもの |
|---|---|
| `g850.inc`、`hardware.inc` | ROM とポートの名前 |
| `screen.inc` | `screen_load`、`screen_show`、`screen_clear` |
| `sprite.inc` | `sprite_draw` |
| `text.inc` | `text_draw`、`number_draw` |
| `screen_part.inc` | `screen_part` |
| `pad.inc` | `pad_read`（`pad_now`、`pad_new`） |
| `game.inc` | `game_start`、`game_wait`、`game_end` |
| `random.inc` | `random`、`random_below` |

| ファイル | 内容 |
|---|---|
| [screendemo.asm](screendemo.asm) | 本体（`END` を書かず、テストの入口から `INCLUDE` できるようにしてある） |
| [make_data.py](make_data.py) | 背景、玉、テストで比べる画面を作る（`python make_data.py`）。玉の動きと描き方を本体と同じ決まりで計算する |
| bg.lcd | 背景（ドットエディタで開ける） |
| ball.spr | 玉（8 × 8 ドット、2 コマ、マスクあり） |
| [screendemo_test.asm](screendemo_test.asm) | テストだけで呼ぶ入口（本体を `INCLUDE` する） |
| [screendemo.g850test.json](screendemo.g850test.json) | テスト 14 件 |
| test/*.lcd | テストで比べる画面（1、15、50 コマ目の場と、`screen_part` で送った四角） |

テストは、1・15・50 コマ目の場が `make_data.py` の計算と全ドット同じこと、端で跳ね返ること、`text.inc` の字が ROM の `PRINT` で出した字と同じこと（液晶から読み戻して比べる）、`screen_part` が選んだ四角だけを送ること、`random_below` の範囲、玉を足す上限、`game_wait` の長さ、SPACE と BREAK のキーを確かめます。
