# 2. アセンブラ

この章はクロスアセンブラ `g850asm` の中身です。1 行の文字列が分解され、アドレスが決まり、Z80 の機械語になるまでを、実際のソースを追いながら説明します。アセンブラのいちばんの難しさは「まだアドレスの決まっていない名前を、どう扱うか」にあります。何度もパスを繰り返す理由と、どこでエラーにするかが分かれば、この章の半分は読み終わったことになります。使い方は [g850asm の使い方](../tools/01_ASSEMBLER.md) にあります。

[目次へ戻る](README.md)

## この章で分かること

- 3 つのソースファイル（`Expression.cs`、`InstructionEncoder.cs`、`Assembler.cs`）と CLI の役目
- 数、式、文字列とカナがどう読まれるか
- オペランドの種類と、プレフィックス（`CB` `DD` `ED` `FD`）の付け方
- 何回もパスを繰り返す理由と、緩いパスと厳密なパスの違い
- 疑似命令、`INCLUDE`、出力（BIN、Intel HEX、リスト、シンボル）
- 新しい命令や疑似命令を足す手順と、テストの足し方

## 2.1 ファイル

| ファイル | 中身 |
|---|---|
| `Core/Expression.cs` | 例外 `AssemblyException` と `ValueException`、式の計算 `Expression`、コメント・オペランド・文字列の切り出し `Syntax` |
| `Core/InstructionEncoder.cs` | 1 命令の符号化 `InstructionEncoder` |
| `Core/Assembler.cs` | 結果の型（`SourceLine`、`ListingLine`、`AssemblyResult`）、`AssemblerOptions`、行の解釈、`INCLUDE`、パス、疑似命令、出力の組み立て |
| `Core/BuiltinAssembler.cs` | 本体の内蔵アセンブラの書式（`--syntax builtin`）。書式の決め方 `BuiltinSyntax`、左から順の式 `BuiltinExpression`、行の読み方と 2 回のパス `BuiltinAssembler`（[2.12](#212-内蔵アセンブラの書式builtinassemblercs)） |
| `Cli/Program.cs` | オプション、出力ファイルの保存、`--help` |
| `tests/G850Assembler.Tests/Program.cs` | Core のテスト（[2.10](#210-テスト)） |

Core は CLI に依存しません。`new Assembler().AssembleFile(path, options)` か `AssembleText(text)` の結果 `AssemblyResult` から、`Origin`、`Binary`、`Symbols`、`Listing`、`InputFiles` を取れます。1 命令だけなら `Assembler.EncodeInstruction(mnemonic, operands, address)` です（逆アセンブラの照合が使う）。

### 目的と要件

| 要件 | 作りへの影響 |
|---|---|
| 後ろで定義した名前を `ORG` や `DS` にも使える | 決まった 2 パスではなく、配置が変わらなくなるまで繰り返す |
| 誤った機械語を黙って出さない | 最後に「厳密なパス」を 1 回通し、未定義、範囲外、分岐の距離をまとめて調べる |
| 逆アセンブラから使える | ライブラリにし、1 命令だけを符号化する入口を用意する |
| マクロや条件アセンブルは持たない | 文の数はソースの行数と同じ。行とアドレスの対応が単純になる |
| 命令の長さが値で変わらない | Z80 の命令の長さはオペランドの種類だけで決まる。`JP` と `JR` の選び直しもしない。だからパスがすぐに落ち着く |

### 主な型

| 型 | 持つもの | 使う場所 |
|---|---|---|
| `SourceLine(File, Number, Text)` | ファイルのフルパス、行番号（1 から）、元の文字 | エラーの位置、リスト |
| `Statement(Source, Label, Op, Args)` | ラベル（なければ null）、大文字にした命令、オペランドの配列 | パス（`Assembler` の中だけ） |
| `AssemblerOptions` | `Origin` `Fill` `SourceEncoding` `IncludeDirectories` `Defines` `Syntax` | CLI が作る |
| `ListingLine(Source, Address, Bytes)` | 1 文のアドレスとバイト列 | 出力、リスト |
| `AssemblyResult` | `Origin` `Binary` `Symbols` `Listing` `InputFiles` `Start` `StartError` `Syntax` `Warnings` | 呼び出し側。`IntelHex(startRecord)`、`ListingText()`、`SymbolText()`、`Blocks()` を持つ |

シンボルの表は大文字小文字を区別しません（`StringComparer.OrdinalIgnoreCase`）。`.sym` には、ソースに書いたとおりの綴りで出ます。

## 2.2 式（Expression.cs）

### 例外の 2 つの種類

| 例外 | 意味 | 緩いパスで |
|---|---|---|
| `AssemblyException` | ソースの誤り。どのパスでも誤り | そのまま止まる |
| `ValueException`（`AssemblyException` の仲間） | 値のせいで計算できない（0 で割る、64 ビットを超える、シフトの数が 0〜63 の外） | 0 として続ける。名前がそろえば直るかもしれないから |

### 文法

`Expression` は優先順位つきの再帰下降で、64 ビットの符号付き整数（`long`）で計算します。

```text
式   = 項 { 演算子 項 }          演算子の優先順位は下の表。同じ順位は左から
項   = ("+" | "-" | "~") 項
     | "(" 式 ")"
     | 文字定数 | 数 | "$" | "*" | 名前
     | 名前 "(" 式 ")"            関数 LOW、HIGH
```

| 優先順位 | 演算子 | 備考 |
|---|---|---|
| 6（高い） | `*` `/` `%` | `*` は 64 ビットを超えたら `ValueException`。`/` `%` は 0 で割ると `Division by zero` |
| 5 | `+` `-` | 64 ビットを超えたら `ValueException` |
| 4 | `<<` `>>` | 右は 0〜63。`>>` は符号を保つ |
| 3 | `&` | |
| 2 | `^` | |
| 1（低い） | `\|` | |

`Binary(minimum)` は項を 1 つ読み、優先順位が `minimum` 以上の演算子が続く間だけ取り込みます。右側は `Binary(優先順位 + 1)` なので、同じ順位は左結合になります。括弧の深さが 200 を超えると `Expression is nested too deeply` です（スタックを使い切らないため）。

| 関数 | 値 |
|---|---|
| `LOW(式)` | 下位 8 ビット |
| `HIGH(式)` | ビット 8〜15 |

### 数

`Primary` は、数字か `$` `&` で始まるものを数として読みます。`_` は区切りとして捨てます。

| 書き方 | 基数 | 見分け方 |
|---|---|---|
| `123` | 10 | 印がない |
| `$FF`、`&FF`、`&HFF`、`0xFF` | 16 | 先頭の印 |
| `0FFh`、`0FFH` | 16 | 末尾の `h`。`0b` より先に見るので `0B8h` は 16 進 |
| `0b101` | 2 | `h` がないときだけ |

`$` と `*` は「その行のアドレス」にもなります。`$` の次が 16 進の数字なら数、そうでなければアドレスです。

| 書き方 | 読み方 |
|---|---|
| `$` | 現在のアドレス |
| `$+2` | 現在のアドレス + 2 |
| `$A` | 0Ah |
| `FFh` | 名前 `FFh`（数字で始まらないので数ではない）。`0FFh` と書く |
| `2**3` | エラー。`2 * (現在のアドレス)` の後に `3` が残る |

### 文字列とカナ

`Syntax.Bytes` は、引用符で囲んだ文字列を PC-G850 のバイトの並びにします。`DB` の文字列と文字定数 `'A'` がこれを使います。

| ソースの文字 | バイト |
|---|---|
| 7 ビットの文字（00h〜7Fh） | そのまま |
| 半角カナ（U+FF61〜U+FF9F） | A1h〜DFh（U+FF61 が A1h） |
| `\n` `\r` `\t` `\0` `\\` `\'` `\"` | 0Ah、0Dh、09h、00h と文字 |
| `\xNN` | 16 進 2 桁のバイト（グラフィック文字などはこれで書く） |
| そのほか（全角の文字など） | `'あ' is not a character of the PC-G850 as it is; …` |

全角の文字を断るのは、文字コードの表が違う PC の文字を、本体で別の字に見えるバイトに黙って変えないためです。`INCLUDE` や `INCBIN` のファイル名は `Syntax.String` で読み、カナの変換をしません。

### コメントとオペランドの切り出し

| 関数 | 働き |
|---|---|
| `Syntax.StripComment` | 引用符の外の `;` から後ろを捨てる。閉じない引用符は `Unterminated string` |
| `Syntax.Split` | 括弧と引用符の外の `,` で分ける。括弧の対応が違えば `Unbalanced brackets`、空の項目は `Empty operand` |
| `Syntax.IsAfQuote` | `EX AF,AF'` の `'` を、文字列の始まりと見なさない |

`IsAfQuote` は Z80 だけの事情です。`AF'` の `'` を引用符と読むと、行の残りがすべて文字列になり、コメントも取れなくなります。`'` の直前が `AF` で、その前が名前の文字でないときだけ、引用符でないとみなします。

## 2.3 命令の符号化（InstructionEncoder.cs）

`InstructionEncoder(evaluate, pc, strict)` は 1 命令ごとに作り、`Encode(mnemonic, arguments)` でバイト列を返します。`evaluate` は式を計算する関数（パスが用意する）、`strict` は厳密なパスかどうかです。

### オペランドの種類

`Parse` はオペランドの文字列を `Operand(Kind, Text, Code, Prefix, Expr, HasDisplacement)` にします。この段では式を計算しません。

| `Kind` | 書き方 | `Code` | `Prefix` | `Expr` |
|---|---|---|---|---|
| `R8` | `B` `C` `D` `E` `H` `L` `A` | 0〜5、7 | 0 | − |
| `R8` | `IXH` `IXL` / `IYH` `IYL` | 4、5 | DDh / FDh | − |
| `M` | `(HL)` | 6 | 0 | − |
| `M` | `(IX)` `(IX+d)` `(IX-d)` / `(IY…)` | 6 | DDh / FDh | `+d`（ないときは `0`） |
| `RP` | `BC` `DE` `HL` `SP` | 0〜3 | 0 | − |
| `RP` | `IX` / `IY` | 2 | DDh / FDh | − |
| `AF`、`AFX` | `AF`、`AF'` | − | − | − |
| `I`、`R` | `I`、`R` | − | − | − |
| `Ind` | `(BC)` `(DE)` `(SP)` `(C)` | − | − | − |
| `Mem` | `(式)` | − | − | 括弧の中の式 |
| `Imm` | そのほか（先頭の `#` は捨てる） | − | − | 式 |

8 ビットのレジスタの番号（B=0 … L=5、(HL)=6、A=7）と 16 ビットの組の番号（BC=0、DE=1、HL=2、SP=3）は、Z80 の命令のビットにそのまま入る値です。`IX` と `IY` は「HL にプレフィックスを付けたもの」として扱います。

`(…)` がメモリか即値かは `Wrapped` が決めます。最初の `(` と最後の `)` が対になっているときだけメモリです。

| 書き方 | 種類 | 機械語（`LD A,…`） |
|---|---|---|
| `(3)` | `Mem` | `3A 03 00` |
| `(1+2)*3` | `Imm`（括弧が全体を囲んでいない） | `3E 09` |
| `#(3)` | `Imm` | `3E 03` |
| `(A)` | エラー `Invalid indirect register` | − |

### 命令の振り分け

`Encode` は命令の名前で処理を分けます。

| 命令 | 処理 |
|---|---|
| `NOP` `HALT` `DI` `EI` `EXX` `DAA` `CPL` `SCF` `CCF` `RLCA` など、`NEG` `RETN` `RETI` `RRD` `RLD`、ブロック転送 16 個 | `Fixed` の表を引くだけ（オペランドなし） |
| `ADD` `ADC` `SUB` `SBC` `AND` `XOR` `OR` `CP` | `Arithmetic` |
| `RLC` `RRC` `RL` `RR` `SLA` `SRA` `SLL`（`SL1`） `SRL` | `Rotate` → `BitOperation` |
| `BIT` `RES` `SET` | `BitOperation` |
| `LD` | `Load` |
| `PUSH` `POP` `EX` `INC` `DEC` `JP` `CALL` `JR` `DJNZ` `RET` `RST` `IM` `IN` `OUT` | `Encode` の中の `switch` |

### プレフィックス

| プレフィックス | 付くとき | 作る関数 |
|---|---|---|
| `CB` | 回転、シフト、`BIT` `RES` `SET` | `BitOperation` |
| `ED` | `Fixed` の表の 2 バイトの命令、`IN r,(C)`、`OUT (C),r`、`ADC/SBC HL,rr`、`LD (nn),rr`（HL 以外）、`IM`、`LD A,I` など | 各処理で直接 `Emit(0xed, …)` |
| `DD` / `FD` | オペランドに `IX` `IY`、その半分、`(IX+d)` `(IY+d)` があるとき | `Indexed(prefix, opcode, memory)` |
| `DD CB` / `FD CB` | `(IX+d)` への回転や `BIT` など | `BitOperation`。変位が操作コードの**前**に来る |

`Indexed` は「プレフィックス、操作コード、`(IX+d)` なら変位」の順に出します。2 つの 8 ビットのオペランドを持つ命令（`LD r,r'`、`ADD A,r` など）のプレフィックスは、`Prefix(a, b)` が決めます。Z80 に符号のない組はここで断ります。

| 組 | 結果 |
|---|---|
| メモリが 2 つ（`LD (HL),(HL)`） | `Two memory operands` |
| `(IX+d)` と `IXH` などの組 | `IXH/IXL/IYH/IYL cannot be used with …`（`(IX+d)` があると H と L は本当の H と L になるため） |
| `IXH` と `IYL` の組 | `Cannot mix halves of IX and IY` |
| `H` `L` と `IXH` などの組 | `Cannot mix H/L with halves of IX or IY`（同じ番号 4、5 を使うため） |
| `LD H,(IX+1)` | 正しい。`DD 66 01`（H は本当の H） |
| `LD IXH,IXL` | 正しい。`DD 65` |

### 値の検査（strict）

即値やアドレスは `Value(s, min, max, what)` で計算します。範囲の検査は `strict` のときだけです。緩いパスでは名前がまだ 0 のことがあり、そこで止めると前方参照が書けなくなるからです。

| 関数 | 範囲 | 出すもの |
|---|---|---|
| `Byte` | −128〜255 | 1 バイト |
| `Word` | −32768〜65535 | 2 バイト（下位が先） |
| `Displacement` | −128〜127 | 1 バイト |
| `Relative` | 行き先は 0〜FFFFh、距離は −128〜127 | 行き先 − (命令のアドレス + 2) を 16 ビットで折り返した値 |
| `BIT` などのビット番号 | 0〜7 | 操作コードに入れる |
| `IM` | 0〜2 | `ED 46` / `ED 56` / `ED 5E` |
| `RST` | 00h、08h … 38h | C7h + 値 |
| `OUT (C),n` | 0 だけ | `ED 71` |

`JR` は 64 KB を折り返します。FFFEh の `JR 0002h` は `18 02` です（テストにある）。

### 書き方の幅と、隠し命令

| 書き方 | 扱い |
|---|---|
| `SUB A,B`、`ADD B`、`CP A,n` | 同じ意味として受ける（`SUB B`、`ADD A,B`、`CP n`） |
| `EX AF,AF` | `EX AF,AF'` と同じ `08` |
| `SL1` | `SLL` と同じ |
| `IN F,(C)`、`IN (C)` | `ED 70` |
| `OUT (C),0` | `ED 71` |
| `RLC (IX+d),B` など 3 つ目のレジスタ | 結果を写す隠し命令。`DD CB d op`（op の下 3 ビットがレジスタ）。`BIT` には付けられない |
| `LD (nn),HL` | 短い `22 nn`。`ED 63 nn` は作らない |

`IsMnemonic` は命令の名前の一覧を返す関数ですが、この章を書いた時点ではどこからも呼ばれていません。

### 例

| ソース（1000h から） | バイト列 |
|---|---|
| `LD A,(IX-128)` | `DD 7E 80` |
| `SET 3,(IY-1)` | `FD CB FF DE` |
| `RLC (IX+5),B` | `DD CB 05 00` |
| `LD (1234h),BC` | `ED 43 34 12` |
| `LD (1234h),HL` | `22 34 12` |
| `JR $` | `18 FE` |
| `LD A,'A'` | `3E 41` |
| `DB "ｱ",'\x80'` | `B1 80` |
| `LD A,LOW(table+2*3) \| 1`（`table` = 2000h） | `3E 07` |

どれも `g850asm` のリストで確かめた値です（実験）。

## 2.4 行の解釈（Assembler.cs）

`Parse` は 1 行を `Statement` にします。式の中身はまだ見ません。

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  A["1 行"] --> B["StripComment<br>引用符の外の ; から後ろを捨てる"]
  B --> C{"名前 :"}
  C -- ある --> D["ラベルにして、残りを続ける"]
  C -- ない --> E{"名前 EQU 式<br>名前 = 式"}
  E -- はい --> F["EQU の文"]
  E -- いいえ --> G["最初の空白までが命令（大文字に）"]
  D --> G
  G --> H["先頭の . を取る（疑似命令だけ）"]
  H --> I["Split で , ごとに分ける"]
```

| 段 | 決まり |
|---|---|
| 名前 | `[A-Za-z_.][A-Za-z_0-9.]*`。予約語はない（レジスタと同じ名前のラベルも作れるが、オペランドではレジスタになる） |
| ラベル | `名前` の後に `:`。空白をはさんでもよい |
| 定数 | `名前 EQU 式`、`名前 .EQU 式`、`名前 = 式`。名前の後ろに空白が要る |
| 疑似命令 | `.ORG` のように `.` を付けてもよい |

### INCLUDE

`AssembleFile` は、ファイルを読みながら `INCLUDE` をその場で展開し、すべての文を 1 つの並びにします。パスより前の段です。

| 決まり | 内容 |
|---|---|
| 探す順 | `INCLUDE` を書いたファイルのフォルダ、`-I` のフォルダ（書いた順） |
| 区切り | `/` を区切りに使う OS では、`inc\defs.inc` の `\` を `/` に読み替える |
| 再帰 | 読んでいる途中のファイルをもう一度読むか、深さが 64 になると `Recursive INCLUDE` |
| ラベル | `INCLUDE` の行にラベルは書けない |
| `END` | 見つけた所で、読んでいるすべてのファイルの残りを読まない |
| 読んだファイル | `InputFiles` に覚える。CLI が「出力が入力を上書きしないか」に使う |

`AssembleText`（文字列から）は `INCLUDE` を扱えません（`INCLUDE requires AssembleFile`）。

## 2.5 パス

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  A["読み込み、INCLUDE の展開、行の解釈"] --> N["名前の重複を調べる"]
  N --> B["緩いパス<br>まだ無い名前は 0"]
  B --> C{"前のパスと<br>配置も名前の値も同じか"}
  C -- いいえ --> D{"64 回目か"}
  D -- いいえ --> B
  D -- はい --> E["did not converge"]
  C -- はい --> F["厳密なパス<br>未定義、範囲、分岐、ASSERT"]
  F --> G{"配置が同じか"}
  G -- いいえ --> H["layout changed<br>during final pass"]
  G -- はい --> I["1 枚のイメージにして、重なりを調べる"]
```

- パスの前に、ラベルの重複（`Duplicate symbol`）と、ラベルのない `EQU` を調べます。`-D` の名前も重複の相手になります。
- `ORG` や `DS` の式は後ろのラベルも参照できるので、アドレスは 1 回では決まりません。前のパスの結果を使って計算し、同じになるまで繰り返します。
- 「同じ」とは、すべての文の（アドレス、長さ）が一致し、シンボルの数と値もすべて一致することです。最初のパスは前のパスがないので、少なくとも緩いパス 2 回と厳密なパス 1 回を通ります。
- 緩いパスは最大 64 回、そのあと厳密なパスが 1 回です。

### 1 回のパスで持ち越すもの

| 変数 | 中身 | 役目 |
|---|---|---|
| `previous` | 前のパスの終わりのシンボル | まだ来ていない名前の値 |
| `symbols` | このパスで決まったシンボル | 先に見る |
| `previousLayout` | 前のパスの（アドレス、長さ）の並び | 収束の判定。厳密なパスの `EQU` の中の `$` |
| `layout` | このパスの（アドレス、長さ） | 次のパスへ |
| `binaryFiles` | `INCBIN` の中身 | 2 回目から読まない |

### 緩いパスと厳密なパスの違い

| 場面 | 緩いパス | 厳密なパス |
|---|---|---|
| まだ無い名前 | 0 | `Undefined symbol` |
| 名前の値 | このパスの値、なければ前のパスの値 | `ResolveFinal`。`EQU` は定義から計算し直し、ラベルは収束した値 |
| 疑似命令の範囲外（`ORG`、`DB` など） | 下限の値で続ける | `Value … outside …` |
| 命令の即値、変位、分岐の距離 | 調べない（下位のビットだけ出す） | `outside`、`Relative jump out of range` |
| `ValueException`（0 で割るなど） | 0 | エラー |
| `ASSERT` | 計算だけ | 0 ならエラー |
| 使えない命令の形、オペランドの数 | エラー | エラー |
| アドレスの上限 | 20000h まで許す（仮の配置が一時的にはみ出すことがある） | 10000h を超えたら `Output exceeds the 16-bit address space` |

使えない形はどのパスでもエラーです。長さが決まらないと先へ進めないからです。

### EQU の計算

厳密なパスでは、`EQU` を使われたときに定義から計算します（`ResolveFinal`）。`EQU` が別の `EQU` を使うときは、再帰ではなくスタックで順に計算します。長い鎖でも呼び出しのスタックを使い切らないためです。計算中の名前をもう一度求めたら `Cyclic EQU definition` です。

### 例: パスごとの値

```text
        ORG 0100h
start:  JR    next
        DS    size
next:   RET
size    EQU   3
```

| パス | `JR next` の行き先 | `size` | `DS` の長さ | `next` |
|---|---|---|---|---|
| 1（緩い） | 0（`next` はまだ無い。距離は調べない） | 0（まだ無い） | 0 | 0102h |
| 2（緩い） | 0102h（前のパス） | 3（前のパス） | 3 | 0105h |
| 3（緩い） | 0105h | 3 | 3 | 0105h。前のパスと同じ → 収束 |
| 4（厳密） | 0105h。距離 +3 | 3 | 3 | 0105h |

できる機械語は `18 03 00 00 00 C9` の 6 バイトです（実験）。

### 収束しない例

| ソース | 結果 |
|---|---|
| `a1 EQU a1+1` | 緩いパスのたびに 1 ずつ増え、64 回目でも同じにならない → `Assembly layout did not converge (cyclic EQU/ORG)`。どの行かは付かない |
| `a1 EQU a2`、`a2 EQU a1` | 緩いパスでは 0 のまま落ち着き、厳密なパスで `Cyclic EQU definition: a2` |

## 2.6 疑似命令

| 疑似命令 | 処理 | 検査（厳密なパス） |
|---|---|---|
| `ORG n` | アドレスを変える | 0000h〜FFFFh |
| `EQU` / `=` | 名前に値。アドレスは進まない | ラベルが要る。オペランドは 1 つ |
| `DB` `DEFB` `DEFM` `BYTE` | 1 バイトずつ。文字列も書ける | −128〜255 |
| `DW` `DEFW` `WORD` | 2 バイト（下位が先） | −32768〜65535。文字列は `Strings are only valid in DB` |
| `DS` `DEFS` `SPACE` `n[,fill]` | n バイトを埋める | n は 0〜10000h、fill は 0〜255。fill を省くと `--fill` の値 |
| `ALIGN n[,fill]` | アドレスが n の倍数になるまで埋める | n は 1〜10000h |
| `INCBIN "f"[,offset[,length]]` | ファイルの一部をそのまま | 64 KB まで。offset と長さがファイルの中 |
| `ASSERT 式` | 0 ならエラー | − |
| `END` | ここまで。オペランドは 0 か 1 個。厳密なパスで値（0000h〜FFFFh）を求めて `Start` に入れる。求められなければ `StartError` に理由を入れ、ここでは止めない | − |

`ORG` と同じ行のラベルは、`ORG` で変わる**前**のアドレスになります。ラベルは前の行か次の行に書きます。

## 2.7 出力

### 1 枚のイメージ（BIN）

すべての文のバイト列を、いちばん小さいアドレスから、いちばん大きい終わりまでの 1 枚に置きます。途中の空きは `--fill` の値です。同じアドレスに 2 回書くと `Overlapping output at XXXXh` です（値が同じでもエラー）。バイトを出す文がなければ空のイメージになります。

### Intel HEX

`AssemblyResult.Blocks()` が、出したバイトを「続いている塊」に分けます。`IntelHex()` は塊ごとに 16 バイトずつデータの記録（種類 00）を出し、最後に終わりの記録（種類 01）を付けます。

- `ORG` の間の空きは出しません。本体に読み込んだとき、空きのメモリは元の中身のままになります。
- アドレスは 16 ビットに収まるので、種類 02 や 04 の記録は出しません。
- `IntelHex(true)`（CLI の `--start-record`）で、`Start` があれば終わりの記録の前に開始番地の記録（種類 05、データ `00 00 上位 下位`）を出します。本体のモニタの `R` は 03 と 05 を `I/O DEVICE ERROR` で断るので（実験）、既定では出しません。エミュレータ（`src/shared/IntelHex.cs`）は 03 と 05 を実行する番地として読みます。
- 拡張の内蔵アセンブラ（`src/cli/output.ts` の `intelHex(result, startRecord)`）も同じ出力です。テスト「parity with g850asm」の「writes the same Intel HEX, with the start record of END address only when asked for」が、`--start-record` のあるなしで 2 つの HEX が 1 バイトも違わないこと、同じ場合に断ることを確かめます。

```text
:0101000000FE      0100h に 1 バイト（00h）
:0101100000EE      0110h に 1 バイト（00h）
:00000001FF        終わり
```

（`ORG $100`、`NOP`、`ORG $110`、`NOP` から。テストにある例）

### リストとシンボル表

| 出力 | 形 |
|---|---|
| リスト（`ListingText`） | 見出しの 1 行のあと、1 文ごとに「アドレス 4 桁、機械語（1 行 8 バイトまで）、`ファイル名(行): 元の行`」。バイトの多い文は 8 バイトごとに行を分ける |
| シンボル表（`SymbolText`） | 名前の順（大文字小文字を区別しない）に `名前 EQU $XXXX`。0〜FFFFh の外の値は 10 進。`-D` の名前も入る |

Intel HEX、リスト、シンボル表の改行は、動かした OS のもの（`Environment.NewLine`。Windows は CR LF、Linux と macOS は LF）です。

リストのソース欄はファイル名だけです（`Path.GetFileName`）。リストを公開しても、PC のフォルダ名が出ないようにするためです。

## 2.8 CLI（Cli/Program.cs）

| 段 | 処理 |
|---|---|
| オプション | `-o` `-f` `-l` `-s` `--org` `--fill` `--encoding` `--start-record` `--syntax` `-I` `-D` `-h` `--version`。知らないオプションはエラー。入力がなければ `--help` を出す（引数が 1 つもなければ終了コード 0） |
| 値の検査 | 形式は `bin` か `hex`、`--org` は 0000h〜FFFFh、`--fill` は 0〜255、`-D` の重複はエラー。`--start-record` は `-f hex` のときだけ。アセンブルのあと、`Start` がなければ `StartError` か「END に番地がない」で止める |
| 文字コード | `CodePagesEncodingProvider` を登録し、`shift_jis` なども読めるようにする。読み違いは例外にする（`DecoderFallback.ExceptionFallback`） |
| 出力先の検査 | 出力、リスト、シンボルが互いに違うこと、フォルダでないこと、入力のソースと違うこと |
| アセンブル | `AssembleFile` |
| 読んだファイルとの検査 | `INCLUDE`、`INCBIN` したファイルに書かないこと |
| 書き出し | すべての出力を `名前.GUID.tmp` に書いてから、まとめて名前を変える |

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  A["オプション"] --> B["出力先どうし、入力との重なりを検査"]
  B --> C["AssembleFile"]
  C --> D["INCLUDE、INCBIN したファイル<br>との重なりを検査"]
  D --> E["すべての出力を 名前.GUID.tmp に書く"]
  E --> F["まとめて名前を変える"]
```

書き出す前にすべての検査が済むので、エラーのときは前の出力が変わりません。パスの比較は、Windows と macOS では大文字小文字を区別せず、Linux では区別します。

### エラーの扱い

| 例外 | 意味 | 終了コード |
|---|---|---|
| `AssemblyException` | ソースやオプションの誤り。`ファイル(行): error: メッセージ` | 1 |
| `IOException`、`UnauthorizedAccessException` | 読み書きできない | 1 |
| `DecoderFallbackException` | 文字コードが違う（`--encoding` の間違い） | 1 |
| `ArgumentException` | `--encoding` の名前が違うなど | 1 |
| `OverflowException`、`DivideByZeroException` | 計算 | 1 |

`At` が位置を付けます。ファイル名はフルパスです（リストと違い、画面に出るだけなので）。`INCLUDE` 先の行の解釈のエラーには、`INCLUDE` を書いた行の位置も外側に付きます。パスの中のエラー（範囲外など）は、起きた行だけを示します。最初のエラーで止まります。

## 2.9 変更の手順

### 新しい命令の形を足す

1. `InstructionEncoder.cs` の該当する処理（`Load`、`Arithmetic`、`Encode` の `switch` など）に条件を足す。出す順は機械語の順（プレフィックス → 操作コード → 変位 → 即値）。`(IX+d)` があるときは `Indexed` を使う。
2. 範囲の検査は `Value` を通す（`strict` のときだけ調べる形を保つ）。
3. テストの golden vector（[2.10](#210-テスト)）に、ソースと期待するバイト列を足す。バイト列は [オペコード表](../analysis/15_Z80_OPCODES.md) かザイログの資料から起こし、プログラムの出力を写さない。
4. 受け付けてはいけない形を `Reject` に足す。
5. `Decoder.cs` にデコードを足し、逆アセンブラのテストを動かす（[3.9](03_DISASSEMBLER.md#39-変更の手順)）。足さないと、逆アセンブラはその機械語を `DB` にする。
6. [g850asm の使い方](../tools/01_ASSEMBLER.md) と [Z80 の命令](../analysis/14_Z80_INSTRUCTIONS.md) を合わせる。

### 疑似命令を足す

1. `Assembler.cs` の `Directives`（`.` 付きを受けるための表）と、パスの `switch` に足す。
2. 長さは「まだ無い名前を 0 としても」決まるように作る。値だけで判断する検査は `if (strict)` の中に置く。
3. オペランドの数は `RequireCount` で調べる。
4. テストに golden vector と `Reject` を足し、[疑似命令](../tools/01_ASSEMBLER.md#15-疑似命令) の表を合わせる。

### 演算子や関数を足す

1. 演算子は `Expression.Binary` の切り出し（2 文字の演算子は先に見る）、優先順位の表、計算の `switch` の 3 か所。
2. 関数は `Primary` の `LOW` `HIGH` の並び。
3. 値によって失敗するものは `ValueException` にする（緩いパスで止めないため）。
4. [式と演算子](../tools/01_ASSEMBLER.md#144-式と演算子) の表を合わせる。

### エラーメッセージを足す

`throw new AssemblyException("…")` と書きます。メッセージは英語です。値が決まらないと判断できないものは `strict` の中に置きます。テストの `Reject` に、メッセージの一部を期待値として足し、[エラーメッセージ](../tools/01_ASSEMBLER.md#18-エラーメッセージ) の表に足します。

## 2.10 テスト

`tests/G850Assembler.Tests/Program.cs` は、テストのライブラリを使わない小さなプログラムです。`Check` が 1 件ずつ数え、失敗すると例外で止まります。最後に `PASS: 990 checks` と出ます（2026-12-04 に `dotnet run --project Assembler/tests/G850Assembler.Tests -c Release` で確かめた。まとまりごとの件数は、まとまりの境目で数を出すようにしたテストの写しを動かして数えた）。

| 関数 | 働き |
|---|---|
| `Golden(source, hex, org)` | `ORG` を付けてアセンブルし、バイト列が `hex` と同じか |
| `Reject(source, message)` | `AssemblyException` になり、メッセージに `message` を含むか |
| `Check(condition, message)` | そのほかの確認 |

| まとまり | 件数 | 内容 |
|---|---|---|
| 基本の頁 | 252 | 00h〜FFh（`CB` `DD` `ED` `FD` を除く）。ザイログの表を 16 × 16 の文字列の表として書き下したもの |
| `ED` の頁 | 58 | 資料にある命令と、`IN F,(C)`、`OUT (C),0` |
| `CB` の頁 | 488 | 256 の全部、`(IX+5)` と `(IY-2)` の形、結果を写す隠し命令 |
| IX、IY と別の書き方 | 65 | `IXH` などの隠し命令、`SUB A,B` などの書き方、数の書き方、`LOW` `HIGH`、`JR` の 64 KB の折り返し |
| 疑似命令と出力 | 16 | `DB` `DW` `DS` `DEFM`、カナ、`EQU`、前方参照、`ALIGN`、空きの詰め方、Intel HEX、`END` の番地と開始番地のレコード（種類 05）、シンボル表、リスト、`ParseAddress` |
| エラー | 29 | 2 つのメモリ、H と IXL、変位、`JR` の距離、`RST`、`IM`、ビット番号、未定義、重複、64 KB、重なり、全角の文字など |
| 内蔵アセンブラの書式 | 82 | 本体で試したソースとバイト（行番号のあるものとないもの、左から順の式、ラベル、リストの行）、本体が断る書き方（[2.12](#212-内蔵アセンブラの書式builtinassemblercs)） |

命令の表を「ビットの計算から作らず、文字列で書き下す」のは、エンコーダと同じ計算でテストを作ると、同じ誤りが両方に入って見つからないからです。

### テストを足す

1. 当てはまるまとまりの近くに `Golden(…)` か `Reject(…)` の 1 行を足す。
2. `Assembler\build.cmd -TestOnly`（Linux、macOS は `sh Assembler/build.sh --test-only`）で動かす。
3. 失敗すると最初の 1 件で止まり、`expected … got …` が出る。
4. 命令を直したときは、`DisAssembler\build.cmd -TestOnly` も動かす（往復の確認が、アセンブラの変更で崩れることがあるため）。

## 2.11 気をつけること

- **緩いパスで例外を投げない。** 値だけが原因の検査は、必ず `strict` の中に置きます。そうしないと、後ろで定義した名前を使うソースがアセンブルできなくなります。
- **命令の長さを値で変えない。** 値で長さが変わると、パスが落ち着かなくなることがあります。Z80 の命令はもともと長さが種類だけで決まります。
- **`previousLayout` は文の番号で引きます。** パスの途中で文を足したり消したりすると、対応がずれます。
- **評価の順番。** `InstructionEncoder` は `Parse`（式を見ない）→ 各処理で `Value`（式を計算）の順です。
- **`AF'` の引用符。** コメントや区切りを扱う関数を足すときは、`Syntax.IsAfQuote` を通します。

## 2.12 内蔵アセンブラの書式（BuiltinAssembler.cs）

`AssemblerOptions.Syntax` が `Builtin`、または `Auto` で `BuiltinSyntax.Detect` が `Builtin` と決めたとき、`AssembleFile` と `AssembleText` は `BuiltinAssembler.Assemble` に回ります。本体の内蔵アセンブラと同じバイトを作ることが目的で、規則は PC-G850V の ROM で試して決めました（[ツール 33 章](../tools/33_BUILTIN_ASM.md) §33.8）。拡張の `src/asm/builtinSyntax.ts` が同じものの TypeScript 版です。

| 段 | 処理 |
|---|---|
| 書式の決め方 | `; syntax: builtin`（か `g850asm`）の注釈の行、なければ空でない全部の行が数字で始まるか |
| 行 | `BuiltinSyntax.Lines` が行番号を外す（全部の行にあるときだけ。1〜65279、増えていくこと）。行番号のすぐ後ろが空白でなければラベル |
| 1 回目のパス | ラベルにアドレスを付け、`EQU`、`ORG`、`DS` をそこまでに決まった名前で計算する。まだの名前は 0（本体と同じ。警告にする） |
| 2 回目のパス | `ORG`、`DS` を最後の値で計算し直し、命令と `DB`、`DW` のバイトを作る。ラベルは 1 回目のアドレスのまま |
| 式 | `BuiltinExpression`。`+ - * /` を左から、16 ビットで回す。`/` は `short` にして割る |
| 命令 | `InstructionEncoder(…, builtin: true)`。値と変位の範囲を調べず、`IXH` などを名前として読み、`SLL`、`IN (C)`、`EX AF,AF`、`ADD B`、`SUB A,B` などを本体と同じ所で断る |

エラーのメッセージは英語で、後ろに本体の文（`(the machine: FORMAT ERROR (3))`）を付けます。`Start` は最初のバイトです。CLI は、書式が `builtin` のときに `--org` と `-D` を断り、`Warnings` を標準エラーに出します。

テストは `tests/G850Assembler.Tests/Program.cs` の内蔵アセンブラのまとまり（本体で試したソースとバイト、断るもの）と、拡張の `parity.test.ts`（`g850asm --syntax builtin` と拡張の結果が同じ）、`builtinAsm.test.ts`（本体のアセンブラが書いたバイトと同じ）です。

## まとめ

| 覚えること | 内容 |
|---|---|
| 流れ | 行の解釈と `INCLUDE` → 緩いパスを収束まで → 厳密なパス → 1 枚のイメージ |
| エラー | 値の検査は厳密なパスだけ。形の検査はどのパスでも |
| プレフィックス | `(IX+d)` と IX の半分は `Indexed`、2 つのオペランドの組は `Prefix` で決める |
| 文字列 | 7 ビットと半角カナだけ。ほかは `\xNN` |
| 内蔵アセンブラの書式 | `BuiltinAssembler.cs` の 2 回のパス。本体と同じバイトを作り、本体と同じ所で断る |
| 変えたら | `Decoder.cs`、両方のテスト、ツールの本 |

## 次に読むもの

- [逆アセンブラ](03_DISASSEMBLER.md): 同じエンコーダで照合するしくみ
- [テスト、ビルド、配布](05_BUILD_TEST_RELEASE.md): テストの動かし方
- [g850asm の使い方](../tools/01_ASSEMBLER.md): 利用者から見た決まり
