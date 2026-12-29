# 7. C 言語

この章は PC-G850 に内蔵の C コンパイラの説明です。TEXT モードでソースを書き、C モードでコンパイルして実行するまでの手順、トレースとデバッグ、型と演算子、使えるライブラリ関数の一覧をまとめます。C 言語そのものの入門ではなく、パソコンの C との違いと、この機械に特有の点を中心に書きます。

[目次へ戻る](README.md)

## この章で分かること

- ソースの入力からコンパイル、実行までのキー操作
- トレース（1 行ずつの実行）と、変数の中身の見方
- 画面の出力をプリンタへ切り替える方法
- 型の大きさと範囲、名前の決まり、演算子、制御文
- ライブラリ関数の一覧（入出力、文字、文字列、メモリ、数学、ハードウェア、グラフィック、その他）
- 使えない機能、資料と実際の動きの違い、エラーメッセージ

## 7.0 はじめに

C の処理系はインタプリタではなくコンパイラです。ソースは TEXT モードのエディタに置き、C モードでコンパイルすると、実行用のコードがメモリに作られます。BASIC の `PEEK`、`POKE` より自由にメモリや I/O ポートを扱え、ポインタや構造体も使えます。

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart LR
  A["TEXT モードの<br>エディタで入力"] --> B["C モードで<br>コンパイル（C）"]
  B -- "エラー" --> A
  B -- "complete !" --> C["実行（G）<br>またはトレース（T）"]
  C -- "実行時エラー、<br>結果が違う" --> A
  C -- "うまく動いた" --> D["終わり"]
```

この章の（実験）は、手元の PC-G850V 系の ROM をエミュレータで動かして確かめた結果です。ユーザーガイドは PC-G850V / G850VS 向けで、PC-G850 / G850S との違いは確かめていません。

## 7.1 ソースの入力

`TEXT` を押してテキストエディタのメニューを出し、`E`（Edit）でエディタに入ります（ユーザーガイド p.73）。エディタの使い方は [TEXT モード](06_TEXT_MODE.md) にあります。

| 決まり | 内容 |
|---|---|
| 行番号 | BASIC と同じように、各行の先頭に行番号を付ける。行番号のあとにコロンは付けない |
| 行番号の役目 | 編集のためだけに使い、コンパイラは無視する。エラーや終了の行の表示には使われる |
| 大文字と小文字 | C のキーワードや関数名は小文字で書く |

電源を入れた直後は英大文字が入力される状態です。`CAPS` を押して小文字の入力に切り替えてから書きます。大文字のまま `INT I;` と書くと、コンパイル時に `(20) undefine: INT` のようなエラーになりました（実験）。

**例**: 1 から 10 までの和を表示するプログラムです。`¥` はこの機械の円記号で、パソコンの `\`（バックスラッシュ）に当たります。

```c
10 main(){
20 int i,s=0;
30 for(i=1;i<=10;i++) s+=i;
40 printf("s=%d¥n",s);
50 }
```

## 7.2 コンパイルと実行

`SHIFT` `TEXT`（キーの上に C と印字）で C モードのメニューが出ます。`2ndF` を押してから `TEXT` でも同じです（ユーザーガイド p.8、p.73）。

```
       *** C ***

 Compile Trace Go Stdout
```

メニューの項目は頭文字のキーで選びます。

| キー | 項目 | 働き |
|---|---|---|
| `C` | Compile | エディタのソースをコンパイルする |
| `T` | Trace | 1 行ずつ実行する（§7.3） |
| `G` | Go | コンパイルしてから実行する（`compiling` の後に実行が始まる。実験。[本体の C](../tools/32_BUILTIN_C.md) §32.4） |
| `S` | Stdout / Stdprn | 標準出力を画面とプリンタで切り替える（§7.4） |

`C` を押すとコンパイルが始まり、うまくいくと `complete !` と表示されます（実験。ユーザーガイドの画面は `complete!`）。エラーのときは `(行番号) メッセージ` の形で表示されるので、エディタに戻って直し、もう一度コンパイルします。`memory full` は、実行用のコードを作るメモリが足りないという意味です（ユーザーガイド p.74）。

`G` で実行すると、プログラムの出力のあとに `*EXIT (行番号)` が出ます。行番号はプログラムが終わった行です。`CLS` か `BREAK` でメニューに戻ります（ユーザーガイド p.74）。

§7.1 の例を実行した画面です（実験）。

```
s=55
*EXIT (50)
```

## 7.3 トレースとデバッグ

### 7.3.1 トレース

メニューで `T` を押すと、1 行ずつ実行するトレースモードになります（ユーザーガイド p.74）。これから実行する行が `?` 付きで表示され、`ENTER` を押すたびに 1 行ずつ進みます。実行した行は `?` が消えて残ります。

```
?10 main(){
```

### 7.3.2 一時停止（Break>）

トレース中に `BREAK` を押すと、`Break>` と表示されて一時停止します。実行中のプログラムが関数 `breakpt()` を呼んだときも、同じ状態で止まります。一時停止中は次のキーが使えます（ユーザーガイド p.75）。

| キー | 働き |
|---|---|
| `ENTER` または `C` | 一時停止をやめて続ける |
| `T` | トレースを続ける |
| `N` | トレースをやめ、ふつうの実行で最後まで続ける |
| `A` | 実行をやめて C のメニューに戻る |
| `D` | 変数を見るモードにする |

### 7.3.3 変数を見る

`D` を押すと変数名の入力待ちになります。変数名を入れて `ENTER` を押すと、型と値が 10 進と 16 進で表示されます。`BREAK` で `Break>` に戻ります（ユーザーガイド p.75）。

手元の ROM では、入力待ちの印はカタカナの `ﾍﾝｽｳ>`（変数）でした。ユーザーガイドの画面では `var>` です（実験）。

```
Break>D
ﾍﾝｽｳ>i
int : 3(0x0003)
ﾍﾝｽｳ>_
```

上の画面は、`int i=3;` のあとに `breakpt();` を置いたプログラムを `G` で実行し、止まったところで `D` `i` `ENTER` と押した結果です（実験）。`N` を押すと残りがふつうに実行されます。

### 7.3.4 状態の移り変わり

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
stateDiagram-v2
  Menu: C のメニュー
  Run: 実行
  Trace: トレース
  Break: 一時停止<br>Break>
  Var: 変数を見る<br>ﾍﾝｽｳ>
  Menu --> Run: G
  Menu --> Trace: T
  Run --> Break: BREAK<br>breakpt()
  Trace --> Break: BREAK
  Break --> Trace: T
  Break --> Run: N
  Break --> Menu: A
  Break --> Var: D
  Var --> Break: BREAK
  Run --> Menu: 終わり（exit、abort）<br>のあと CLS
```

## 7.4 プリンタへの出力

プリンタ CE-126P をつないで使える状態にし、メニューで `S` を押すと、メニューの表示が `Stdout` から `Stdprn` に変わり、標準出力がプリンタに向きます。もう一度 `S` を押すと画面に戻ります（ユーザーガイド p.75）。

| 名前 | 出力先 |
|---|---|
| `stdout` | 画面 |
| `stdprn` | プリンタ |

ユーザーガイドは、この切り替えの影響を受ける関数として `putc`、`fputc`、`fputs`、`fprintf` を挙げています。プログラムの中で `stdprn` を直接指定した出力は、メニューの設定にかかわらずプリンタに出ます（ユーザーガイド p.75）。

`SHIFT` `P↔NP`（印字のオンとオフ）で出力をプリンタに向けているあいだは、入力の関数は `getch` が `0xFF` を、ほかの入力関数が `EOF` を返します（ユーザーガイド p.85）。

## 7.5 型と名前

### 7.5.1 型の大きさと範囲

| 型 | 大きさ | 範囲 |
|---|---|---|
| `char` | 8 ビット | −128〜127 |
| `unsigned char` | 8 ビット | 0〜255 |
| `short`、`int` | 16 ビット | −32768〜32767 |
| `unsigned short`、`unsigned int` | 16 ビット | 0〜65535 |
| `long` | 32 ビット | −2147483648〜2147483647 |
| `unsigned long` | 32 ビット | 0〜4294967295 |
| `float` | 32 ビット | ±1 × 10⁻⁹⁹〜±9.999 × 10⁹⁹ |
| `double`、`long double` | 64 ビット | ±1 × 10⁻⁹⁹〜±9.999999999 × 10⁹⁹ |

範囲はユーザーガイド p.77 の表です。`sizeof` で確かめると、`char` 1、`short` 2、`int` 2、`long` 4、`float` 4、`double` 8、`long double` 8 バイトでした（実験）。

実数の精度は型でかなり違います（実験）。桁がきれいに 10 進で切れることと、指数が ±99 までであることから、BASIC と同じ 10 進の形で持っているとみられます（推測）。

| 式 | 表示 | 分かること |
|---|---|---|
| `float f=2.0/3;` を `%.8f` で表示 | `0.66660000` | `float` の有効数字は 4 桁。5 桁目以降は切り捨て |
| `float g=123456.0;` を `%f` で表示 | `123400.000000` | 整数部でも 4 桁まで |
| `double d=2.0/3;` を `%.14f` で表示 | `0.66666666670000` | `double` の有効数字は 10 桁 |

`float` は 4 桁しかないので、計算には `double` を使うのが安全です。整数のあふれは警告なしに折り返します。`int` の 32767 に 1 を足すと −32768、`char` に 200 を入れると −56 になりました（実験）。

### 7.5.2 名前の決まり

| 項目 | 決まり |
|---|---|
| 使える文字 | 英大文字、英小文字、数字。カナは使えない（ユーザーガイド p.77） |
| 先頭 | 英字で始める |
| 長さ | 31 文字まで。それより長い分は無視される |
| キーワード | キーワードと同じ名前は使えない |

ユーザーガイドは「特殊文字は使えない」と書いていますが、`_` を含む名前（`my_v`）は使えました（実験）。

### 7.5.3 キーワード

`auto` `break` `case` `char` `const` `continue` `default` `do` `double` `else` `enum` `extern` `float` `for` `goto` `if` `int` `long` `register` `return` `short` `signed` `sizeof` `static` `struct` `switch` `typedef` `union` `unsigned` `void` `volatile` `while`（ユーザーガイド p.79）

ただし `typedef` と `enum` は予約されているだけで、使うと `syntax error` になりました（§7.10）。

### 7.5.4 エスケープ文字

文字列の中では `¥` のあとに 1 文字を書いて、特別な文字を表します（ユーザーガイド p.79）。

| 書き方 | コード | 意味 |
|---|---|---|
| `¥b` | `08h` | 1 文字戻る |
| `¥n` | `0Ah` | 改行 |
| `¥r` | `0Dh` | 行の先頭へ |
| `¥t` | `09h` | タブ |
| `¥¥` | `5Ch` | `¥` そのもの |
| `¥'` | `27h` | `'` |
| `¥"` | `22h` | `"` |
| `¥?` | `3Fh` | `?` |
| `¥ddd` | | 8 進 3 桁で指定した文字 |
| `¥xhh` | | 16 進で指定した文字 |

ユーザーガイドの表では `¥'` のコードが `0x2C` になっていますが、`'` は `27h` です。

## 7.6 演算子

ふつうの C と同じです（ユーザーガイド p.78〜79）。

| 種類 | 演算子 |
|---|---|
| 比較 | `==` `!=` `<` `>` `<=` `>=` |
| 算術 | `+` `-` `*` `/` `%` |
| 代入 | `=` `+=` `-=` `*=` `/=` `%=` |
| 増減 | `++a` `a++` `--a` `a--` |
| 論理 | `&&` `\|\|` `!` |
| ビット | `&` `\|` `^` `~` |
| シフト | `<<` `>>` |

ユーザーガイドの論理演算の表は、`&&` と `||` の説明が同じ文になっています。`&&` は両方が 0 以外なら 1、`||` はどちらかが 0 以外なら 1 です。

関数の引数は右から順に評価されました。`static` の数を 1 ずつ増やして返す関数 `cnt()` で `printf("%d%d",cnt(),cnt())` とすると、`21` と表示されます（実験）。引数の中で副作用のある関数を並べるときは注意します。

## 7.7 制御文と記憶クラス

### 7.7.1 制御文

使える制御文は、ふつうの C と同じです（ユーザーガイド p.80〜82）。

| 文 | 形 |
|---|---|
| 複文 | `{ 文; 文; … }` |
| 条件 | `if (式) 文`、`if (式) 文 else 文`、`else if` の連続 |
| 多分岐 | `switch (式) { case 定数: … break; default: … }` |
| くり返し | `for (式1; 式2; 式3) 文`、`while (式) 文`、`do 文 while (式);` |
| 飛び越し | `goto ラベル;`、`continue;`、`break;`、`return 式;`、`return;` |

ユーザーガイド p.81 の `for` の形は、区切りが `,` になっていますが、ふつうの C と同じ `;` です。

### 7.7.2 記憶クラス

| クラス | 意味（ユーザーガイド p.82） |
|---|---|
| `auto` | 関数の中だけで使う一時的な変数 |
| `register` | よく使う変数。速くするためのもので、使い方は `auto` と同じ |
| `static` | プログラムの実行中ずっと値を保つ変数 |
| `extern` | ほかの関数（ファイル）の外で定義された変数 |

### 7.7.3 配列、構造体、共用体

配列は 8 次元まで使えます（ユーザーガイド p.82）。文字列の 2 次元配列は宣言と同時に初期化できます。構造体（`struct`）、`.` と `->`、共用体（`union`）、再帰呼び出し、関数へのポインタも使えました（実験）。

```c
10 struct pt {int x; int y;};
20 int fact(int n){return n<2?1:n*fact(n-1);}
30 main(){
40 struct pt a,*p;
50 p=&a; p->x=3; a.y=4;
60 printf("%d %d %d¥n",a.x,p->y,fact(7));
70 }
```

実行すると `3 4 5040` と表示されます（実験）。`int` を 2 つの `char` と重ねた共用体では、`0x4142` の下位バイト `42h` が先に並びました（リトルエンディアン）（実験）。

ユーザーガイド p.83 の構造体の例は `cout`、`cin` を使った C++ の文で、この機械では動きません。

## 7.8 プリプロセッサ

| 命令 | 働き（ユーザーガイド p.84） |
|---|---|
| `#include "file"` | ファイルの中身をその位置に入れる。標準のヘッダは不要 |
| `#define 名前 値` | 名前を値で置き換える |
| `#if` `#elif` `#else` `#endif` | 定数の式で、コンパイルする部分を選ぶ |
| `#ifdef 名前` … `#endif` | 名前が定義されていればコンパイルする |
| `#ifndef 名前` … `#endif` | 名前が定義されていなければコンパイルする |

`NULL`（0）、`EOF`（−1）、`FILE`（`int`）は初めから定義されています（ユーザーガイド p.85）。

`#define` で定数を決めることと、`#if` での選択は動きました。一方、引数付きのマクロ（ユーザーガイドの例の `#define SQR(x)((x)*(x))` の形）は、使った行で `undefine: x` のエラーになりました（実験）。§7.10 も見てください。

## 7.9 ライブラリ関数

### 7.9.1 ストリーム

| 名前 | 向き | 機器 |
|---|---|---|
| `stdin` | 入力 | キーボード |
| `stdout` | 出力 | 画面 |
| `stdprn` | 出力 | プリンタ |
| `stdaux` | 入出力 | 11 ピンのシリアル（半二重） |
| `stdaux1` | 入出力 | 11 ピンのシリアル（全二重） |

シリアルで受けるとき、行の区切りは `0Dh`、`0Ah`、`0Dh 0Ah` のどれでもよく、`0Dh 0Ah` は `0Ah` 1 つに変わります。ファイルの終わりは `1Ah` です。送るときは、`0Ah` が `0Dh 0Ah` に変わります（ユーザーガイド p.85）。通信の条件は TEXT モードの SIO の設定に従います（[TEXT モード](06_TEXT_MODE.md)）。

### 7.9.2 標準入出力

| 名前 | 書式 | 働き |
|---|---|---|
| `getc` | `int getc(FILE *stream);` | ストリームから 1 文字読む |
| `getchar` | `int getchar(void);` | `stdin` から 1 文字読む。キーボードからは `ENTER` を押すまで渡されない |
| `fgetc` | `int fgetc(FILE *stream);` | ストリームから 1 文字読む |
| `gets` | `char *gets(char *s);` | `stdin` から 1 行読む。改行は `¥0` に置き換わる |
| `fgets` | `char *fgets(char *s, int n, FILE *stream);` | 改行、ファイルの終わり、n−1 文字のどれかまで読み、最後に `¥0` を付ける |
| `scanf` | `int scanf(const char *format, …);` | `stdin` から書式どおりに読み、引数のアドレスに入れる |
| `fscanf` | `int fscanf(FILE *stream, const char *format, …);` | ストリームから書式どおりに読む |
| `sscanf` | `int sscanf(char *s, const char *format, …);` | 文字列から書式どおりに読む |
| `putc` | `int putc(int c, FILE *stream);` | ストリームに 1 文字書く |
| `putchar` | `int putchar(int c);` | `stdout` に 1 文字書く |
| `fputc` | `int fputc(int c, FILE *stream);` | ストリームに 1 文字書く |
| `puts` | `int puts(const char *s);` | `stdout` に文字列を書き、最後に改行する |
| `fputs` | `int fputs(const char *s, FILE *stream);` | ストリームに文字列を書く。改行は付けない |
| `printf` | `int printf(const char *format, …);` | `stdout` に書式どおりに書く |
| `fprintf` | `int fprintf(FILE *stream, const char *format, …);` | ストリームに書式どおりに書く |
| `sprintf` | `int sprintf(char *s, const char *format, …);` | 文字列に書式どおりに書く |
| `fflush` | `int fflush(FILE *stream);` | 出力のバッファを書き出す。入力のバッファは捨てる |
| `clearerr` | `void clearerr(FILE *stream);` | ストリームのファイルの終わりの状態を消す |

書式と働きはユーザーガイド p.85〜90 によります。ユーザーガイドは `fputs` の書式を引数 3 つで書いていますが、`fputs("ab",stdout)` の 2 つで動きました（実験）。`scanf("%d %d",&a,&b)` に `12 30` `ENTER` と入れると、2 つの値がそれぞれの変数に入りました（実験）。

`printf` の変換指定（ユーザーガイド p.89〜90）です。形は `%[フラグ][幅][.精度][l]文字` です。

| 文字 | 出力 |
|---|---|
| `%d`、`%i` | 符号付き 10 進 |
| `%u` | 符号なし 10 進 |
| `%o` | 符号なし 8 進 |
| `%x`、`%X` | 符号なし 16 進（小文字、大文字） |
| `%f` | 小数の形。精度の既定は 6 |
| `%e`、`%E` | 指数の形 |
| `%g`、`%G` | `%f` と `%e` の短いほう |
| `%c` | 1 文字 |
| `%s` | 文字列 |
| `%p` | ポインタ |

| フラグ | 働き |
|---|---|
| `-` | 左寄せ |
| `+` | 正の数にも符号を付ける |
| `#` | 8 進には `0`、16 進には `0x` を前に付ける |
| `0` | 幅の余りを 0 でうめる |

`l` を付けると `long` の引数になります（`%ld` など）。`printf("%x %o %5d|%-5d|",255,8,42,42)` は `ff 10    42|42   |`、`%e` で 123456.789 は `1.234568e+05` でした（実験）。

`scanf` の変換指定は `%d` `%i` `%o` `%u` `%x` `%f` `%e` `%g` `%c` `%s` `%p` です。`%*d` のように `*` を付けると、読むだけで代入しません。`l` を付けると `long` や `double` に入れます（ユーザーガイド p.87）。

### 7.9.3 文字の判定と変換

| 名前 | 書式 | 0 以外を返す条件 |
|---|---|---|
| `isalnum` | `int isalnum(int c);` | 英字か数字 |
| `isalpha` | `int isalpha(int c);` | 英字 |
| `iscntrl` | `int iscntrl(int c);` | 制御文字 |
| `isdigit` | `int isdigit(int c);` | 数字 |
| `isgraph` | `int isgraph(int c);` | 空白以外の表示できる文字 |
| `islower` | `int islower(int c);` | 英小文字 |
| `isprint` | `int isprint(int c);` | 空白を含む表示できる文字 |
| `ispunct` | `int ispunct(int c);` | 空白と英数字以外の表示できる文字 |
| `isspace` | `int isspace(int c);` | `09h`〜`0Dh`、`20h` |
| `isupper` | `int isupper(int c);` | 英大文字 |
| `isxdigit` | `int isxdigit(int c);` | 16 進の数字 |
| `tolower` | `int tolower(int c);` | 小文字に変えた文字を返す |
| `toupper` | `int toupper(int c);` | 大文字に変えた文字を返す |

（ユーザーガイド p.91）

### 7.9.4 文字列とメモリ

| 名前 | 書式 | 働き |
|---|---|---|
| `strcat` | `char *strcat(char *s1, const char *s2);` | s1 のうしろに s2 をつなぐ。s1 を返す |
| `strchr` | `char *strchr(const char *s, int c);` | s で最初に c が出る位置を返す。無ければ NULL |
| `strcmp` | `int strcmp(const char *s1, const char *s2);` | 比べて、s1 が小さければ負、等しければ 0、大きければ正 |
| `strcpy` | `char *strcpy(char *s1, const char *s2);` | s2 を s1 に写す。s1 を返す |
| `strlen` | `int strlen(const char *s);` | 長さ（`¥0` は数えない） |
| `calloc` | `void *calloc(unsigned n, unsigned size);` | size バイトの要素 n 個分の領域をとる。とれなければ NULL |
| `malloc` | `void *malloc(unsigned size);` | size バイトの領域をとる。とれなければ NULL |
| `free` | `void free(void *ptr);` | `calloc`、`malloc` でとった領域を返す |

（ユーザーガイド p.92〜93）

### 7.9.5 数学

| 名前 | 書式 | 働き |
|---|---|---|
| `abs` | `int abs(int x);` | 整数の絶対値 |
| `sin` `cos` `tan` | `double sin(double x);` など | 三角関数。角度の単位は `angle` で決める |
| `asin` `acos` `atan` | `double asin(double x);` など | 逆三角関数。`asin`、`acos` の x は −1〜1 |
| `sinh` `cosh` `tanh` | `double sinh(double x);` など | 双曲線関数 |
| `asinh` `acosh` `atanh` | `double asinh(double x);` など | 逆双曲線関数 |
| `exp` | `double exp(double x);` | e の x 乗 |
| `log` | `double log(double x);` | 自然対数 |
| `log10` | `double log10(double x);` | 常用対数 |
| `pow` | `double pow(double x, double y);` | x の y 乗 |
| `sqrt` | `double sqrt(double x);` | 平方根 |

（ユーザーガイド p.93〜95）

逆三角関数の値の範囲です（ユーザーガイド p.94）。

| 関数 | DEG | RAD | GRAD |
|---|---|---|---|
| `asin` | −90〜90 | −π/2〜π/2 | −100〜100 |
| `acos` | 0〜180 | 0〜π | 0〜200 |
| `atan` | −90〜90 | −π/2〜π/2 | −100〜100 |

ユーザーガイドの表では `atan` の GRAD が「−100〜200」ですが、ほかの列から見て −100〜100 の誤りと思われます（確かめていません）。

角度の単位は、起動したときは DEG でした。`sin(30.0)` は `0.500000`、`angle(1)` のあとの `sin(3.14159265/6)` も `0.500000` でした（実験）。

### 7.9.6 ハードウェア

| 名前 | 書式 | 働き |
|---|---|---|
| `miniget` | `int miniget(void);` | ミニ I/O を読む。ビット 2 が Xin、ビット 1 が Din、ビット 0 が ACK |
| `miniput` | `void miniput(char byte);` | ミニ I/O に書く。ビット 2 が Busy、ビット 1 が Dout、ビット 0 が Xout |
| `fopen` | `FILE *fopen(char *path, char *type);` | ストリームを開く（下の表）。失敗すると NULL |
| `fclose` | `int fclose(FILE *stream);` | ストリームを閉じる。成功で 0、失敗で EOF |
| `feof` | `int feof(FILE *stream);` | ファイルの終わりに来たかを調べる |
| `flof` | `unsigned long flof(FILE *stream);` | データファイルの残りのバイト数 |
| `pioget` | `int pioget(void);` | 8 ビットの PIO から 1 バイト読む |
| `pioput` | `void pioput(char byte);` | 8 ビットの PIO に 1 バイト書く |
| `pioset` | `void pioset(char byte);` | PIO の各ビットの向きを決める。1 が入力、0 が出力 |
| `inport` | `unsigned char inport(unsigned char port);` | I/O ポート（`20h`〜`3Fh`）から読む |
| `outport` | `void outport(unsigned char port, unsigned char byte);` | I/O ポート（`20h`〜`3Fh`）に書く |
| `peek` | `unsigned char peek(unsigned adr);` | メモリから 1 バイト読む |
| `poke` | `void poke(unsigned adr, unsigned char byte);` | メモリに 1 バイト書く |
| `call` | `unsigned call(unsigned adr, void *arg_HL);` | 機械語のサブルーチンを呼ぶ。arg_HL が HL レジスタに入り、戻ったときの HL が返る |

（ユーザーガイド p.95〜99）

`fopen` の path と type は、開く相手で変わります。

| 相手 | path | type |
|---|---|---|
| 11 ピンの 8 ビット PIO | `"pio"` | `"r+"` 入力、`"w+"` 出力、`"a+"` 入出力 |
| 11 ピンのシリアル | `"stdaux"`（半二重）、`"stdaux1"`（全二重） | `"r+"` 入力、`"w+"` 出力、`"a+"` 入出力 |
| データファイル | TEXT モードで作ったファイルの名前 | `"r"` 読む、`"w"` 書く、`"a"` 読み書き |

シリアルの出力を閉じると、TEXT モードの SIO の設定で決めたファイルの終わりの文字が送られます。データファイルを `"w"` か `"a"` で開いて閉じると、`1Ah` が書かれます（ユーザーガイド p.97〜98）。

`feof` の戻り値は、ユーザーガイドの中で食い違っています。p.97 では終わりなら −1、そうでなければ 0、p.98 では終わりなら 1、そうでなければ 0 です（確かめていません）。0 かどうかだけで判定すれば、どちらでも動きます。

ミニ I/O、PIO、シリアルの端子は [11 ピンの端子](14_11PIN.md) にあります。I/O ポートの番号と中身は [I/O ポート](../analysis/04_IO_PORTS.md) にあります。

### 7.9.7 グラフィック

BASIC のグラフィック命令と同じ働きです。座標は左上が (0, 0)、画面は 144 × 48 ドットです（ユーザーガイド p.99〜101）。

| 名前 | 書式 | 働き |
|---|---|---|
| `pset` | `int pset(int x, int y, int reverse);` | 点を打つ。reverse が 0 で点を打ち、1 で反転する |
| `preset` | `int preset(int x, int y);` | 点を消す |
| `point` | `int point(int x, int y);` | 点が付いていれば 1、消えていれば 0、画面の外なら −1 |
| `line` | `int line(int x, int y, int x2, int y2, int reverse, unsigned short mask, int rectangle);` | 線か四角を描く |
| `circle` | `int circle(int x, int y, int r, double start, double end, double ratio, int reverse, unsigned short fill);` | 円、円弧、だ円を描く |
| `paint` | `int paint(int x, int y, unsigned short kind);` | (x, y) から囲まれた範囲を模様でぬる |
| `gcursor` | `int gcursor(int x, int y);` | グラフィックカーソルを (x, y) に置く |
| `gprint` | `void gprint(char *image);` | ドットの模様を描く |

戻り値が `int` の関数は、成功で 0、エラーで −1 を返します。

| 引数 | 値 |
|---|---|
| `reverse` | 0 は点を打つ、1 は消す、2 は反転する（`line`、`circle`） |
| `rectangle` | 0 は線、1 は四角の枠、2 は中をぬった四角 |
| `mask` | 線の模様（16 ビット。`0xFFFF` で実線） |
| `fill`、`kind` | ぬる模様。BASIC の命令と同じ |

`mask`、`fill`、`kind` の値と模様の関係は [BASIC の命令](13_BASIC_COMMANDS.md) の `LINE`、`CIRCLE`、`PAINT` にあります。

**例**: 画面の外枠と円を描き、点の状態を調べます。

```c
10 main(){
20 clrscr();
30 line(0,0,143,47,0,0xffff,1);
40 circle(72,24,20,0,360,1,0,0);
50 gotoxy(4,2);
60 printf("%d %d %d",point(0,0),point(5,5),point(200,0));
70 getch();
80 }
```

外枠と円が描かれ、`1 0 -1` と表示されます。枠の上の (0, 0) は 1、何もない (5, 5) は 0、画面の外は −1 です（実験）。

### 7.9.8 その他

| 名前 | 書式 | 働き |
|---|---|---|
| `abort` | `void abort(void);` | プログラムを打ち切る。画面に `*ABORT (行番号)` と出る（メッセージの形は ROM） |
| `exit` | `void exit(int status);` | プログラムを正しく終える |
| `angle` | `void angle(unsigned n);` | 三角関数の角度の単位。0 が DEG、1 が RAD、2 が GRAD |
| `breakpt` | `void breakpt(void);` | 一時停止（`Break>`）にする（§7.3.2） |
| `clrscr` | `void clrscr(void);` | 画面を消す |
| `gotoxy` | `void gotoxy(unsigned x, unsigned y);` | 文字のカーソルを (x, y) に置く。左上が (0, 0) |
| `getch` | `int getch(void);` | キーが押されるのを待って、その文字を返す。`ENTER` は要らない |
| `kbhit` | `int kbhit(void);` | 待たずにキーを読む。押されていなければ 0 |

（ユーザーガイド p.101〜102）

### 7.9.9 ユーザーガイドに説明の無い関数

ROM の中の関数名の表には、上の関数に加えて `beep` と `hdcopy` がありました（ROM）。どちらもユーザーガイドには説明がありません。`beep(1)` や `beep()` は `prototype unmatch` になり、`beep(1,2,3)` のように引数 3 つならコンパイルでき、実行もできました（実験）。BASIC の `BEEP` と同じく回数、音の高さ、長さを指定するものと思われますが、引数の意味は確かめていません。`hdcopy()` も `prototype unmatch` になり、正しい引数は分かっていません。

## 7.10 使えない機能と注意

| 項目 | 内容 |
|---|---|
| `typedef` | キーワードにはあるが、`typedef int myint;` も `syntax error` になった（実験） |
| `enum` | キーワードにはあるが、`enum` の宣言は `syntax error` になった（実験） |
| 引数付きのマクロ | 使った行で `undefine: x` になった（実験） |
| `float` の精度 | 有効数字 4 桁（§7.5.1）（実験） |
| 引数の評価の順 | 右から左（§7.6）（実験） |
| 大文字のキーワード | 使えない。小文字で書く（実験） |
| ヘッダファイル | ふつうは要らない（ユーザーガイド p.84） |
| 実数の範囲 | 指数は ±99 まで（ユーザーガイド p.77）。パソコンの `double` よりずっと狭い |

引数付きのマクロは、ユーザーガイドでは使えることになっています。試したのは `#define sqr(x) ((x)*(x))`、`#define sqr(x)((x)*(x))`、`#define add(a,b) (a+b)` の 3 つで、どれも同じエラーでした。エミュレータは ROM のプログラムをそのまま動かしているので、実機でも同じになると考えられますが、実機では確かめていません。

## 7.11 エラーメッセージ

### 7.11.1 コンパイル時のエラー

コンパイル時のエラーは `(行番号) メッセージ` の形で出ます。ユーザーガイド p.102〜104 には 80 ほどのメッセージがあります。よく出るものをまとめます。

| メッセージ | 意味 |
|---|---|
| `syntax error` | 文法の誤り。`;` の付け忘れ、`typedef` などの使えない書き方 |
| `undefine: 名前` | 宣言されていない名前を使った（実験で確認。ユーザーガイドの表には無い） |
| `redeclaration: 名前` | 同じ名前を 2 度宣言した |
| `missing main` | `main()` が無い |
| `missing function: 名前` | 宣言されていない関数を呼んだ |
| `prototype unmatch` | 関数の呼び方が宣言と合わない（ユーザーガイドでは `prototype mismatch`） |
| `illegal operand of 演算子` | 演算子の相手の型が合わない |
| `illegal break`、`illegal continue` | ループや `switch` の外で `break`、`continue` を使った |
| `case not in switch`、`default not in switch` | `switch` の外に `case`、`default` がある（ユーザーガイドの表記は `case in not switch`） |
| `duplicate case`、`duplicate default` | `case` の値や `default` が重なっている |
| `duplicate label: 名前` | 同じラベルが 2 つある |
| `missing label` | `goto` の行き先のラベルが無い |
| `newline in string constant` | 文字列が行の途中で終わっていない |
| `illegal character` | 使えない文字がある |
| `division by 0` | 定数の式で 0 で割った |
| `float overflow`、`float underflow` | 実数の定数が範囲の外 |
| `zero or negative subscript` | 配列の要素の数が 0 以下 |
| `too many 〜`、`too long 〜`、`too complicated 〜` | 数、長さ、複雑さが限度を超えた |
| `memory full` | メモリが足りない |
| `unexpected EOF` | ソースが文の途中で終わっている |
| `if-less else` など | `#if` と `#else`、`#endif` などの組が合わない |
| `can't find include file` | `#include` のファイルが無い（ユーザーガイドでは `cannot find include file`） |

ROM の中のメッセージの文字には、ユーザーガイドと少し違うものがあります（ROM）。たとえば `#if` の入れ子の誤りは ROM では `if nestig error` というつづりです。

### 7.11.2 実行時のエラー

実行時のエラーは `*メッセージ (行番号)` の形で出ます。`int a=0;` のあとに `5/a` を計算すると、`*DIVISION BY 0 (30)` と出ました（実験）。

| メッセージ | 意味（ユーザーガイド p.104） |
|---|---|
| `NO MEMORY` | メモリが足りない |
| `BAD POINTER` | ポインタが使えない範囲を指している |
| `DIVISION BY 0` | 0 で割った |
| `UNKNOWN ERROR` | 誤ったポインタでプログラムの領域がこわれた |
| `BAD FUNCTION` | 関数を呼ぶポインタの値が誤っている |
| `BAD STREAM` | ストリームの指定が誤っている |
| `ARITHMETIC ERROR` | 実数の計算のエラー |
| `FRAME ERROR` | 関数の呼び出しの枠がこわれた |
| `I/O ERROR` | 開いていない入出力を使った |
| `I/O OPEN ERROR` | シリアルを重ねて開いた（ユーザーガイドの表記は `I / O ERROR OPEN`） |

正しく終わったときは `*EXIT (行番号)` と出ます（§7.2）。
