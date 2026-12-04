# E200

PC-E200 / E220 で動くアセンブラのサンプルです（[INCLUDE ファイル](../../../docs/tools/26_INCLUDE_FILES.md)）。`e200.inc` を INCLUDE しているので、VS Code の `F5`、「エミュレータで実行」、テスト、`g850 run`・`g850 test` は、PC-E200 / E220 の ROM で動きます（INCLUDE から機種を決めます。[VS Code 拡張の使い方](../../../docs/tools/17_VSCODE_EXTENSION.md)）。その ROM がエミュレータの `rom` フォルダか、設定 `pcG850.romPath` の ROM と同じフォルダに要ります。

液晶は字の升（1 字 5 × 7 点）が 24 桁 × 4 行に並んだもので、字の間の点がありません。x を 6 で割った余りが 5 の列と、各行の一番下の点は出ないので、枠の右は x = 142、下は y = 30 に描きます。

| ソース | 内容 | BASIC での試し方 |
|---|---|---|
| [hello.asm](hello.asm) | ROM の `PRINT` と `PUTCHR` で 4 行目（行 3）に `HELLO E200!` を出す | `CALL &H100` |
| [draw.asm](draw.asm) | 仮想画面（144 × 32 点）に枠と玉を描き、`text_e200.inc` で行 1 の桁 10 に `E200` と書いて、液晶に送る | `CALL &H100` |

| 使う INCLUDE ファイル | 使うもの |
|---|---|
| `e200.inc` | ROM の呼び出し口（`PRINT`、`PUTCHR`）と `YLINES` |
| `screen_e200.inc` | `screen_clear`、`screen_pset`、`screen_show` |
| `sprite.inc` | `sprite_draw` |
| `text_e200.inc` | `text_draw` |

| ファイル | 内容 |
|---|---|
| [make_data.py](make_data.py) | 玉（ball.spr、8 × 8 ドット、1 コマ、マスク無し）と、テストで比べる絵（frame.lcd）を作る（`python make_data.py`） |
| [hello.g850test.json](hello.g850test.json) | 4 行目の文字、BASIC の `CALL` から |
| [draw.g850test.json](draw.g850test.json) | 枠と玉の絵（x = 0 と 142、y = 0 と 30 の枠と、(20, 12) の玉。`make_data.py` の計算と全ドット同じ）、行 1 の字、BASIC の `CALL` から |

PC-E200 と PC-E220 の ROM で、テスト 5 件が全部通ることを確かめました（2026-12-02、実験）。
