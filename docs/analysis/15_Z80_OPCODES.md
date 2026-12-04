# 15. オペコード表

この章は、Z80 の機械語のバイトから命令を引くための表です。主ページ（プレフィックスのない 1 バイト目）、`CB`、`ED`、`DD`/`FD`、`DD CB`/`FD CB` の 5 つの表に、ニーモニックとステート数を並べました。逆アセンブルの結果を確かめるとき、メモリのダンプを手で読むとき、命令の速さを比べるときに使います。

表は手で書かず、このリポジトリの `g850dasm` とエミュレータの Z80 コアから機械的に作りました。後半では、オペコードのビットの並びから命令が決まる規則と、隠し命令の扱いを説明します。PC-G850 に限らない、Z80 の一般的な資料です。

[目次へ戻る](README.md)

## この章で分かること

- 16 × 16 の表で、1 バイト目（とプレフィックスの次のバイト）から命令とステート数を引く方法
- `CB`、`ED`、`DD`、`FD` の 4 つのプレフィックスで、表がどう切り替わるか
- `ED` の表で、決まっている所、何もしない所、別の符号の所
- `DD`/`FD` で `HL` が `IX`/`IY` に置き換わる規則と、効かないプレフィックス
- オペコードを x、y、z、p、q のビットに分けて命令を決める方法
- 隠し命令の一覧と、`g850asm` で書けるか、`g850dasm` がどう出すか

## 15.0 はじめに

Z80 の命令は 1〜4 バイトです。1 バイト目が `CB`、`DD`、`ED`、`FD` のどれかなら、それは **プレフィックス**（前置きのバイト）で、次のバイトを別の表で読みます。どの表で読むかは、次の図のように決まります。

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  A["1 バイト目を読む"] --> B{"CB、ED、DD、FD か"}
  B -->|"どれでもない"| M["主ページの表（§15.2）"]
  B -->|"CB"| C["次のバイトを CB の表で読む（§15.3）"]
  B -->|"ED"| E["次のバイトを ED の表で読む（§15.4）"]
  B -->|"DD、FD"| D{"次のバイトが CB か"}
  D -->|"CB でない"| X["DD の表で読む（§15.5）<br>HL が IX（FD なら IY）に変わる"]
  D -->|"CB"| Y["d を 1 バイト読み、その次を<br>DD CB の表で読む（§15.6）"]
```

| 形 | バイト数 | 例 |
|---|---|---|
| 主ページ | 1〜3 | `NOP`（`00`）、`LD A,n`（`3E n`）、`JP nn`（`C3 下 上`） |
| `CB` op | 2 | `RLC B`（`CB 00`） |
| `ED` op | 2〜4 | `NEG`（`ED 44`）、`LD (nn),BC`（`ED 43 下 上`） |
| `DD` op、`FD` op | 2〜4 | `INC IX`（`DD 23`）、`LD (IX+d),n`（`DD 36 d n`） |
| `DD CB` d op、`FD CB` d op | 4 | `BIT 0,(IX+d)`（`DD CB d 46`） |

16 ビットの値（`nn`）は、どの命令でも下位のバイトが先です。命令の機能、フラグの変わり方、書式は [Z80 の命令](14_Z80_INSTRUCTIONS.md) に、レジスタやフラグの基本は [Z80 の基礎](13_Z80_BASICS.md) にあります。

### この表の作り方

- **ニーモニック**: 1 つのオペコードを 8 バイトずつの枠に置いたファイル（オペランドは `34h`、`12h`）を作り、`g850dasm` に `--org 0 --no-labels` で読ませて、枠の先頭の行を取りました（g850dasm）。`g850dasm` は 1 命令ずつ `g850asm` でアセンブルし直して照合し、同じバイトにならないものは `DB` にします（[g850dasm](../../DisAssembler/README.md)）。この `DB` の行から、別の符号と、決まっていない命令を見分けています。
- **ステート数**: エミュレータの Z80 コア（`z80.c`）を PC で動かし、1 命令ずつ実行して数えました。条件分岐とブロック命令は、フラグとレジスタを 3 通りに変えて、成立と不成立の両方を測っています（エミュレータの Z80 コア）。
- `FD` の表と `FD CB` の表は、`DD` の表の `IX` を `IY` にしたものと、全部のマスでニーモニックもステート数も同じでした。そのため `DD` の側だけを載せます（g850dasm、エミュレータの Z80 コア）。

ステート数（T ステート）は、CPU のクロックの何回分かかるかの数です。PC-G850 のクロックは、実機の PC-G850VS で測ると約 8.03 MHz で、エミュレータは 8 MHz で動かしています（[CPU（Z80）](02_CPU.md) §2.2）。8 MHz なら 1 ステートは 0.125 µs です。

## 15.1 表の読み方

表の行は 1 バイト（プレフィックスの表では、プレフィックスの次のバイト）の上位 4 ビット、列は下位 4 ビットです。たとえば `3Eh` は `3x` の行、`xE` の列で、`LD A,n`、7 ステートです。

マスの 1 行目がニーモニック、2 行目がステート数です。

| 書き方 | 意味 |
|---|---|
| `n` | 1 バイトの値（命令の後ろに付く） |
| `nn` | 2 バイトの値（下位が先） |
| `d` | `IX`、`IY` に足す符号付きの 1 バイト（−128〜127） |
| `e` | `JR`、`DJNZ` の飛び先。機械語では次の命令からの符号付きの差（−128〜127）を 1 バイトで持つ |
| `12/7` | 条件が成り立ったとき 12、成り立たないとき 7。`DJNZ` は飛ぶとき、ブロック命令は繰り返すときが前 |
| † | 隠し命令。ユーザーガイド付録 L などの命令表にないが、`g850asm` で書け、`g850dasm` もこの名前で出す（§15.8） |
| ‡ | 別の符号。働きはほかのマスの命令と同じ。`g850asm` は別の（ふつうの）符号を作るので、この符号は書けない。`g850dasm` は `DB` にして、注記に命令を書く |
| — | 決まった命令がない（`ED` の表）、またはプレフィックスが効かない（`DD` の表） |

ステート数は、エミュレータの Z80 コアで測った値です。ユーザーガイド付録 L（p.291〜303）にも命令ごとの時間が載っていますが、書き違いがあります（[CPU（Z80）](02_CPU.md) §2.6）。この章の値と付録 L が違う所で気付いたものは §15.9 に書きました。

**例: バイト列を読む。** `DD 36 05 41` は、`DD` がプレフィックス、`36h` が `DD` の表で `LD (IX+d),n`、`05` が d、`41h` が n なので、`LD (IX+5),41h` です。19 ステート、4 バイトです。`ED B0` は `ED` の表の `Bx` 行 `x0` 列で `LDIR` です。

## 15.2 主ページ（00h〜FFh）

プレフィックスのない 1 バイト目の表です。`CBh`、`DDh`、`EDh`、`FDh` のマスはプレフィックスで、それぞれの表へ移ります。

| | x0 | x1 | x2 | x3 | x4 | x5 | x6 | x7 | x8 | x9 | xA | xB | xC | xD | xE | xF |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **0x** | NOP<br>4 | LD BC,nn<br>10 | LD (BC),A<br>7 | INC BC<br>6 | INC B<br>4 | DEC B<br>4 | LD B,n<br>7 | RLCA<br>4 | EX AF,AF'<br>4 | ADD HL,BC<br>11 | LD A,(BC)<br>7 | DEC BC<br>6 | INC C<br>4 | DEC C<br>4 | LD C,n<br>7 | RRCA<br>4 |
| **1x** | DJNZ e<br>13/8 | LD DE,nn<br>10 | LD (DE),A<br>7 | INC DE<br>6 | INC D<br>4 | DEC D<br>4 | LD D,n<br>7 | RLA<br>4 | JR e<br>12 | ADD HL,DE<br>11 | LD A,(DE)<br>7 | DEC DE<br>6 | INC E<br>4 | DEC E<br>4 | LD E,n<br>7 | RRA<br>4 |
| **2x** | JR NZ,e<br>12/7 | LD HL,nn<br>10 | LD (nn),HL<br>16 | INC HL<br>6 | INC H<br>4 | DEC H<br>4 | LD H,n<br>7 | DAA<br>4 | JR Z,e<br>12/7 | ADD HL,HL<br>11 | LD HL,(nn)<br>16 | DEC HL<br>6 | INC L<br>4 | DEC L<br>4 | LD L,n<br>7 | CPL<br>4 |
| **3x** | JR NC,e<br>12/7 | LD SP,nn<br>10 | LD (nn),A<br>13 | INC SP<br>6 | INC (HL)<br>11 | DEC (HL)<br>11 | LD (HL),n<br>10 | SCF<br>4 | JR C,e<br>12/7 | ADD HL,SP<br>11 | LD A,(nn)<br>13 | DEC SP<br>6 | INC A<br>4 | DEC A<br>4 | LD A,n<br>7 | CCF<br>4 |
| **4x** | LD B,B<br>4 | LD B,C<br>4 | LD B,D<br>4 | LD B,E<br>4 | LD B,H<br>4 | LD B,L<br>4 | LD B,(HL)<br>7 | LD B,A<br>4 | LD C,B<br>4 | LD C,C<br>4 | LD C,D<br>4 | LD C,E<br>4 | LD C,H<br>4 | LD C,L<br>4 | LD C,(HL)<br>7 | LD C,A<br>4 |
| **5x** | LD D,B<br>4 | LD D,C<br>4 | LD D,D<br>4 | LD D,E<br>4 | LD D,H<br>4 | LD D,L<br>4 | LD D,(HL)<br>7 | LD D,A<br>4 | LD E,B<br>4 | LD E,C<br>4 | LD E,D<br>4 | LD E,E<br>4 | LD E,H<br>4 | LD E,L<br>4 | LD E,(HL)<br>7 | LD E,A<br>4 |
| **6x** | LD H,B<br>4 | LD H,C<br>4 | LD H,D<br>4 | LD H,E<br>4 | LD H,H<br>4 | LD H,L<br>4 | LD H,(HL)<br>7 | LD H,A<br>4 | LD L,B<br>4 | LD L,C<br>4 | LD L,D<br>4 | LD L,E<br>4 | LD L,H<br>4 | LD L,L<br>4 | LD L,(HL)<br>7 | LD L,A<br>4 |
| **7x** | LD (HL),B<br>7 | LD (HL),C<br>7 | LD (HL),D<br>7 | LD (HL),E<br>7 | LD (HL),H<br>7 | LD (HL),L<br>7 | HALT<br>4 | LD (HL),A<br>7 | LD A,B<br>4 | LD A,C<br>4 | LD A,D<br>4 | LD A,E<br>4 | LD A,H<br>4 | LD A,L<br>4 | LD A,(HL)<br>7 | LD A,A<br>4 |
| **8x** | ADD A,B<br>4 | ADD A,C<br>4 | ADD A,D<br>4 | ADD A,E<br>4 | ADD A,H<br>4 | ADD A,L<br>4 | ADD A,(HL)<br>7 | ADD A,A<br>4 | ADC A,B<br>4 | ADC A,C<br>4 | ADC A,D<br>4 | ADC A,E<br>4 | ADC A,H<br>4 | ADC A,L<br>4 | ADC A,(HL)<br>7 | ADC A,A<br>4 |
| **9x** | SUB B<br>4 | SUB C<br>4 | SUB D<br>4 | SUB E<br>4 | SUB H<br>4 | SUB L<br>4 | SUB (HL)<br>7 | SUB A<br>4 | SBC A,B<br>4 | SBC A,C<br>4 | SBC A,D<br>4 | SBC A,E<br>4 | SBC A,H<br>4 | SBC A,L<br>4 | SBC A,(HL)<br>7 | SBC A,A<br>4 |
| **Ax** | AND B<br>4 | AND C<br>4 | AND D<br>4 | AND E<br>4 | AND H<br>4 | AND L<br>4 | AND (HL)<br>7 | AND A<br>4 | XOR B<br>4 | XOR C<br>4 | XOR D<br>4 | XOR E<br>4 | XOR H<br>4 | XOR L<br>4 | XOR (HL)<br>7 | XOR A<br>4 |
| **Bx** | OR B<br>4 | OR C<br>4 | OR D<br>4 | OR E<br>4 | OR H<br>4 | OR L<br>4 | OR (HL)<br>7 | OR A<br>4 | CP B<br>4 | CP C<br>4 | CP D<br>4 | CP E<br>4 | CP H<br>4 | CP L<br>4 | CP (HL)<br>7 | CP A<br>4 |
| **Cx** | RET NZ<br>11/5 | POP BC<br>10 | JP NZ,nn<br>10 | JP nn<br>10 | CALL NZ,nn<br>17/10 | PUSH BC<br>11 | ADD A,n<br>7 | RST 00h<br>11 | RET Z<br>11/5 | RET<br>10 | JP Z,nn<br>10 | CB<br>（CB 表） | CALL Z,nn<br>17/10 | CALL nn<br>17 | ADC A,n<br>7 | RST 08h<br>11 |
| **Dx** | RET NC<br>11/5 | POP DE<br>10 | JP NC,nn<br>10 | OUT (n),A<br>11 | CALL NC,nn<br>17/10 | PUSH DE<br>11 | SUB n<br>7 | RST 10h<br>11 | RET C<br>11/5 | EXX<br>4 | JP C,nn<br>10 | IN A,(n)<br>11 | CALL C,nn<br>17/10 | DD<br>（IX） | SBC A,n<br>7 | RST 18h<br>11 |
| **Ex** | RET PO<br>11/5 | POP HL<br>10 | JP PO,nn<br>10 | EX (SP),HL<br>19 | CALL PO,nn<br>17/10 | PUSH HL<br>11 | AND n<br>7 | RST 20h<br>11 | RET PE<br>11/5 | JP (HL)<br>4 | JP PE,nn<br>10 | EX DE,HL<br>4 | CALL PE,nn<br>17/10 | ED<br>（ED 表） | XOR n<br>7 | RST 28h<br>11 |
| **Fx** | RET P<br>11/5 | POP AF<br>10 | JP P,nn<br>10 | DI<br>4 | CALL P,nn<br>17/10 | PUSH AF<br>11 | OR n<br>7 | RST 30h<br>11 | RET M<br>11/5 | LD SP,HL<br>6 | JP M,nn<br>10 | EI<br>4 | CALL M,nn<br>17/10 | FD<br>（IY） | CP n<br>7 | RST 38h<br>11 |

- `40h`〜`7Fh` は `LD r,r'` の 8 × 8 のかたまりです。`(HL)` 同士にあたる `76h` だけが `HALT` です。
- `80h`〜`BFh` は 8 つの演算（`ADD`、`ADC`、`SUB`、`SBC`、`AND`、`XOR`、`OR`、`CP`）× 8 つのレジスタです。`C6h`、`CEh`、… の `xx6`、`xxE` の列は、同じ演算の即値の形です。
- `(HL)` を使う形は、レジスタの形より 3 ステート多く（4 → 7）、`INC (HL)` などメモリを書き換える形は 11 ステートです。
- 主ページに、決まっていないバイトはありません（256 のうち 252 が命令、4 つがプレフィックス）。

## 15.3 CB ページ

`CB` に続く 1 バイトの表です。どれも 2 バイトの命令です。

| | x0 | x1 | x2 | x3 | x4 | x5 | x6 | x7 | x8 | x9 | xA | xB | xC | xD | xE | xF |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **0x** | RLC B<br>8 | RLC C<br>8 | RLC D<br>8 | RLC E<br>8 | RLC H<br>8 | RLC L<br>8 | RLC (HL)<br>15 | RLC A<br>8 | RRC B<br>8 | RRC C<br>8 | RRC D<br>8 | RRC E<br>8 | RRC H<br>8 | RRC L<br>8 | RRC (HL)<br>15 | RRC A<br>8 |
| **1x** | RL B<br>8 | RL C<br>8 | RL D<br>8 | RL E<br>8 | RL H<br>8 | RL L<br>8 | RL (HL)<br>15 | RL A<br>8 | RR B<br>8 | RR C<br>8 | RR D<br>8 | RR E<br>8 | RR H<br>8 | RR L<br>8 | RR (HL)<br>15 | RR A<br>8 |
| **2x** | SLA B<br>8 | SLA C<br>8 | SLA D<br>8 | SLA E<br>8 | SLA H<br>8 | SLA L<br>8 | SLA (HL)<br>15 | SLA A<br>8 | SRA B<br>8 | SRA C<br>8 | SRA D<br>8 | SRA E<br>8 | SRA H<br>8 | SRA L<br>8 | SRA (HL)<br>15 | SRA A<br>8 |
| **3x** | SLL B†<br>8 | SLL C†<br>8 | SLL D†<br>8 | SLL E†<br>8 | SLL H†<br>8 | SLL L†<br>8 | SLL (HL)†<br>15 | SLL A†<br>8 | SRL B<br>8 | SRL C<br>8 | SRL D<br>8 | SRL E<br>8 | SRL H<br>8 | SRL L<br>8 | SRL (HL)<br>15 | SRL A<br>8 |
| **4x** | BIT 0,B<br>8 | BIT 0,C<br>8 | BIT 0,D<br>8 | BIT 0,E<br>8 | BIT 0,H<br>8 | BIT 0,L<br>8 | BIT 0,(HL)<br>12 | BIT 0,A<br>8 | BIT 1,B<br>8 | BIT 1,C<br>8 | BIT 1,D<br>8 | BIT 1,E<br>8 | BIT 1,H<br>8 | BIT 1,L<br>8 | BIT 1,(HL)<br>12 | BIT 1,A<br>8 |
| **5x** | BIT 2,B<br>8 | BIT 2,C<br>8 | BIT 2,D<br>8 | BIT 2,E<br>8 | BIT 2,H<br>8 | BIT 2,L<br>8 | BIT 2,(HL)<br>12 | BIT 2,A<br>8 | BIT 3,B<br>8 | BIT 3,C<br>8 | BIT 3,D<br>8 | BIT 3,E<br>8 | BIT 3,H<br>8 | BIT 3,L<br>8 | BIT 3,(HL)<br>12 | BIT 3,A<br>8 |
| **6x** | BIT 4,B<br>8 | BIT 4,C<br>8 | BIT 4,D<br>8 | BIT 4,E<br>8 | BIT 4,H<br>8 | BIT 4,L<br>8 | BIT 4,(HL)<br>12 | BIT 4,A<br>8 | BIT 5,B<br>8 | BIT 5,C<br>8 | BIT 5,D<br>8 | BIT 5,E<br>8 | BIT 5,H<br>8 | BIT 5,L<br>8 | BIT 5,(HL)<br>12 | BIT 5,A<br>8 |
| **7x** | BIT 6,B<br>8 | BIT 6,C<br>8 | BIT 6,D<br>8 | BIT 6,E<br>8 | BIT 6,H<br>8 | BIT 6,L<br>8 | BIT 6,(HL)<br>12 | BIT 6,A<br>8 | BIT 7,B<br>8 | BIT 7,C<br>8 | BIT 7,D<br>8 | BIT 7,E<br>8 | BIT 7,H<br>8 | BIT 7,L<br>8 | BIT 7,(HL)<br>12 | BIT 7,A<br>8 |
| **8x** | RES 0,B<br>8 | RES 0,C<br>8 | RES 0,D<br>8 | RES 0,E<br>8 | RES 0,H<br>8 | RES 0,L<br>8 | RES 0,(HL)<br>15 | RES 0,A<br>8 | RES 1,B<br>8 | RES 1,C<br>8 | RES 1,D<br>8 | RES 1,E<br>8 | RES 1,H<br>8 | RES 1,L<br>8 | RES 1,(HL)<br>15 | RES 1,A<br>8 |
| **9x** | RES 2,B<br>8 | RES 2,C<br>8 | RES 2,D<br>8 | RES 2,E<br>8 | RES 2,H<br>8 | RES 2,L<br>8 | RES 2,(HL)<br>15 | RES 2,A<br>8 | RES 3,B<br>8 | RES 3,C<br>8 | RES 3,D<br>8 | RES 3,E<br>8 | RES 3,H<br>8 | RES 3,L<br>8 | RES 3,(HL)<br>15 | RES 3,A<br>8 |
| **Ax** | RES 4,B<br>8 | RES 4,C<br>8 | RES 4,D<br>8 | RES 4,E<br>8 | RES 4,H<br>8 | RES 4,L<br>8 | RES 4,(HL)<br>15 | RES 4,A<br>8 | RES 5,B<br>8 | RES 5,C<br>8 | RES 5,D<br>8 | RES 5,E<br>8 | RES 5,H<br>8 | RES 5,L<br>8 | RES 5,(HL)<br>15 | RES 5,A<br>8 |
| **Bx** | RES 6,B<br>8 | RES 6,C<br>8 | RES 6,D<br>8 | RES 6,E<br>8 | RES 6,H<br>8 | RES 6,L<br>8 | RES 6,(HL)<br>15 | RES 6,A<br>8 | RES 7,B<br>8 | RES 7,C<br>8 | RES 7,D<br>8 | RES 7,E<br>8 | RES 7,H<br>8 | RES 7,L<br>8 | RES 7,(HL)<br>15 | RES 7,A<br>8 |
| **Cx** | SET 0,B<br>8 | SET 0,C<br>8 | SET 0,D<br>8 | SET 0,E<br>8 | SET 0,H<br>8 | SET 0,L<br>8 | SET 0,(HL)<br>15 | SET 0,A<br>8 | SET 1,B<br>8 | SET 1,C<br>8 | SET 1,D<br>8 | SET 1,E<br>8 | SET 1,H<br>8 | SET 1,L<br>8 | SET 1,(HL)<br>15 | SET 1,A<br>8 |
| **Dx** | SET 2,B<br>8 | SET 2,C<br>8 | SET 2,D<br>8 | SET 2,E<br>8 | SET 2,H<br>8 | SET 2,L<br>8 | SET 2,(HL)<br>15 | SET 2,A<br>8 | SET 3,B<br>8 | SET 3,C<br>8 | SET 3,D<br>8 | SET 3,E<br>8 | SET 3,H<br>8 | SET 3,L<br>8 | SET 3,(HL)<br>15 | SET 3,A<br>8 |
| **Ex** | SET 4,B<br>8 | SET 4,C<br>8 | SET 4,D<br>8 | SET 4,E<br>8 | SET 4,H<br>8 | SET 4,L<br>8 | SET 4,(HL)<br>15 | SET 4,A<br>8 | SET 5,B<br>8 | SET 5,C<br>8 | SET 5,D<br>8 | SET 5,E<br>8 | SET 5,H<br>8 | SET 5,L<br>8 | SET 5,(HL)<br>15 | SET 5,A<br>8 |
| **Fx** | SET 6,B<br>8 | SET 6,C<br>8 | SET 6,D<br>8 | SET 6,E<br>8 | SET 6,H<br>8 | SET 6,L<br>8 | SET 6,(HL)<br>15 | SET 6,A<br>8 | SET 7,B<br>8 | SET 7,C<br>8 | SET 7,D<br>8 | SET 7,E<br>8 | SET 7,H<br>8 | SET 7,L<br>8 | SET 7,(HL)<br>15 | SET 7,A<br>8 |

- `00h`〜`3Fh` が回転とシフト、`40h`〜`7Fh` が `BIT`、`80h`〜`BFh` が `RES`、`C0h`〜`FFh` が `SET` です。どれも下位 3 ビットがレジスタ（§15.7）です。
- `30h`〜`37h` の `SLL` は隠し命令で、左へずらして空いたビット 0 に 1 を入れます（§15.8）。
- `(HL)` の形は、`BIT` が 12、それ以外が 15 ステートです。

## 15.4 ED ページ

`ED` に続く 1 バイトの表です。決まっている命令は `40h`〜`7Fh` と、`A0h`〜`BFh` の一部（ブロック命令）だけです。

| | x0 | x1 | x2 | x3 | x4 | x5 | x6 | x7 | x8 | x9 | xA | xB | xC | xD | xE | xF |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **0x** | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |
| **1x** | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |
| **2x** | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |
| **3x** | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |
| **4x** | IN B,(C)<br>12 | OUT (C),B<br>12 | SBC HL,BC<br>15 | LD (nn),BC<br>20 | NEG<br>8 | RETN<br>14 | IM 0<br>8 | LD I,A<br>9 | IN C,(C)<br>12 | OUT (C),C<br>12 | ADC HL,BC<br>15 | LD BC,(nn)<br>20 | NEG‡<br>8 | RETI<br>14 | IM 0‡<br>8 | LD R,A<br>9 |
| **5x** | IN D,(C)<br>12 | OUT (C),D<br>12 | SBC HL,DE<br>15 | LD (nn),DE<br>20 | NEG‡<br>8 | RETN‡<br>14 | IM 1<br>8 | LD A,I<br>9 | IN E,(C)<br>12 | OUT (C),E<br>12 | ADC HL,DE<br>15 | LD DE,(nn)<br>20 | NEG‡<br>8 | RETN‡<br>14 | IM 2<br>8 | LD A,R<br>9 |
| **6x** | IN H,(C)<br>12 | OUT (C),H<br>12 | SBC HL,HL<br>15 | LD (nn),HL‡<br>20 | NEG‡<br>8 | RETN‡<br>14 | IM 0‡<br>8 | RRD<br>18 | IN L,(C)<br>12 | OUT (C),L<br>12 | ADC HL,HL<br>15 | LD HL,(nn)‡<br>20 | NEG‡<br>8 | RETN‡<br>14 | IM 0‡<br>8 | RLD<br>18 |
| **7x** | IN F,(C)†<br>12 | OUT (C),0†<br>12 | SBC HL,SP<br>15 | LD (nn),SP<br>20 | NEG‡<br>8 | RETN‡<br>14 | IM 1‡<br>8 | — | IN A,(C)<br>12 | OUT (C),A<br>12 | ADC HL,SP<br>15 | LD SP,(nn)<br>20 | NEG‡<br>8 | RETN‡<br>14 | IM 2‡<br>8 | — |
| **8x** | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |
| **9x** | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |
| **Ax** | LDI<br>16 | CPI<br>16 | INI<br>16 | OUTI<br>16 | — | — | — | — | LDD<br>16 | CPD<br>16 | IND<br>16 | OUTD<br>16 | — | — | — | — |
| **Bx** | LDIR<br>21/16 | CPIR<br>21/16 | INIR<br>21/16 | OTIR<br>21/16 | — | — | — | — | LDDR<br>21/16 | CPDR<br>21/16 | INDR<br>21/16 | OTDR<br>16 | — | — | — | — |
| **Cx** | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |
| **Dx** | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |
| **Ex** | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |
| **Fx** | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |

- **— のマス**（`00h`〜`3Fh`、`80h`〜`9Fh`、`C0h`〜`FFh` など 178 か所）は決まった命令がありません。エミュレータの Z80 コアは、何もしない 8 ステートの命令として扱い、`ED` と次のバイトの 2 バイトを読み進めます（エミュレータの Z80 コア）。`g850dasm` は `DB $ED,$xx` にして「undefined ED opcode」と注記します（g850dasm）。
- **‡ のマス**は、ほかのマスと同じ働きの別の符号です。`NEG` は `44h` のほかに 7 か所、`RETN` は `45h` のほかに 6 か所、`IM` は `46h`、`56h`、`5Eh` のほかに 5 か所あります。`63h` と `6Bh` は、主ページの `22h`、`2Ah`（`LD (nn),HL`、`LD HL,(nn)`）と同じ働きの 4 バイトの形で、主ページの形より 1 バイト長く 4 ステート遅くなります。
- `4Eh` と `6Eh` は、`g850dasm` の符号の規則では `IM 0` にあたります。しかし、エミュレータの Z80 コアはこの 2 つを何もしない命令として扱い、割り込みモードを変えません（エミュレータの Z80 コア）。使わないでください。
- `70h` の `IN F,(C)` と `71h` の `OUT (C),0` は隠し命令です（§15.8）。
- ブロック命令は、繰り返すとき 21、終わるとき 16 ステートです。`OTDR` だけは、エミュレータの Z80 コアでは繰り返すときも 16 ステートでした。ユーザーガイドは `OTDR` を 21 としていて（ユーザーガイド p.303）、ほかのブロック命令と同じ形なので、エミュレータの数え方の漏れと見られます（エミュレータの Z80 コア）。

## 15.5 DD ページと FD ページ

`DD` に続く 1 バイトの表です。`FD` の表は、この表の `IX` を `IY` に、`IXH`、`IXL` を `IYH`、`IYL` にしたものです（ステート数も同じ）。

| | x0 | x1 | x2 | x3 | x4 | x5 | x6 | x7 | x8 | x9 | xA | xB | xC | xD | xE | xF |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **0x** | — | — | — | — | — | — | — | — | — | ADD IX,BC<br>15 | — | — | — | — | — | — |
| **1x** | — | — | — | — | — | — | — | — | — | ADD IX,DE<br>15 | — | — | — | — | — | — |
| **2x** | — | LD IX,nn<br>14 | LD (nn),IX<br>20 | INC IX<br>10 | INC IXH†<br>8 | DEC IXH†<br>8 | LD IXH,n†<br>11 | — | — | ADD IX,IX<br>15 | LD IX,(nn)<br>20 | DEC IX<br>10 | INC IXL†<br>8 | DEC IXL†<br>8 | LD IXL,n†<br>11 | — |
| **3x** | — | — | — | — | INC (IX+d)<br>23 | DEC (IX+d)<br>23 | LD (IX+d),n<br>19 | — | — | ADD IX,SP<br>15 | — | — | — | — | — | — |
| **4x** | — | — | — | — | LD B,IXH†<br>8 | LD B,IXL†<br>8 | LD B,(IX+d)<br>19 | — | — | — | — | — | LD C,IXH†<br>8 | LD C,IXL†<br>8 | LD C,(IX+d)<br>19 | — |
| **5x** | — | — | — | — | LD D,IXH†<br>8 | LD D,IXL†<br>8 | LD D,(IX+d)<br>19 | — | — | — | — | — | LD E,IXH†<br>8 | LD E,IXL†<br>8 | LD E,(IX+d)<br>19 | — |
| **6x** | LD IXH,B†<br>8 | LD IXH,C†<br>8 | LD IXH,D†<br>8 | LD IXH,E†<br>8 | LD IXH,IXH†<br>8 | LD IXH,IXL†<br>8 | LD H,(IX+d)<br>19 | LD IXH,A†<br>8 | LD IXL,B†<br>8 | LD IXL,C†<br>8 | LD IXL,D†<br>8 | LD IXL,E†<br>8 | LD IXL,IXH†<br>8 | LD IXL,IXL†<br>8 | LD L,(IX+d)<br>19 | LD IXL,A†<br>8 |
| **7x** | LD (IX+d),B<br>19 | LD (IX+d),C<br>19 | LD (IX+d),D<br>19 | LD (IX+d),E<br>19 | LD (IX+d),H<br>19 | LD (IX+d),L<br>19 | — | LD (IX+d),A<br>19 | — | — | — | — | LD A,IXH†<br>8 | LD A,IXL†<br>8 | LD A,(IX+d)<br>19 | — |
| **8x** | — | — | — | — | ADD A,IXH†<br>8 | ADD A,IXL†<br>8 | ADD A,(IX+d)<br>19 | — | — | — | — | — | ADC A,IXH†<br>8 | ADC A,IXL†<br>8 | ADC A,(IX+d)<br>19 | — |
| **9x** | — | — | — | — | SUB IXH†<br>8 | SUB IXL†<br>8 | SUB (IX+d)<br>19 | — | — | — | — | — | SBC A,IXH†<br>8 | SBC A,IXL†<br>8 | SBC A,(IX+d)<br>19 | — |
| **Ax** | — | — | — | — | AND IXH†<br>8 | AND IXL†<br>8 | AND (IX+d)<br>19 | — | — | — | — | — | XOR IXH†<br>8 | XOR IXL†<br>8 | XOR (IX+d)<br>19 | — |
| **Bx** | — | — | — | — | OR IXH†<br>8 | OR IXL†<br>8 | OR (IX+d)<br>19 | — | — | — | — | — | CP IXH†<br>8 | CP IXL†<br>8 | CP (IX+d)<br>19 | — |
| **Cx** | — | — | — | — | — | — | — | — | — | — | — | CB<br>（DD CB 表） | — | — | — | — |
| **Dx** | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |
| **Ex** | — | POP IX<br>14 | — | EX (SP),IX<br>23 | — | PUSH IX<br>15 | — | — | — | JP (IX)<br>8 | — | — | — | — | — | — |
| **Fx** | — | — | — | — | — | — | — | — | — | LD SP,IX<br>10 | — | — | — | — | — | — |

`DD`（`FD`）は「次の命令の `HL` を `IX`（`IY`）にする」というプレフィックスです。置き換わり方には次の決まりがあります。

| 元の命令の中 | `DD` を付けたとき | 例 |
|---|---|---|
| `HL`（16 ビット） | `IX` | `21h` `LD HL,nn` → `DD 21` `LD IX,nn` |
| `(HL)` | `(IX+d)`。d はオペコードの次の 1 バイト | `7Eh` `LD A,(HL)` → `DD 7E d` `LD A,(IX+d)` |
| `H`、`L` | `IXH`、`IXL`（隠し命令） | `7Ch` `LD A,H` → `DD 7C` `LD A,IXH` |
| `(HL)` と `H`、`L` を両方使う命令 | `(IX+d)` だけ変わり、`H`、`L` はそのまま | `66h` `LD H,(HL)` → `DD 66 d` `LD H,(IX+d)` |
| `HL` も `H`、`L` も使わない命令 | 変わらない（プレフィックスが効かない） | `DD 00`、`DD EB`（`EX DE,HL`）、`DD D9`（`EXX`） |

- `EX DE,HL`（`EBh`）と `EXX`（`D9h`）は `HL` を使いますが、置き換わりません。`LD (IX+d),n`（`DD 36 d n`）は、d が先で n が後です。
- `LD IXH,IYL` のように、`IX` の半分と `IY` の半分を 1 つの命令で混ぜることはできません。プレフィックスは 1 つの命令に 1 つだけ効くからです。`g850asm` もこの形はエラーにします（g850asm）。
- **— のマス**（170 か所）はプレフィックスが効きません。エミュレータの Z80 コアでは、`DD` が 4 ステートの何もしない命令のように働き、次のバイトから主ページの命令として実行されます。たとえば `DD 00` は `NOP` の 4 に 4 を足して 8 ステート、`DD 06 n` は 11 ステートでした（エミュレータの Z80 コア）。`DD DD`、`DD FD` のように、プレフィックスの後にまたプレフィックスが来たときは、前の `DD` が 4 ステートで終わり、後ろのプレフィックスから読み直します。`DD ED` は、4 ステートを足して `ED` の命令を実行します（エミュレータの Z80 コア）。
- `g850dasm` は、効かない `DD` を 1 バイトの `DB $DD` にし、次のバイトから命令として読み直します。`g850asm` には効かないプレフィックスを付ける書き方がないので、`DB 0DDH` と書きます（g850dasm、[g850dasm](../../DisAssembler/README.md)）。
- ステート数は、レジスタの形なら元の命令に 4 を足した値（`LD A,IXH` は 8）、`(HL)` の形なら 12 を足した値（`LD A,(IX+d)` は 19、`INC (IX+d)` は 23）です。`LD (IX+d),n` だけは 9 を足した 19 です。16 ビットの `IX` の命令は 4 を足した値です（`ADD IX,BC` は 15、`PUSH IX` は 15）。

## 15.6 DD CB d op と FD CB d op

`DD CB` の次に d、その次にオペコードが来ます。オペコードが最後にあることに注意してください。表は最後のバイト（op）で引きます。`FD CB` は `IX` を `IY` にしたものです。

| | x0 | x1 | x2 | x3 | x4 | x5 | x6 | x7 | x8 | x9 | xA | xB | xC | xD | xE | xF |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **0x** | RLC (IX+d),B†<br>23 | RLC (IX+d),C†<br>23 | RLC (IX+d),D†<br>23 | RLC (IX+d),E†<br>23 | RLC (IX+d),H†<br>23 | RLC (IX+d),L†<br>23 | RLC (IX+d)<br>23 | RLC (IX+d),A†<br>23 | RRC (IX+d),B†<br>23 | RRC (IX+d),C†<br>23 | RRC (IX+d),D†<br>23 | RRC (IX+d),E†<br>23 | RRC (IX+d),H†<br>23 | RRC (IX+d),L†<br>23 | RRC (IX+d)<br>23 | RRC (IX+d),A†<br>23 |
| **1x** | RL (IX+d),B†<br>23 | RL (IX+d),C†<br>23 | RL (IX+d),D†<br>23 | RL (IX+d),E†<br>23 | RL (IX+d),H†<br>23 | RL (IX+d),L†<br>23 | RL (IX+d)<br>23 | RL (IX+d),A†<br>23 | RR (IX+d),B†<br>23 | RR (IX+d),C†<br>23 | RR (IX+d),D†<br>23 | RR (IX+d),E†<br>23 | RR (IX+d),H†<br>23 | RR (IX+d),L†<br>23 | RR (IX+d)<br>23 | RR (IX+d),A†<br>23 |
| **2x** | SLA (IX+d),B†<br>23 | SLA (IX+d),C†<br>23 | SLA (IX+d),D†<br>23 | SLA (IX+d),E†<br>23 | SLA (IX+d),H†<br>23 | SLA (IX+d),L†<br>23 | SLA (IX+d)<br>23 | SLA (IX+d),A†<br>23 | SRA (IX+d),B†<br>23 | SRA (IX+d),C†<br>23 | SRA (IX+d),D†<br>23 | SRA (IX+d),E†<br>23 | SRA (IX+d),H†<br>23 | SRA (IX+d),L†<br>23 | SRA (IX+d)<br>23 | SRA (IX+d),A†<br>23 |
| **3x** | SLL (IX+d),B†<br>23 | SLL (IX+d),C†<br>23 | SLL (IX+d),D†<br>23 | SLL (IX+d),E†<br>23 | SLL (IX+d),H†<br>23 | SLL (IX+d),L†<br>23 | SLL (IX+d)†<br>23 | SLL (IX+d),A†<br>23 | SRL (IX+d),B†<br>23 | SRL (IX+d),C†<br>23 | SRL (IX+d),D†<br>23 | SRL (IX+d),E†<br>23 | SRL (IX+d),H†<br>23 | SRL (IX+d),L†<br>23 | SRL (IX+d)<br>23 | SRL (IX+d),A†<br>23 |
| **4x** | BIT 0,(IX+d)‡<br>20 | BIT 0,(IX+d)‡<br>20 | BIT 0,(IX+d)‡<br>20 | BIT 0,(IX+d)‡<br>20 | BIT 0,(IX+d)‡<br>20 | BIT 0,(IX+d)‡<br>20 | BIT 0,(IX+d)<br>20 | BIT 0,(IX+d)‡<br>20 | BIT 1,(IX+d)‡<br>20 | BIT 1,(IX+d)‡<br>20 | BIT 1,(IX+d)‡<br>20 | BIT 1,(IX+d)‡<br>20 | BIT 1,(IX+d)‡<br>20 | BIT 1,(IX+d)‡<br>20 | BIT 1,(IX+d)<br>20 | BIT 1,(IX+d)‡<br>20 |
| **5x** | BIT 2,(IX+d)‡<br>20 | BIT 2,(IX+d)‡<br>20 | BIT 2,(IX+d)‡<br>20 | BIT 2,(IX+d)‡<br>20 | BIT 2,(IX+d)‡<br>20 | BIT 2,(IX+d)‡<br>20 | BIT 2,(IX+d)<br>20 | BIT 2,(IX+d)‡<br>20 | BIT 3,(IX+d)‡<br>20 | BIT 3,(IX+d)‡<br>20 | BIT 3,(IX+d)‡<br>20 | BIT 3,(IX+d)‡<br>20 | BIT 3,(IX+d)‡<br>20 | BIT 3,(IX+d)‡<br>20 | BIT 3,(IX+d)<br>20 | BIT 3,(IX+d)‡<br>20 |
| **6x** | BIT 4,(IX+d)‡<br>20 | BIT 4,(IX+d)‡<br>20 | BIT 4,(IX+d)‡<br>20 | BIT 4,(IX+d)‡<br>20 | BIT 4,(IX+d)‡<br>20 | BIT 4,(IX+d)‡<br>20 | BIT 4,(IX+d)<br>20 | BIT 4,(IX+d)‡<br>20 | BIT 5,(IX+d)‡<br>20 | BIT 5,(IX+d)‡<br>20 | BIT 5,(IX+d)‡<br>20 | BIT 5,(IX+d)‡<br>20 | BIT 5,(IX+d)‡<br>20 | BIT 5,(IX+d)‡<br>20 | BIT 5,(IX+d)<br>20 | BIT 5,(IX+d)‡<br>20 |
| **7x** | BIT 6,(IX+d)‡<br>20 | BIT 6,(IX+d)‡<br>20 | BIT 6,(IX+d)‡<br>20 | BIT 6,(IX+d)‡<br>20 | BIT 6,(IX+d)‡<br>20 | BIT 6,(IX+d)‡<br>20 | BIT 6,(IX+d)<br>20 | BIT 6,(IX+d)‡<br>20 | BIT 7,(IX+d)‡<br>20 | BIT 7,(IX+d)‡<br>20 | BIT 7,(IX+d)‡<br>20 | BIT 7,(IX+d)‡<br>20 | BIT 7,(IX+d)‡<br>20 | BIT 7,(IX+d)‡<br>20 | BIT 7,(IX+d)<br>20 | BIT 7,(IX+d)‡<br>20 |
| **8x** | RES 0,(IX+d),B†<br>23 | RES 0,(IX+d),C†<br>23 | RES 0,(IX+d),D†<br>23 | RES 0,(IX+d),E†<br>23 | RES 0,(IX+d),H†<br>23 | RES 0,(IX+d),L†<br>23 | RES 0,(IX+d)<br>23 | RES 0,(IX+d),A†<br>23 | RES 1,(IX+d),B†<br>23 | RES 1,(IX+d),C†<br>23 | RES 1,(IX+d),D†<br>23 | RES 1,(IX+d),E†<br>23 | RES 1,(IX+d),H†<br>23 | RES 1,(IX+d),L†<br>23 | RES 1,(IX+d)<br>23 | RES 1,(IX+d),A†<br>23 |
| **9x** | RES 2,(IX+d),B†<br>23 | RES 2,(IX+d),C†<br>23 | RES 2,(IX+d),D†<br>23 | RES 2,(IX+d),E†<br>23 | RES 2,(IX+d),H†<br>23 | RES 2,(IX+d),L†<br>23 | RES 2,(IX+d)<br>23 | RES 2,(IX+d),A†<br>23 | RES 3,(IX+d),B†<br>23 | RES 3,(IX+d),C†<br>23 | RES 3,(IX+d),D†<br>23 | RES 3,(IX+d),E†<br>23 | RES 3,(IX+d),H†<br>23 | RES 3,(IX+d),L†<br>23 | RES 3,(IX+d)<br>23 | RES 3,(IX+d),A†<br>23 |
| **Ax** | RES 4,(IX+d),B†<br>23 | RES 4,(IX+d),C†<br>23 | RES 4,(IX+d),D†<br>23 | RES 4,(IX+d),E†<br>23 | RES 4,(IX+d),H†<br>23 | RES 4,(IX+d),L†<br>23 | RES 4,(IX+d)<br>23 | RES 4,(IX+d),A†<br>23 | RES 5,(IX+d),B†<br>23 | RES 5,(IX+d),C†<br>23 | RES 5,(IX+d),D†<br>23 | RES 5,(IX+d),E†<br>23 | RES 5,(IX+d),H†<br>23 | RES 5,(IX+d),L†<br>23 | RES 5,(IX+d)<br>23 | RES 5,(IX+d),A†<br>23 |
| **Bx** | RES 6,(IX+d),B†<br>23 | RES 6,(IX+d),C†<br>23 | RES 6,(IX+d),D†<br>23 | RES 6,(IX+d),E†<br>23 | RES 6,(IX+d),H†<br>23 | RES 6,(IX+d),L†<br>23 | RES 6,(IX+d)<br>23 | RES 6,(IX+d),A†<br>23 | RES 7,(IX+d),B†<br>23 | RES 7,(IX+d),C†<br>23 | RES 7,(IX+d),D†<br>23 | RES 7,(IX+d),E†<br>23 | RES 7,(IX+d),H†<br>23 | RES 7,(IX+d),L†<br>23 | RES 7,(IX+d)<br>23 | RES 7,(IX+d),A†<br>23 |
| **Cx** | SET 0,(IX+d),B†<br>23 | SET 0,(IX+d),C†<br>23 | SET 0,(IX+d),D†<br>23 | SET 0,(IX+d),E†<br>23 | SET 0,(IX+d),H†<br>23 | SET 0,(IX+d),L†<br>23 | SET 0,(IX+d)<br>23 | SET 0,(IX+d),A†<br>23 | SET 1,(IX+d),B†<br>23 | SET 1,(IX+d),C†<br>23 | SET 1,(IX+d),D†<br>23 | SET 1,(IX+d),E†<br>23 | SET 1,(IX+d),H†<br>23 | SET 1,(IX+d),L†<br>23 | SET 1,(IX+d)<br>23 | SET 1,(IX+d),A†<br>23 |
| **Dx** | SET 2,(IX+d),B†<br>23 | SET 2,(IX+d),C†<br>23 | SET 2,(IX+d),D†<br>23 | SET 2,(IX+d),E†<br>23 | SET 2,(IX+d),H†<br>23 | SET 2,(IX+d),L†<br>23 | SET 2,(IX+d)<br>23 | SET 2,(IX+d),A†<br>23 | SET 3,(IX+d),B†<br>23 | SET 3,(IX+d),C†<br>23 | SET 3,(IX+d),D†<br>23 | SET 3,(IX+d),E†<br>23 | SET 3,(IX+d),H†<br>23 | SET 3,(IX+d),L†<br>23 | SET 3,(IX+d)<br>23 | SET 3,(IX+d),A†<br>23 |
| **Ex** | SET 4,(IX+d),B†<br>23 | SET 4,(IX+d),C†<br>23 | SET 4,(IX+d),D†<br>23 | SET 4,(IX+d),E†<br>23 | SET 4,(IX+d),H†<br>23 | SET 4,(IX+d),L†<br>23 | SET 4,(IX+d)<br>23 | SET 4,(IX+d),A†<br>23 | SET 5,(IX+d),B†<br>23 | SET 5,(IX+d),C†<br>23 | SET 5,(IX+d),D†<br>23 | SET 5,(IX+d),E†<br>23 | SET 5,(IX+d),H†<br>23 | SET 5,(IX+d),L†<br>23 | SET 5,(IX+d)<br>23 | SET 5,(IX+d),A†<br>23 |
| **Fx** | SET 6,(IX+d),B†<br>23 | SET 6,(IX+d),C†<br>23 | SET 6,(IX+d),D†<br>23 | SET 6,(IX+d),E†<br>23 | SET 6,(IX+d),H†<br>23 | SET 6,(IX+d),L†<br>23 | SET 6,(IX+d)<br>23 | SET 6,(IX+d),A†<br>23 | SET 7,(IX+d),B†<br>23 | SET 7,(IX+d),C†<br>23 | SET 7,(IX+d),D†<br>23 | SET 7,(IX+d),E†<br>23 | SET 7,(IX+d),H†<br>23 | SET 7,(IX+d),L†<br>23 | SET 7,(IX+d)<br>23 | SET 7,(IX+d),A†<br>23 |

- **下位 3 ビットが `6`（`(IX+d)`）の列**が公式の命令です。回転、シフト、`RES`、`SET` は 23、`BIT` は 20 ステートです。
- **回転、シフト、`RES`、`SET` のほかの列**（†）は、`(IX+d)` を書き換えたうえで、同じ結果をレジスタにも写す隠し命令です。`g850asm` では `RLC (IX+5),B`、`RES 0,(IY-3),A` のように、写す先を 3 つ目のオペランドに書きます（g850asm）。たとえば `(IY+0)` が `01h` のとき `RLC (IY+0),E` を実行すると、`(IY+0)` も E も `02h` になりました（エミュレータの Z80 コア）。
- **`BIT` のほかの列**（‡）は、`BIT y,(IX+d)` と同じ働きの別の符号です。`BIT` は書き換えないので、写す先はありません。`g850asm` では書けず、`g850dasm` は 4 バイトの `DB` にします（g850asm、g850dasm）。

## 15.7 ビットの並びでデコードする

Z80 のオペコードは、ビットの区切りで意味が決まるように並んでいます。表を引かなくても、次のように 8 ビットを分ければ命令が分かります。`g850dasm` もこの分け方でデコードしています（`Decoder.cs`）。

```text
  ビット   7 6 | 5 4 3 | 2 1 0
            x  |   y   |   z
               | p   q |
```

| 名前 | ビット | 値 |
|---|---|---|
| x | 7〜6 | 0〜3。大きなかたまり（主ページなら 0: いろいろ、1: `LD r,r'`、2: 演算、3: 分岐やスタックなど） |
| y | 5〜3 | 0〜7。行き先のレジスタ、演算の種類、条件、ビットの番号 |
| z | 2〜0 | 0〜7。元のレジスタ、または命令の小分け |
| p | 5〜4 | y を 2 で割った値（0〜3）。16 ビットのレジスタの番号 |
| q | 3 | y の最下位ビット（0、1）。同じ p の 2 つの命令の区別 |

番号からレジスタなどを引く表です。

| 番号 | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|---|
| r（8 ビット） | `B` | `C` | `D` | `E` | `H` | `L` | `(HL)` | `A` |
| rp（16 ビット） | `BC` | `DE` | `HL` | `SP` | | | | |
| rp2（`PUSH`、`POP`） | `BC` | `DE` | `HL` | `AF` | | | | |
| cc（条件） | `NZ` | `Z` | `NC` | `C` | `PO` | `PE` | `P` | `M` |
| alu（演算） | `ADD A,` | `ADC A,` | `SUB` | `SBC A,` | `AND` | `XOR` | `OR` | `CP` |
| rot（回転とシフト） | `RLC` | `RRC` | `RL` | `RR` | `SLA` | `SRA` | `SLL` | `SRL` |

### 15.7.1 主ページ

| x | z | 命令 |
|---|---|---|
| 0 | 0 | y = 0 `NOP`、1 `EX AF,AF'`、2 `DJNZ e`、3 `JR e`、4〜7 `JR cc[y−4],e`（`NZ`、`Z`、`NC`、`C` だけ） |
| 0 | 1 | q = 0 `LD rp[p],nn`、q = 1 `ADD HL,rp[p]` |
| 0 | 2 | q = 0 は書く向き: p = 0 `LD (BC),A`、1 `LD (DE),A`、2 `LD (nn),HL`、3 `LD (nn),A`。q = 1 は読む向き: `LD A,(BC)`、`LD A,(DE)`、`LD HL,(nn)`、`LD A,(nn)` |
| 0 | 3 | q = 0 `INC rp[p]`、q = 1 `DEC rp[p]` |
| 0 | 4、5 | `INC r[y]`、`DEC r[y]` |
| 0 | 6 | `LD r[y],n` |
| 0 | 7 | y = 0〜7 の順に `RLCA`、`RRCA`、`RLA`、`RRA`、`DAA`、`CPL`、`SCF`、`CCF` |
| 1 | − | `LD r[y],r[z]`。y = z = 6 だけは `HALT` |
| 2 | − | `alu[y] r[z]` |
| 3 | 0 | `RET cc[y]` |
| 3 | 1 | q = 0 `POP rp2[p]`。q = 1 は p = 0 `RET`、1 `EXX`、2 `JP (HL)`、3 `LD SP,HL` |
| 3 | 2 | `JP cc[y],nn` |
| 3 | 3 | y = 0 `JP nn`、1 `CB` プレフィックス、2 `OUT (n),A`、3 `IN A,(n)`、4 `EX (SP),HL`、5 `EX DE,HL`、6 `DI`、7 `EI` |
| 3 | 4 | `CALL cc[y],nn` |
| 3 | 5 | q = 0 `PUSH rp2[p]`。q = 1 は p = 0 `CALL nn`、1 `DD`、2 `ED`、3 `FD` プレフィックス |
| 3 | 6 | `alu[y] n` |
| 3 | 7 | `RST y×8`（`00h`、`08h`、…、`38h`） |

**例**

| バイト | 2 進 | x、y、z | 命令 |
|---|---|---|---|
| `78h` | `01 111 000` | 1、7、0 | `LD r[7],r[0]` = `LD A,B` |
| `C2h` | `11 000 010` | 3、0、2 | `JP cc[0],nn` = `JP NZ,nn` |
| `36h` | `00 110 110` | 0、6、6 | `LD r[6],n` = `LD (HL),n` |
| `E5h` | `11 100 101` | 3、4（p = 2、q = 0）、5 | `PUSH rp2[2]` = `PUSH HL` |
| `FFh` | `11 111 111` | 3、7、7 | `RST 7×8` = `RST 38h` |

### 15.7.2 CB、ED、DD/FD

| 表 | 規則 |
|---|---|
| `CB` | x = 0 `rot[y] r[z]`、x = 1 `BIT y,r[z]`、x = 2 `RES y,r[z]`、x = 3 `SET y,r[z]` |
| `ED`、x = 1、z = 0 | `IN r[y],(C)`。y = 6 は `IN F,(C)`（†） |
| `ED`、x = 1、z = 1 | `OUT (C),r[y]`。y = 6 は `OUT (C),0`（†） |
| `ED`、x = 1、z = 2 | q = 0 `SBC HL,rp[p]`、q = 1 `ADC HL,rp[p]` |
| `ED`、x = 1、z = 3 | q = 0 `LD (nn),rp[p]`、q = 1 `LD rp[p],(nn)` |
| `ED`、x = 1、z = 4 | どの y でも `NEG`（y = 0 以外は ‡） |
| `ED`、x = 1、z = 5 | y = 1 `RETI`、ほかは `RETN`（y = 0 以外は ‡） |
| `ED`、x = 1、z = 6 | `IM`。y = 0〜7 の順に 0、0、1、2、0、0、1、2（y = 1、5 はエミュレータでは何もしない） |
| `ED`、x = 1、z = 7 | y = 0 `LD I,A`、1 `LD R,A`、2 `LD A,I`、3 `LD A,R`、4 `RRD`、5 `RLD`、6、7 なし |
| `ED`、x = 2、z ≦ 3、y ≧ 4 | ブロック命令。y = 4 `LDI` `CPI` `INI` `OUTI`、5 `LDD` `CPD` `IND` `OUTD`、6 `LDIR` `CPIR` `INIR` `OTIR`、7 `LDDR` `CPDR` `INDR` `OTDR`（z = 0〜3 の順） |
| `ED`、そのほか | なし（8 ステートの何もしない命令） |
| `DD`、`FD` | 主ページと同じに読み、§15.5 の決まりで `HL`、`H`、`L`、`(HL)` を置き換える |
| `DD CB`、`FD CB` | `CB` と同じに読み、r[z] の代わりに `(IX+d)` を使う。z ≠ 6 なら結果を r[z] にも写す（`BIT` を除く） |

**例**: `CB 7E` は `01 111 110` で x = 1、y = 7、z = 6、つまり `BIT 7,(HL)` です。`ED B0` は `10 110 000` で x = 2、y = 6、z = 0、つまり `LDIR` です。

規則を覚えておくと、ダンプの中の `C9h`（`RET`）、`CDh`（`CALL nn`）、`3Eh`（`LD A,n`）などが目に付くようになり、どこからがコードかの見当が付けやすくなります。

## 15.8 隠し命令の一覧

ユーザーガイド付録 L などの命令表に載っていないが、Z80 で動くとされる命令です。表の † と ‡、— のマスにあたります。

| 種類 | 機械語 | `g850asm` の書き方 | `g850dasm` の出力 | エミュレータの Z80 コア |
|---|---|---|---|---|
| `IX`、`IY` の半分（`IXH`、`IXL`、`IYH`、`IYL`） | `DD`/`FD` + `24h`〜`2Eh`、`44h`〜`BDh` の `H`、`L` の所 | `LD A,IXH`、`INC IYL`、`LD IXL,5`、`ADD A,IYH` など | 同じ形 | 動く。`LD A,IXH` で `IX` = `1234h` から A = `12h` |
| `SLL`（左へずらし、ビット 0 に 1） | `CB 30`〜`CB 37`、`DD CB d 36` | `SLL B`、`SLL (IX+5)`。`SL1` とも書ける | `SLL` | 動く。B = `81h` で `SLL B` → `03h` |
| `IN F,(C)`（フラグだけ変え、値は捨てる） | `ED 70` | `IN F,(C)`、`IN (C)` | `IN F,(C)` | 動く |
| `OUT (C),0` | `ED 71` | `OUT (C),0` | `OUT (C),0` | 0 を出す |
| `DD CB` の結果を写す形 | `DD CB d` + 下位 3 ビットが 6 でない op | `RLC (IX+5),B`、`SET 7,(IX+5),L`、`RES 0,(IY-3),A` | 同じ形 | 動く。`RLC (IY+0),E`、`SET 7,(IY+0),D` で、メモリとレジスタの両方が変わった |
| `DD CB` の `BIT` の別の符号 | `DD CB d 40` など | 書けない（`BIT 0,(IX+5)` は `DD CB d 46` になる） | `DB` 4 バイト、注記に `BIT` | `BIT` と同じ |
| `ED` の別の符号（`NEG`、`RETN`、`IM`） | `ED 4C`、`ED 55`、`ED 76` など | 書けない（ふつうの符号になる） | `DB` 2 バイト、注記に命令 | 同じ働き。ただし `ED 4E`、`ED 6E` は何もしない |
| `ED` の `LD (nn),HL`、`LD HL,(nn)` の長い形 | `ED 63`、`ED 6B` | 書けない（`22h`、`2Ah` になる） | `DB` 4 バイト、注記に命令 | 同じ働き。20 ステート |
| 決まっていない `ED` | `ED 00` など 178 個 | 書けない（`DB 0EDH,00H`） | `DB` 2 バイト、注記「undefined ED opcode」 | 8 ステートの何もしない命令 |
| 効かない `DD`、`FD` | `DD 00`、`DD EB`、`DD DD` など | 書けない（`DB 0DDH`） | `DB $DD`、次のバイトから読み直す | 4 ステートの何もしない命令のように働く |

（エミュレータの欄は、`z80.c` を PC で動かすか、`z80.c` のその命令の所を読んで確かめたもの。エミュレータの Z80 コア）

この表の命令は、どれも **実機の PC-G850 では確かめていません**。ROM も、プログラムとしては使っていないように見えます（[CPU（Z80）](02_CPU.md) §2.5）。特に次の 2 つは、CPU の作りで結果が違うと言われています。

- `OUT (C),0` は、CMOS の Z80 では 0 ではなく `FFh` を出すと言われます。PC-G850 の CPU は CMOS（ユーザーガイド p.129）なので、0 が出るとは限りません（確かめていない）。
- `SLL` と `IXH` などの半分のレジスタは、Z80 の互換 CPU（別の会社の CPU）では動かないものがあると言われます。PC-G850 の CPU の型番は分かっていません（[CPU（Z80）](02_CPU.md) §2.1）。

隠し命令を使わずに同じことをする書き方の例です。

| 隠し命令 | 代わりの書き方 | 代わりの長さ |
|---|---|---|
| `LD A,IXH` | `PUSH IX` / `POP HL` / `LD A,H`（HL が壊れる） | 4 バイト、29 ステート |
| `SLL B` | `SCF` / `RL B` | 3 バイト、12 ステート |
| `IN F,(C)` | `IN A,(C)`（A が変わる） | 2 バイト、12 ステート |
| `RLC (IX+5),B` | `RLC (IX+5)` / `LD B,(IX+5)` | 7 バイト、42 ステート |

## 15.9 エミュレータと資料の違い

| 項目 | エミュレータの Z80 コア | ユーザーガイド、一般の資料 | この資料の扱い |
|---|---|---|---|
| `OTDR` を繰り返すときのステート数 | 16 | 21（ユーザーガイド p.303） | 21 が正しいと見られる。エミュレータで時間を測るときは注意 |
| `ED 4E`、`ED 6E` | 何もしない | `IM 0` の別の符号とされる | 使わない |
| 効かない `DD`、`FD` | 4 ステートを足して、次の命令を実行 | 同じ | 同じ |
| 隠し命令 | 動く | 付録 L には載っていない | 実機は未確認（§15.8） |

`g850dasm` の出力と、この章の表のニーモニックは、同じものから作っているので食い違いません。`g850dasm` と `g850asm` の往復のテスト（全ページの全命令）は、ツールの自動テストにあります（[g850dasm](../../DisAssembler/README.md)）。

## まとめ

| 覚えること | 内容 |
|---|---|
| プレフィックス | `CB`（ビット操作）、`ED`（拡張）、`DD`（IX）、`FD`（IY）。`DD CB d op` は op が最後 |
| 主ページ | `40h`〜`7Fh` は `LD r,r'`（`76h` は `HALT`）、`80h`〜`BFh` は演算、`C0h`〜`FFh` は分岐とスタック |
| ビットの区切り | x（7〜6）、y（5〜3）、z（2〜0）。r の番号は `B C D E H L (HL) A` |
| `ED` | `40h`〜`7Fh` とブロック命令だけ。ほかは 8 ステートの何もしない命令 |
| `DD`、`FD` | `HL` → `IX`、`(HL)` → `(IX+d)`、`H`、`L` → `IXH`、`IXL`。効かないときは 4 ステート増えるだけ |
| ステート数 | `(HL)` は 3 増し、`(IX+d)` は 12 増し。条件分岐は「成立/不成立」 |
| 隠し命令 | † は `g850asm` で書ける。実機の PC-G850 では未確認 |

## 根拠の印

| 印 | 意味 |
|---|---|
| （ユーザーガイド p.N） | PC-G850V(S) Users Guide 第 3.0 版の印刷のページ |
| （g850dasm） | このリポジトリの逆アセンブラで、バイト列を逆アセンブルして確かめた |
| （g850asm） | このリポジトリのアセンブラで、アセンブルして確かめた |
| （エミュレータの Z80 コア） | エミュレータの `z80.c` を PC で動かし、1 命令ずつ実行して確かめた。実機そのものではない |

## 次に読むもの

- [Z80 の命令](14_Z80_INSTRUCTIONS.md): 命令ごとの働きとフラグ
- [Z80 の書き方](16_Z80_PROGRAMMING.md): この表のステート数を使って、速い書き方を選ぶ
- [Z80 の基礎](13_Z80_BASICS.md): レジスタ、フラグ、アドレッシング
- [CPU（Z80）](02_CPU.md): PC-G850 での Z80（クロック、割り込み、隠し命令の扱い）
- [g850dasm](../../DisAssembler/README.md): 逆アセンブラの使い方と、`DB` になるもの
