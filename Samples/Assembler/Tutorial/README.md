# Z80 アセンブラ講座の例

[Z80 アセンブラ講座](../../../docs/course/README.md)の 15 回から、1 回に 1 本ずつ例を集めました。ソースは講座の本文と同じで、1 行目に出所（何回の何の例か）を足してあります。どれも `0100h` に置き、テスト（`.g850test.json`）が付いています。

| 回 | ソース | 覚えること | テストで確かめること |
|---|---|---|---|
| 1 | [01_first.asm](01_first.asm) | `ORG`、`LD`、ROM の `PUTCHR`、`RET` | 4 行目に `HI` |
| 2 | [02_registers.asm](02_registers.asm) | `LD` でメモリに書く、2 バイトの並び | `0180h` からのバイト、BASIC の `PEEK` |
| 3 | [03_arithmetic.asm](03_arithmetic.asm) | `ADD`、`SUB` とフラグ | 4 つの計算の結果とフラグの表示 |
| 4 | [04_loop.asm](04_loop.asm) | 条件を先に調べる繰り返し（WHILE） | 14 まで足して 105 |
| 5 | [05_memory.asm](05_memory.asm) | `(HL)` で文字列を読み書き | 小文字だけが大文字になる |
| 6 | [06_subroutine.asm](06_subroutine.asm) | `CALL`、フラグで答えを返す | `ISDIG` の境目（`/` `0` `9` `:`） |
| 7 | [07_rom_calls.asm](07_rom_calls.asm) | `PUTCHRS`、`PRINT`、`GETCHR` | キーを待ち、押すと戻る |
| 8 | [08_numbers.asm](08_numbers.asm) | 10 進 5 桁にする | 0、1234、65535、`UTOA` の空白 |
| 9 | [09_keyboard.asm](09_keyboard.asm) | キーの行列を直接読む | BREAK を離すと戻る |
| 10 | [10_lcd.asm](10_lcd.asm) | 液晶に点を描く | 四角の枠と対角線の絵（全ドット） |
| 11 | [11_sound.asm](11_sound.asm) | ポート `18h` で音 | 0.5 秒で戻る |
| 12 | [12_game.asm](12_game.asm) | キー、液晶、音を合わせたゲーム | 題の画面、当たり判定、岩を落とす、乱数 |
| 13 | [13_debug.asm](13_debug.asm) | 壊れるレジスタを守る | 星が 5 つ |
| 14 | [14_speed.asm](14_speed.asm) | 表引きで速くする | 3 通りの答えが同じ |
| 15 | [15_basic_link.asm](15_basic_link.asm) | BASIC と値をやりとりする | 16 ビット × 16 ビット、BASIC の `POKE` と `PEEK` |

| そのほかのファイル | 内容 |
|---|---|
| [show.asm](show.asm) | 講座の表示の道具（`PUTHEX`、`PUTHL`、`SHOWAF` など）。3〜6 回の例が `INCLUDE` する |
| [10_lcd_test.asm](10_lcd_test.asm) | テストだけで呼ぶ入口。液晶の表示 RAM を消してから `10_lcd.asm` の `START` を呼ぶ |
| 10_lcd_expected.lcd | 10 回の例が描くはずの絵（ドットエディタで開ける）。枠と対角線の点を計算して作った |

## 試し方

VS Code で開いて `F5` を押すか、BASIC で `CALL &H100` と打ちます。実機では、先にモニタの `USER` で場所を取ります（[講座 1 回](../../../docs/course/01_FIRST_PROGRAM.md)）。12 回のゲームは 786 バイトあるので `USER07FF`、ほかは `USER03FF` で足ります。

テストは、テストのエクスプローラーか、次のコマンドで動かします（[テスト](../../../docs/tools/18_TESTS.md)）。

```text
g850 test Samples/Assembler/Tutorial
```

`g850asm` だけでアセンブルするときは、`show.asm` が同じフォルダにあればそのまま通ります。ほかの INCLUDE ファイルは使っていません。
