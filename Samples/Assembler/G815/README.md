# G815

PC-G815 で動くアセンブラのサンプルです（[INCLUDE ファイル](../../../docs/tools/26_INCLUDE_FILES.md)）。`g815.inc` を INCLUDE しているので、VS Code の `F5`、「エミュレータで実行」、テスト、`g850 run`・`g850 test` は、PC-G815 の ROM で動きます（INCLUDE から機種を決めます。[VS Code 拡張の使い方](../../../docs/tools/17_VSCODE_EXTENSION.md)）。その ROM がエミュレータの `rom` フォルダか、設定 `pcG850.romPath` の ROM と同じフォルダに要ります。

液晶は 144 × 32 点で、字の間にも点があります。

| ソース | 内容 | BASIC での試し方 |
|---|---|---|
| [hello.asm](hello.asm) | ROM の `PRINT` と `PUTCHR` で 4 行目（行 3）に `HELLO G815!` を出す | `CALL &H100` |
| [draw.asm](draw.asm) | 仮想画面（144 × 32 点）に枠と玉を描き、`text_g815.inc` で行 1 の桁 10 に `G815` と書いて、液晶に送る | `CALL &H100` |

| 使う INCLUDE ファイル | 使うもの |
|---|---|
| `g815.inc` | ROM の呼び出し口（`PRINT`、`PUTCHR`）と `YLINES` |
| `screen_g815.inc` | `screen_clear`、`screen_pset`、`screen_show` |
| `sprite.inc` | `sprite_draw` |
| `text_g815.inc` | `text_draw` |

| ファイル | 内容 |
|---|---|
| [make_data.py](make_data.py) | 玉（ball.spr、8 × 8 ドット、1 コマ、マスク無し）と、テストで比べる絵（frame.lcd）を作る（`python make_data.py`） |
| [hello.g850test.json](hello.g850test.json) | 4 行目の文字、BASIC の `CALL` から |
| [draw.g850test.json](draw.g850test.json) | 枠と玉の絵（x = 0 と 143、y = 0 と 31 の枠と、(20, 12) の玉。`make_data.py` の計算と全ドット同じ）、行 1 の字、BASIC の `CALL` から |

PC-G815 の ROM で、テスト 5 件が全部通ることを確かめました（2026-12-02、実験）。
