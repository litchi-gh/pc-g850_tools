# 19. コマンド g850 と AI

この章は、VS Code 拡張の機能をターミナルから使うコマンド `g850` と、Claude Code や Codex などの AI アシスタントに PC-G850 のプログラムを書かせる方法です。`g850` は普通のコマンドなので、人がターミナルで打っても、バッチから呼んでも、AI が呼んでも同じように動きます。VS Code を開いている必要はありません。

`g850asm`、`g850dasm` の使い方は [1 章](01_ASSEMBLER.md)、[2 章](02_DISASSEMBLER.md)、OS ごとのコマンドの打ち方は [8 章](08_COMMAND_LINE_WINDOWS.md)〜[10 章](10_COMMAND_LINE_MACOS.md)にあります。

[目次へ戻る](README.md)

## この章で分かること

- `g850` の命令の一覧と、どの OS で使えるか
- 打つ準備と、エミュレータと ROM の探し方
- それぞれの命令のオプションと、実際の出力
- 終了コードと JSON の出力
- AI にスキルを渡して、書かせて確かめさせる方法

この章の出力の例は、2026-12-01 に Windows 11 で PC-G850V の ROM を使って打ったものです（実験）。パスは短くしています。

## 19.1 命令の一覧

`g850 --help` の出力です（実験）。

```text
g850: PC-G850 シリーズのプログラムを、書く、確かめる、動かす

  g850 asm FILE.asm [-o FILE] [-f bin|hex] [--start-record] [-l LISTING] [-s SYMBOLS] [--org ADDRESS] [--fill N] [-I FOLDER] [-D NAME=VALUE] [--syntax auto|builtin|g850asm|sdas]
  g850 dis FILE [-f raw|hex|rom] [--org ADDRESS] [--page N] [-o FILE.asm] [--force] [--no-labels] [--no-addresses] [--no-bytes]
  g850 lint FILE|FOLDER...
  g850 test FILE|FOLDER... [--only NAME] [--zcc ZCC] [--sdcc FOLDER] [--compiler auto|builtin|z88dk] [--assembler builtin|g850asm] [--syntax auto|builtin|g850asm|sdas]
  g850 run FILE.asm|FILE.s|FILE.bas|FILE.c|FILE.ihx [--zcc ZCC] [--sdcc FOLDER] [--compiler auto|builtin|z88dk] [--assembler builtin|g850asm] [--syntax auto|builtin|g850asm|sdas] [--seconds N] [--keys A,B,wait:1] [--type TEXT|--type-file FILE] [--basic LINE|--basic-file FILE] [--call LABEL] [--png FILE] [--memory ADDRESS:LENGTH]
  g850 bin FILE.asm|FILE.bas [-o FILE] [-f bin|hex]
  g850 help WORD...
  g850 new NAME [FOLDER] [--kind basic|c|cbuiltin|game|screen|routine|text|minimal]
  g850 skill [FOLDER]
  g850 guide [TOPIC]
  g850 setup [--force]
  g850 check

  結果を JSON で: --json（lint、test、run、bin、help、check）、アセンブリ: --include フォルダ --define 名前=値 --syntax auto|builtin|g850asm|sdas --sdcc フォルダ
  エミュレータ: --emulator フォルダ --rom ファイルか名前の一部（G815 など）
  終了コード: 0 成功、1 間違い・テストの失敗、2 使い方・環境
```

| 命令 | 何をするか | 作るファイル | エミュレータ |
|---|---|---|---|
| [`g850 check`](#g850-check) | エミュレータと ROM が使えるかを調べる | なし | 使う |
| [`g850 new`](#g850-new) | テンプレートからプログラムを作る | ソースと絵 | − |
| [`g850 help`](#g850-help) | 命令、`g850.inc` の名前、BASIC の命令の説明 | なし | − |
| [`g850 lint`](#g850-lint) | 間違いを探す（`.asm`、`.bas`） | なし | − |
| [`g850 asm`](#g850-asm) | アセンブルする（`g850asm` と同じ出力） | `.bin` か `.ihx`、リスト、シンボル | − |
| [`g850 dis`](#g850-dis) | 逆アセンブルする（`g850dasm` と同じ出力） | `.asm` | − |
| [`g850 bin`](#g850-bin) | 実機用の BIN と、打つ行。BASIC は本体の文字のテキスト | `.bin` か `.ihx`、`.txt` | − |
| [`g850 run`](#g850-run) | エミュレータで動かして、画面を出す | 指定すれば PNG | 使う |
| [`g850 test`](#g850-test) | `*.g850test.json` のテスト | なし | 使う |
| [`g850 skill`](#g850-skill) | AI 用のスキルをフォルダに置く | スキル | − |
| [`g850 guide`](#g850-guide) | スキルの本文と資料を出す | なし | − |
| [`g850 setup`](#g850-setup) | AI 用のスキルの入口をホームに置く | 入口の `SKILL.md` | − |

エミュレータを使う命令は Windows だけです。ほかの命令は Node.js があればどの OS でも動きます（`src/cli/options.ts`）。

## 19.2 打つ準備

`g850` は拡張の `bin` フォルダにあります。

| 使う所 | 準備 |
|---|---|
| VS Code のターミナル | 拡張が `bin` を PATH に足すので、そのまま打てる |
| ほかのターミナル | 拡張の `bin` を PATH に足すか、パスを付けて打つ（`…\pc-g850-devtools\bin\g850.cmd`） |
| Windows | `bin\g850.cmd`。PATH に `node.exe` がなければ、VS Code の `Code.exe` を Node.js の代わりに使う |
| Linux、macOS、Git Bash | `bin/g850`（`node` が要る） |
| VS Code を使わない | npm のパッケージ `pc-g850-tools` を `npm install -g pc-g850-tools` で入れる（Node.js 18 以降。新しくするときも同じ）。下の「npm のパッケージ」 |

ソースから入れたときは、先にコンパイル（`out/`）と `npm run build:server`（`out/server/g850dbg.exe`）が要ります（[17.1](17_VSCODE_EXTENSION.md#171-ソースから入れる)）。

| 打ち方の決まり | 内容 |
|---|---|
| オプション | `--rom G815` でも `--rom=G815` でもよい。`-o`、`-f`、`-l`、`-s`、`-I`、`-D` は `g850asm` と同じ短い形 |
| 知らないオプション | 「知らないオプションです」で終了コード 2 |
| `--` | その後ろは全部ファイルの名前 |
| 文字 | `--basic` と `--type` の `\n` は改行。シェルが変える文字（`"`、`>`、`&`）は `--basic-file`、`--type-file` でファイルから |
| 言語 | `G850_LANG=en` で英語、`ja` で日本語。なければシステムの言語 |
| `--help` | 命令の後ろに付けると、その命令の書き方 |
| `--version` | 拡張の版（`0.1.3`） |

Git Bash では、`/` で始まる引数が Windows のパスに変えられてしまうので、`bin/g850` はファイルの引数だけを直し、`--type`、`--basic`、`--keys`、`--memory`、`--only` の値は変えずに渡します（`bin/g850`）。

## 19.3 エミュレータと ROM の探し方

| 探すもの | 順番 |
|---|---|
| エミュレータのフォルダ | `--emulator` → 環境変数 `G850_EMULATOR` → VS Code の利用者の設定 `pcG850.emulatorPath` → PATH → インストール先 → このリポジトリの隣の `Emulator`。言われていなければ、`g850core.dll`（デバッグ用の関数があるもの）と ROM がそろっている所を選ぶ |
| `g850core.dll` | `--core` → `G850_CORE` → 設定 `pcG850.corePath` → フォルダの中 |
| ROM | `--rom` → INCLUDE から決めた機種の ROM（`run` と `test` で、アセンブリが `e200.inc` か `g815.inc` を INCLUDE しているとき）→ `G850_ROM` → 設定 `pcG850.romPath` → フォルダの中（`PC-G850VS.ROM`、`PC-G850V.ROM`、`PC-G850S.ROM`、`PC-G850.ROM` の順に優先し、ほかは名前の順） |
| `g850dbg` | `--server` → 設定 `pcG850.serverPath` → 拡張の `out/server` |

VS Code の設定は、利用者の `settings.json` だけを読み、作業しているフォルダの設定は読みません。知らないフォルダの設定で、別のプログラムを動かされないためです（`src/cli/options.ts` の説明）。

`--rom` には、ファイルのほか、いつもの ROM と同じフォルダにある ROM の名前の一部を書けます（`--rom G815`、`--rom 850S`）。

`g850 run` と `g850 test` は、アセンブリのソース（INCLUDE したファイルの中も含む）が `e200.inc` を INCLUDE していれば PC-E200 / E220 の ROM を、`g815.inc` なら PC-G815 の ROM を使います。`--rom` を付ければそちらが先です。ROM は、`G850_ROM` の ROM と同じフォルダ、設定 `pcG850.romPath` の ROM と同じフォルダ、エミュレータの `rom` フォルダから、中身（頁の数と ROM の中の機種名）で選びます。選んだときは「`g815.inc を INCLUDE しているので PC-G815 の ROM で動かします: …`」と 1 行出します（`test` は標準出力、`run` は標準エラー）。見つからないときと、両方を INCLUDE しているときはエラーです（[26.10](26_INCLUDE_FILES.md#2610-pc-e200--e220-と-pc-g815)。実験）。`g850 test` はファイルごとに決めるので、PC-G850 のテストと PC-E200 のテストを一度に流せます。

## 19.4 それぞれの命令

### g850 check

エミュレータが見つかるか、起動できるかを調べます。最初に打ってください。

```text
> g850 check
server: …\pc-g850-devtools\out\server\g850dbg.exe
emulator: …\Emulator
core: …\Emulator\app\g850core.dll
rom: …\Emulator\app\rom\PC-G850VS.ROM
from: リポジトリの隣
romFolders: …\Emulator\app\rom
node: v24.22.1
started: G850V/VS, ROM 352 KB, LCD 144x48, 297 ms
```

`from` は、エミュレータのフォルダをどこで見つけたかです。起動できなければ `error:` に理由が出て、終了コード 2 です。`--json` で同じ項目を JSON で出します。

### g850 new

テンプレートからプログラムを作ります。

```text
> g850 new add work --kind routine
work\add.asm
work\add.bas
```

| 書き方 | 内容 |
|---|---|
| `NAME` | 英字で始まる 8 文字までの英数字と `_`。`add.bas` と書けば `--kind` の既定が `basic`、`add.c` なら `c` |
| `FOLDER` | 作る場所（なければ作る）。省くと今のフォルダ |
| `--kind` | `basic`、`c`、`cbuiltin`（本体の C）、`game`、`screen`、`routine`、`text`、`minimal`（[17.8](17_VSCODE_EXTENSION.md#178-テンプレートとドット絵)）。省くと `basic` |
| `--force` | 同じ名前のファイルがあっても上書きする |

### g850 help

命令、`g850.inc` の名前、BASIC の命令の説明を、VS Code のホバーと同じ中身で出します。

```text
> g850 help LDIR WRPSTR
[命令] LDIR: LDI を BC = 0 まで繰り返す
  LDI until BC = 0
  LDIR
  フラグ: H P/V N
[g850.inc] WRPSTR EQU $BFD0
  BFD0h: ROM の呼び出し口（頁 0 の BC00h〜BFFFh）
  → 8728h。点の並びを液晶へ書く
  入 HL、B、D = 行、E = 桁
  出 HL = 最後のバイトの番地、E = 点の横位置（E × 6 + B）
```

言葉を書かなければ、引ける言葉の一覧を出します。見つからない言葉があれば終了コード 1 です。

### g850 lint

間違いを探します。フォルダを書くと、中の `.asm`、`.s`、`.bas`、`.basic` を全部調べます（`.inc` は部品なので調べない。`node_modules`、`.git`、`.vscode`、`out` は飛ばす）。

```text
> g850 lint bad.asm bad.bas
bad.asm:2:12: error ASM040: インデックスの変位 200 が -128～127 の範囲外です。
bad.asm:3:12: error ASM031: 未定義のシンボル FAR です。
bad.bas:3:1: error G850001: 行番号がありません。
bad.bas:2:9: warning G850040: 参照先の行番号 50 がありません。
2 ファイル、エラー 3 件、そのほか 1 件
```

エラーがあれば終了コード 1 です。警告だけなら 0 です。`--json` では `files`、`errors`、`issues`（`file`、`line`、`column`、`severity`、`code`、`message`）を出します。BASIC は、行番号と飛び先も必ず調べます。

### g850 asm

`g850asm` と同じオプションで、同じファイルを作ります（テスト「writes the same files as g850asm, byte for byte」）。

```text
> g850 asm add.asm -l add.lst
OK: 49 bytes, origin=0100h -> …\add.bin
```

| オプション | 内容 |
|---|---|
| `-o FILE` | 出力（既定はソースの名前の `.bin` か `.ihx`） |
| `-f bin\|hex` | BIN か Intel HEX |
| `--start-record` | `-f hex` のとき、`END 番地` を開始番地のレコード（種類 05）として書く。エミュレータはそこを `CALL` する。本体のモニタの `R` は受け付けない（[g850asm の使い方](01_ASSEMBLER.md) §1.3.2） |
| `-l FILE`、`-s FILE` | リスト、シンボル |
| `--org ADDRESS` | 始めの番地（16 進） |
| `--fill N` | 隙間を埋める値（0〜255） |
| `-I FOLDER`、`-D NAME=VALUE` | `INCLUDE` の場所、定義する名前。拡張の `inc` は最後に必ず探す |
| `--syntax auto\|builtin\|g850asm\|sdas` | ソースの書式。省くと VS Code の利用者の設定 `pcG850.asm.syntax`、なければ `auto`。`builtin` は本体の内蔵アセンブラと同じに読み、同じバイトを作る（`--org`、`-D` は使えない。[33 章](33_BUILTIN_ASM.md)）。`sdas` は SDCC の sdasz80 の書式（`run`、`test` は SDCC で組む。`lint`、`bin` は拡張の中のアセンブラ。[34 章](34_SDAS.md)）。`lint`、`run`、`test`、`bin` でも使える |

プログラムが使うファイル（`INCBIN` など）を上書きする出力は断ります。出力は全部書けるときだけ書きます。

### g850 dis

`g850dasm` と同じです（[2 章](02_DISASSEMBLER.md)）。

```text
> g850 dis add.bin --org 100 -o add_dis.asm
OK: 49 bytes, origin=0100h, 27 instructions, 0 DB bytes -> …\add_dis.asm
```

`-o` を書かないとき、出力の名前のファイルが逆アセンブラの出力でなければ、上書きせずに止まります（`hello.bin` から `hello.asm` を消さないため）。`--force` で上書きします。

### g850 bin

実機に入れるファイルを作り、実機で打つ行を出します。

```text
> g850 bin add.asm
add.bin: 49 バイト、0100〜0130、開始 010A
  MON  USER0130
  CALL &H010A
```

`MON` でモニタに入り、`USER0130` で機械語の領域を確保し、BIN を入れてから BASIC で `CALL &H010A` と打ちます（[11 章](11_TRANSFER.md)）。プログラムが機械語の領域（0100h〜76FFh）の外なら、`USER` の行は出さずに知らせます。開始の番地は、`END` の番地、`START`、`MAIN`、先頭の順です。`--json` では `file`、`outside`、`origin`、`end`、`bytes`、`entry`、`reserve`、`call` を出します。

`.bas` なら、本体の文字で書いた、行の終わりが CR LF のテキスト（`名前.txt`）を作ります。TEXT エディタや SIO で読み込める形です（`src/cli/main.ts` の説明）。行番号のない行と、本体にない文字は省いて知らせます。

```text
> g850 bin sum.bas
sum.txt: 87 バイト
```

### g850 run

エミュレータを起動して動かし、最後の画面を出します。

| ファイル | 動かし方 |
|---|---|
| `.asm` | アセンブルして機械語の領域に入れ、`CALL 番地` を打つ（`--call` で始めるラベル） |
| `.bas` | プログラムを RAM に入れて `RUN` を打つ |
| `.ihx`、`.hex` | Intel HEX の機械語（z88dk の C などで作ったもの）をそのまま機械語の領域に入れ、開始番地のレコードの番地、なければ先頭の番地を `CALL` する（[30 章](30_Z88DK.md)） |
| `.c`（本体の C） | TEXT と RAM ディスクに入れ、C のメニューの `G` でコンパイルして動かす。`*EXIT` か実行中のエラーが出るまで動かす（[32 章](32_BUILTIN_C.md)） |
| `.s`（sdasz80 の書式） | SDCC の `sdasz80` と `sdldz80` で組み、できた Intel HEX を `.ihx` と同じに動かす。エラーは `ファイル:行:桁: error: …` の形で出し、エラーがあれば動かさずに終了コード 1。SDCC が見つからなければ終了コード 2。SDCC は `--sdcc`、環境変数 `G850_SDCC`、利用者の設定 `pcG850.sdas.sdccPath`、PATH、Program Files の `SDCC\bin` の順に探す（[34 章](34_SDAS.md)。実験） |
| `.c`（z88dk） | z88dk の `zcc` でビルドし、できた Intel HEX を `.ihx` と同じに動かす。`zcc` の間違いと警告は `ファイル:行:桁: error: …` の形で出し、間違いがあれば動かさずに終了コード 1。`zcc` が見つからなければ終了コード 2（[31 章](31_C_DEBUG.md)） |

```text
> g850 run sum.bas --type "10\n" --png shot.png
G850V/VS（ROM 352KB、22 頁、液晶 144×48）
初期化して BASIC の RUN モードにしました。
sum.bas を BASIC のプログラムとして入れました（6 行、11Ch〜15Ah）。
終了（0.5 秒）
+------------------------+
|RUN                     |
|N=10                    |
|SUM=55.                 |
|>                       |
|                        |
|                        |
+------------------------+
N=10  S=55
shot.png
state: ended
```

| オプション | 内容 |
|---|---|
| `--seconds N` | 動かす長さの上限（既定 10 秒）。BUSY が消えたら早く終わる |
| `--basic LINE`、`--basic-file FILE` | `RUN` や `CALL` の代わりに打つ行。改行で何行でも |
| `--call LABEL` | （ASM）始めるラベルか式 |
| `--type TEXT`、`--type-file FILE` | プログラムが動き出したあとに打つ文字（`INPUT` への答え）。`\n` は ENTER |
| `--keys A,B,wait:1` | そのあとに 1 つずつ押すキー。`wait:秒` は待つ。`,` そのものは `COMMA` |
| `--png FILE` | 最後の液晶を PNG に保存する |
| `--memory ADDRESS:LENGTH` | 最後のメモリを 16 進で出す。番地はラベル、式でもよい。何回でも書ける |
| `--no-screen` | 画面の枠を出さない |
| `--compiler auto\|builtin\|z88dk` | （C）コンパイラ。省くと VS Code の利用者の設定 `pcG850.c.compiler`、なければ `auto`（[32.2](32_BUILTIN_C.md#322-どちらのコンパイラを使うか)） |
| `--assembler builtin\|g850asm` | （ASM）`builtin` はソースを TEXT に入れ、本体のアセンブラで組んでから `CALL` する。本体のエラーは `ファイル:行:1: error: 文`（`--json` では `state` が `mistakes`、`code` が `builtin-asm`）。省くと VS Code の利用者の設定 `pcG850.asm.assembler`、なければ `g850asm`（[33.4](33_BUILTIN_ASM.md#334-本体のアセンブラで組んで動かす)） |
| `--json` | 結果を JSON で |

`state` は終わり方です。

| `state` | 意味 | 終了コード |
|---|---|---|
| `ended` | BASIC のプロンプトに戻った（本体の C は `*EXIT` が出た） | 0 |
| `running` | まだ動いているか、`INPUT` で待っている | 0 |
| `error` | BASIC のエラー（`BASIC のエラー: ERROR 21 IN 20` のように出る）。本体の C は実行中のエラー | 1 |
| `menu` | 電源が切れたか、BASIC の外に出た（暴走） | 1 |
| `mistakes` | アセンブルか文法チェックで間違いがあり、動かしていない（`--json` のとき）。本体の C はコンパイルの間違い | 1 |

ASM で BASIC の行を打つ例です。`--json` の出力の一部です（実験）。

```text
> g850 run add.asm --basic "POKE &H102,7,0,6,0\nCALL &H100\nPRINT PEEK &H106" --memory RESULT:4 --json
{
 "state": "ended",
 "pc": "8ABE",
 "seconds": 0.25,
 "screen": "POKE &H102,7,0,6,0\nCALL &H100\nPRINT PEEK &H106\n                     42.\n>",
 "registers": { "A": 39, …, "cycles": 83250172 },
 "memory": {
  "RESULT:4": "2A 00 00 00"
 }
}
```

`--json` の項目は `state`、`error`、`pc`、`seconds`、`screen`、`registers`、`memory`、`variables`（BASIC の 0 でない変数）、`png` です。

本体の C の `.c` では、`--basic`、`--basic-file`、`--call` は使えません。`*EXIT` で終わると、TEXT の行番号をソースのファイルと行に戻して `*EXIT (90) → main.c(10)` のように出し、`--json` では `end` に `message`、`file`、`line` が入ります。コンパイルの間違いは `ファイル:行:1: error: 文` の形で出し、`--json` の `issues` の `code` は `builtin-c`、`textLine` は TEXT の行番号です（ソース、実験）。

z88dk の `.c` の `zcc` は、`--zcc`、環境変数 `G850_ZCC`、VS Code の利用者の設定 `pcG850.c.zccPath`、PATH の順に探します。オプションは利用者の設定 `pcG850.c.options`、なければ拡張の既定（`-clib=g850b`、`0200h` から、スタックはその下、`-lm`）です。`--memory` には C の大域変数の名前も書けます（ソース。`g850 run Samples/C/sum.c --memory answer:7` で確かめた。実験）。

### g850 test

`*.g850test.json` のテストを動かします（[18 章](18_TESTS.md)）。

```text
> g850 test add.g850test.json sum.g850test.json
…\add.g850test.json
  ✓ MUL16: 300 × 200 = 60000
  ✓ START: 1000 × 1000 = 1000000
  ✓ BASIC から CALL して PEEK
…\sum.g850test.json
  ✓ RUN して INPUT に 10 と答える
  ✓ 100 行のサブルーチンだけを呼ぶ
成功 5 件、失敗 0 件
```

フォルダを書くと中の `*.g850test.json` を全部、何も書かなければ今のフォルダを探します。`--only 名前` でそのテストだけ（何回でも書ける）、`--json` で結果を JSON にします。1 つでも失敗すれば終了コード 1 です。

`"program"` が `.c` のファイルは、`--compiler`、利用者の設定 `pcG850.c.compiler`、ソースの中身でコンパイラを決めます。本体の C のテストに書ける項目は [32.6](32_BUILTIN_C.md#326-g850-run-と-g850-test) にあります。アセンブリのソースは、`--assembler`、利用者の設定 `pcG850.asm.assembler`、テストのファイルの `"assembler"` の順に決めたアセンブラで組みます（`builtin` は本体のアセンブラ。[33.7](33_BUILTIN_ASM.md#337-g850-とテスト)）。z88dk の `.c` は、`g850 run` と同じ順に探した `zcc` でビルドします（`--zcc` も使えます）。`zcc` が見つからなければ、そのファイルを「z88dk の zcc がないので飛ばしました。」と出して飛ばし、失敗に数えません。最後の行に「飛ばしたファイル N 個」が付き、`--json` では `skipped` にファイルの一覧が入ります（実験）。sdasz80 の書式のソースのテストも同じで、SDCC が見つからなければ「SDCC の sdasz80 がないので飛ばしました。」と出して飛ばします（[34 章](34_SDAS.md)。実験）。

### g850 skill

AI 用のスキルを、フォルダ（省くと今のフォルダ）の `.claude/skills/pc-g850/`（Claude Code 用）と `.agents/skills/pc-g850/`（Codex 用）に写します。中身は `SKILL.md`、`references/` の 10 個（`app.md`、`assembly.md`、`basic.md`、`c.md`、`emulator.md`、`game.md`、`hardware.md`、`manual.md`、`testing.md`、`video.md`）、`scripts/record_video.js`（プレイ動画を撮るひな形）の 12 個です（2026-12-13、実験）。

自分で書き換えたファイルは残して「残しました（--force で上書き）」と出します。`--force` で上書きします。VS Code の「AI 用のスキルを置く」と同じです。

### g850 guide

スキルの本文（`SKILL.md` の頭を除いたもの）を出します。話題を付けると `references/` のその資料を出します。話題は `references/` のファイルから決まり、今は次の 10 個です（2026-12-13、実験）。

| 話題 | 中身 |
|---|---|
| `app` | アプリの作り方（メニュー、入力、一覧、ファイル、エラー） |
| `assembly` | g850asm の書き方、機械語の決まり、ROM のルーチン |
| `basic` | BASIC と、BASIC から機械語を呼ぶ形 |
| `c` | C で書く（本体の C と z88dk） |
| `emulator` | エミュレータのコマンドライン `pokecom-g850` で確かめる |
| `game` | ゲーム、`.lcd`、`.spr`、INCLUDE ファイル |
| `hardware` | メモリ、液晶、キー、音、ポート |
| `manual` | 使う人への説明書（TXT）と、本体の操作 |
| `testing` | `*.g850test.json` |
| `video` | プレイ動画（MP4）を撮る（`scripts/record_video.js` を使う） |

```text
> g850 guide xyz
ありません: xyz（app、assembly、basic、c、emulator、game、hardware、manual、testing、video）
```

本文の中の `references/…md` へのリンクは、`g850 guide 名前` に置き換えて出します（`src/cli/skill.ts`）。スキルを置いていないフォルダでも、AI はこれで同じ中身を読めます。`scripts/record_video.js` は `g850 guide` では出ないので、使うときは `g850 skill` でフォルダに写します。

### g850 setup

AI 用のスキルの**入口**を、ホームフォルダの `.claude/skills/pc-g850/SKILL.md`（Claude Code 用）と `.agents/skills/pc-g850/SKILL.md`（Codex 用）に置きます。入口は、スキルの名前と説明（いつ使うか）と、「作業の前に `npx -y pc-g850-tools@latest guide`（なければ `g850 guide`）を実行して読む」という指示だけのファイルです。本文はいつも `g850 guide` が出すので、どのフォルダでも最新のスキルが使えます（`src/cli/skill.ts` の `installStub`）。

| 場合 | 動き |
|---|---|
| 入口がない、前の入口がある | 書く（もう同じなら「既に置いてあります。」） |
| 別のスキル（入口でない `SKILL.md`）がある | 残して「残しました」と出す。`--force` で置き換え、古い `references/` と `scripts/` を消す |
| フォルダを書いた | 終了コード 2（フォルダに置くのは `g850 skill`） |

`--home フォルダ` でホームの代わりのフォルダを選べます（テストで使う）。`g850` を入れていない PC では、`npx -y pc-g850-tools@latest setup` で npm のパッケージを取って同じことをします。

### npm のパッケージ

npm の `pc-g850-tools` は、コマンド `g850` とスキル、INCLUDE ファイル、`g850dbg` だけを集めたパッケージです。`npm install -g pc-g850-tools` で入れると、VS Code なしで `g850` が使えます。版の番号は拡張と同じです。拡張のフォルダで `npm run package:npm` を打つと、同じものが `npm-dist/pc-g850-tools-0.1.3.tgz` にできます（[17.1](17_VSCODE_EXTENSION.md#171-ソースから入れる)）。作った tgz を空のフォルダに入れ、`g850 --version`、`g850 guide`、`g850 asm` が動くことを確かめました（2026-12-02、実験）。エミュレータを使う命令には、別にエミュレータのコアと ROM、.NET 10 のランタイムが要ります。

## 19.5 終了コードと JSON

| 終了コード | 意味 |
|---|---|
| 0 | できた |
| 1 | プログラムに間違いがある、テストが失敗した、`run` がエラーか暴走で終わった、`help` で見つからない言葉があった |
| 2 | 命令の書き方の間違い、ファイルがない、エミュレータや ROM が見つからない |

`--json` を付けると、標準出力には JSON だけを出します。エミュレータの起動の知らせなどは標準エラーに出ます。終了コード 2 のときも、`--json` があれば `{"error": "…"}` を出します（`src/cli/main.ts`）。

## 19.6 AI に書かせる

拡張には、AI アシスタント向けのスキル `pc-g850`（リポジトリの `skills/pc-g850/`。VSIX と npm のパッケージには写しが入る）が付いています。スキルには、BASIC か機械語かを先に利用者に聞くこと（BASIC で足りるかの表と、BASIC の速さの目安）、`g850 --help` を見てからコマンドを使うこと、書いたら必ずエミュレータで動かし、ルーチンごとに `*.g850test.json` を書いて確かめること、実機用のファイルと説明書（`名前_MANUAL.txt`）を作ること、頼まれたらプレイ動画を撮ること、間違えやすいこと（機械語は 0100h から置き `USER` で確保する、`CALL` は行の最後、BREAK が離されるまで待ってから `RET` など）が書いてあります。細かいことは 10 個の資料（[g850 guide](#g850-guide) の表）にあります。

| 使い方 | 手順 |
|---|---|
| 1 つのプロジェクトで | `g850 skill` か、フォルダの右クリック →「PC-G850」→「AI 用のスキルを置く」。Claude Code は `.claude/skills/pc-g850`、Codex は `.agents/skills/pc-g850` を読む |
| どのフォルダでも | `g850 setup` でホームに入口を置く。本文は `g850 guide` から読むので、拡張を新しくすればスキルも新しくなる |
| このリポジトリの中で | `skills/pc-g850/` がそのままある |
| スキルを置かずに | AI に「`g850 guide` を読んでから書いて」と頼む |

AI に渡す前に、人が `g850 check` を通しておきます。次は、スキルの「進め方」に、この章の命令とテストを当てはめた流れです。

1. `g850 new 名前 --kind …` でテンプレートから始める。
2. `g850 help 言葉` と `g850 guide assembly` などで、使う命令と ROM のルーチンを確かめる。
3. `g850 lint` で間違いを直す。
4. `g850 run … --png screens/名前.png` で動かし、画面とメモリを確かめる。
5. `*.g850test.json` を書いて `g850 test` を通す。
6. 確かめたことと、エミュレータだけで確かめたこと（実機は別）を報告する。

頼み方の例です。

```text
PC-G850 で、矢印キーで点を動かすプログラムを作ってください。
g850 guide を読み、g850 run で動かして PNG で画面を確かめ、
テストを書いて g850 test を通してから報告してください。
```

うまくいかないときは、`g850 check --json` の結果と、`g850 run … --json` の出力を AI に渡すと、どこで止まったかを読み取れます。

## まとめ

- `g850` は拡張の機能をターミナルから使う命令。エミュレータを使うものは Windows だけ。
- 最初に `g850 check`。エミュレータは `--emulator`、`G850_EMULATOR`、VS Code の利用者の設定、PATH、リポジトリの隣の順に探す。
- 終了コードは 0、1（間違い・失敗）、2（使い方・環境）。`--json` で機械が読める形にできる。
- AI には `g850 skill`、`g850 setup`、`g850 guide` のどれかでスキルを渡し、`g850 run` と `g850 test` で確かめさせる。

## 根拠の印

| 印 | 意味 |
|---|---|
| （実験） | この章の例を Windows 11 で打って確かめた |
| そのほか | 拡張の `src/cli/`、`bin/`、`skills/pc-g850/` を読んで確かめた |

## 次に読むもの

- [テスト](18_TESTS.md): `g850 test` のファイルの書き方
- [VS Code 拡張の使い方](17_VSCODE_EXTENSION.md)
- [Windows のコマンド](08_COMMAND_LINE_WINDOWS.md): `g850asm`、`g850dasm` の例
