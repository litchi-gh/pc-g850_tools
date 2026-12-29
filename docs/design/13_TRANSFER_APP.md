# 13. 送り受けのアプリ

この章は、PC と本体の間で BASIC と機械語を送り受けする `G850Transfer`（`Transfer/`）の作りです。COM ポートとエミュレータの両方を同じ処理で相手にできるようにしたところと、機種ごとの違いを 1 か所に集めたところを中心に説明します。使い方は [送り受けのアプリ](../tools/29_TRANSFER_APP.md) にあります。

[目次へ戻る](README.md)

## この章で分かること

- プロジェクトとファイル、依存の向き
- 通信の口 `ISioLink` と、COM ポート、エミュレータの 2 つの実装
- 機種の 2 択を持つ `PocketModel` と、手順の文を作る `Guide`
- BASIC の文字、機械語、Intel HEX の扱い
- テスト（エミュレータのコアで ROM を動かす）と、変更の手順

## 13.1 ファイル

| ファイル | 中身 |
|---|---|
| `src/G850Transfer.Core/PocketModel.cs` | 機種の 2 択（PC-G850 系とそれ以外）と、それで決まること（`R` の終わり方、速さ、flow、最初の値、TEXT のキーの文）。古い機種名の読み替え |
| `src/G850Transfer.Core/SioSettings.cs` | 速さ、data bit、stop bit、parity、行の終わり、ファイルの終わりのコード、フロー制御。ワークエリア `78EDh`〜`78EFh` との変換 |
| `src/G850Transfer.Core/Link.cs` | `ISioLink`、`Sender`（1 行ずつ送る）、`TextCollector`（ファイルの終わりのコードまで集める） |
| `src/G850Transfer.Core/BasicText.cs` | `.bas` と本体の文字の変換 |
| `src/G850Transfer.Core/SourceText.cs` | 本体のアセンブラ・C のソースを TEXT の `Load` へ送る形にする（行をそのまま、行番号つきかを見る）。すること `SendSource` は、設定に残す番号が変わらないよう `Operation` の最後に足した |
| `src/G850Transfer.Core/MachineCode.cs` | `MachineImage`。BIN、Intel HEX、`.asm` から作り、`USER`、`G`、`CALL`、`INFO:` の文を出す |
| `src/G850Transfer.Core/IntelHex.cs`、`HexReceiver.cs` | Intel HEX の読み書き、`W` の出力の受け取り（RomDump から写したもの） |
| `src/G850Transfer.Core/Guide.cs` | 黄色い欄の文（`Next`）、手順（`Steps`）、設定の注意（`SettingNotes`） |
| `src/G850Transfer.Gui/MainForm.cs` | 画面（Windows Forms） |
| `src/G850Transfer.Gui/SerialPortLink.cs` | COM ポートの `ISioLink` |
| `src/G850Transfer.Gui/Program.cs` | 起動と `--shot` |
| `tests/G850Transfer.Tests/Program.cs` | 単体のテスト |
| `tests/G850Transfer.Tests/EndToEnd.cs`、`Emulator.cs` | エミュレータのコアで ROM を動かすテストと、コアを呼ぶ部分（`g850dbg` から写したもの） |
| `tests/G850Transfer.Tests/Z88dk.cs` | z88dk の `zcc +g800` で作った `.ihx` を、エミュレータのモニタの `R` に送って `G` で動かすテスト |

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart LR
  G["G850Transfer.Gui<br>MainForm、SerialPortLink"] --> C["G850Transfer.Core"]
  T["G850Transfer.Tests<br>EmulatorLink"] --> C
  C --> A["G850Assembler.Core<br>（参照だけ）"]
  T -.->|"実行時に読み込む"| E["g850core.dll<br>（GPL、別配布）"]
```

Core は `G850Assembler.Core` を参照するだけで、変えません。エミュレータのコアはテストが実行時に読み込むだけで、ソースを写していません（アプリと Core は MIT）。

### 目的と要件

| 要件 | 作りへの影響 |
|---|---|
| 本体の側ですることを、機種と設定に合わせて正しく出す | 機種の違いを `PocketModel` に、文を `Guide` に集め、画面は `Guide` の文を出すだけにする |
| 実機がなくても、送り受けの全部を確かめる | 通信を `ISioLink` の後ろに隠し、テストはエミュレータのコアを同じ口で相手にする |
| 本体が取りこぼさない | 1 行ずつ送り、ケーブルの上の時間と 150 ms を待つ（COM ポートのとき） |
| ROM の中身を入れない | テストの期待値は自分で作ったプログラムとバイト列。ROM がないときは飛ばす |

## 13.2 通信の口（Link.cs）

```csharp
public interface ISioLink : IDisposable
{
    string Name { get; }
    bool Paced { get; }
    Task WriteAsync(byte[] data, CancellationToken cancel);
    event Action<byte[]>? Received;
}
```

| 実装 | `Paced` | 書く | 受ける |
|---|---|---|---|
| `SerialPortLink`（GUI） | true | `SerialPort.Write`。CTS を 15 秒待っても送れなければ `TimeoutException` | `DataReceived` で読み、`Received` を上げる（別のスレッド。画面は `BeginInvoke` で受ける） |
| `EmulatorLink`（テスト） | false | `g850_sio_send` でコアに積む。コアは ROM が読むときに 1 バイトずつ渡す | `Pump()` が `g850_sio_receive` で取り出して `Received` を上げる |

`Sender.SendAsync(link, data, tail, settings, progress, cancel)` は、データを設定の行の終わりで行に切り、1 行ずつ `WriteAsync` し、最後に `tail`（ファイルの終わりのコードか、何もなし）を送ります。`Paced` のときは各行のあと、`SioSettings.WireTime`（1 文字 = スタート、データ、パリティ、ストップのビット数）と `LineGap`（150 ms）を待ちます。エミュレータはコアの中で ROM が読む速さで渡すので待ちません。

`TextCollector` はファイルの終わりのコードまでを集め、それより後ろは捨てます。`HexReceiver` は RomDump のものから、RomDump の補助プログラムの行の扱いを除いたものです。

## 13.3 機種（PocketModel.cs）

| メンバー | 中身 |
|---|---|
| `G850`、`Other`、`All` | 画面に出す 2 つ。「PC-G850 系（G850・G850S・G850V・G850VS）」と「それ以外（PC-E200・E220・G815・G813・G802 など）」 |
| `Family` | `G850` か `Other` |
| `Find(name)` | 2 つの名前のほか、機種の名前（`PC-G850VS`、`PC-E220` など）と、前の版の設定に入っている名前（`PC-G850V・G850VS`、`PC-E200` など）を正しい側に読み替える。知らない名前は null（画面は「PC-G850 系」にする） |
| `HasFlowSetting` | Format に flow があるか（`G850` だけ）。画面は「それ以外」のときフロー制御を RS/CS に決めて変えられなくする |
| `Bauds` | 選べる速さ（`G850` は 9600 まで、`Other` は 4800 まで） |
| `Defaults` | ［最初の値］。どちらも 1200、8 ビット、CR LF。PC-E200 だけ本体の最初が 7 ビット・CR なので、そのことは手順の文に書く |
| `TextKey`、`BasicKey`、`ShortName` | 手順に出すキーの名前（`Other` は「TEXT（PC-E220 は SHIFT ＋ CAL）」）と、文の中で使う短い名前 |
| `MonitorReadTakesEndOfFile`、`MonitorReadTail` | `R` のあとにファイルの終わりのコードを送るか（`G850` だけ） |

どの値も、エミュレータで各機種の ROM を動かして確かめたものです（[送り受けのアプリ](../tools/29_TRANSFER_APP.md) §29.7）。「それ以外」の機種どうしで違うのは TEXT のキーと最初の設定だけで、送り方は同じでした。そのため画面は 2 択にし、違いは `Guide` の文に並べて書きます（`Steps` の準備の下、`Next` の接続前の行）。

## 13.4 手順の文（Guide.cs）

| 関数 | 使う所 | 中身 |
|---|---|---|
| `Format(model, settings)` | 手順の 2 番 | 本体の Format にする値。flow は `HasFlowSetting` のときだけ |
| `Steps(model, op, settings, image, range, source)` | 左の欄 | 準備、すること、設定の注意、うまくいかないとき |
| `Next(model, op, settings, phase, image, range, result, source)` | 黄色い欄 | 今の段（`Phase`）で次にすること |
| `SettingNotes(model, settings, op)` | 両方 | 速さが機種の外、flow がない機種で RTS/CTS 以外、7 ビットとカナ |

`Phase` は `NotConnected`、`NoFile`、`Ready`、`Sending`、`Sent`、`Waiting`、`Received` です。画面（`MainForm.CurrentPhase`）が今の段を決め、`Guide` の文をそのまま出します。文を直すときは `Guide.cs` だけを直し、テスト（各機種と各することで、キーの名前と Format の項目が入っているか）を動かします。

## 13.5 BASIC と機械語

### BASIC（BasicText.cs）

| 関数 | 中身 |
|---|---|
| `Decode(bytes)` | 読み方を決めて、その名前と一緒に返す。BOM のある UTF-8、U+0800 以上の文字があるか本体にない文字がない UTF-8 は UTF-8。本体にない文字が U+0800 未満だけの UTF-8（é、° など）は、本体のカナが 2 つ並んだもの（ﾃｽ = C3 BD）とも読めるため、7Fh より上のバイトがどれもカナ（A1h〜DFh）なら本体の文字コード、そうでなければ UTF-8 とし、名前にもう一方の読み方を添える。UTF-8 でなく、2 バイト文字のある正しい Shift JIS は Shift JIS（ひらがながなければ、本体の記号を漢字と読んだかもしれないと添える）。残りは本体の文字コードとして 1 バイトずつ読み、PC の文字にないバイト（80h〜FFh）を私用領域の文字 U+F780〜U+F7FF にして、`ToMachine` が元のバイトに戻す |
| `Decode(bytes, reading)` | 画面の「読み方」（`Reading`: 自動、UTF-8、Shift JIS、本体の文字コード）のとおりに読む。自動なら `Decode(bytes)`。UTF-8、Shift JIS として読めないバイトがあれば `FormatException`（右の欄に出る）。アプリが届いたままで保存したファイルは本体の記号が Shift JIS の漢字にも読めることがあり、それを元のバイトのまま送り返すため |
| `ToMachine(text, lineEnd)` | 本体の文字にする。空の行、行番号のない行、本体にない文字は落として `Notes` に書く。ファイルの終わりのコードは付けない（`Sender` が付ける） |
| `FromMachine(bytes, eof)` | PC の文字にする。CR、LF、CR LF を CR LF に、`5Ch` を `\` に、`A1h`〜`DFh` を半角カナに、ほかは `?` |

形は [BASIC のファイルと文字](../tools/24_BASIC_FILES.md) に合わせています。

### 機械語（MachineCode.cs）

`MachineImage` は、塊（番地とバイト列）の並びと、実行の番地（`Start`）を持ちます。

| 作り方 | 実行の番地 |
|---|---|
| `FromAsm(path, includes)` | `AssemblyResult.Start`（`END` の番地） |
| `FromHex(text)` | 開始番地の行（`IntelHex.ReadFile` が種類 `05`、`03` から読む） |
| `FromBin(bytes, address)` | なし（いちばん前の番地） |

`MonitorHex(lineEnd)` は種類 `00` と `01` だけの Intel HEX を作ります。`R` は種類 `05` を受け付けないためです。`UserCommand` は `USER` と、いちばん後ろの番地（`0100h` 未満なら `0100h`）、`InfoText` は `R` が出す `INFO:先頭-終わり` です。

## 13.6 画面（MainForm.cs）

画面の並べ方と COM ポートの開き方は RomDump の画面にそろえています（ファイルの頭に出所を書いています）。

| 動き | 作り |
|---|---|
| 機種を変える | `FillBauds` が速さを機種の範囲にし、外れたら下げてログに出す |
| 形式を変える | 送るものを作り直す（行の終わりが変わるため） |
| ［送る］ | ファイルを読み直してから `Sender.SendAsync`。送っている間は［止める］になる |
| ［受け取る］ | 前の結果を消して待つ。待っていないときに来たデータはログに 1 回だけ知らせて捨てる |
| 受信が止まった | 8 秒データが来ないとき、`W` は `HexReceiver.Flush`、BASIC は届いた分で止める |
| ［保存...］ | BASIC は `.bas`（UTF-8）か `.txt`（届いたまま）。機械語は BIN と、同じ名前の `.ihx` |

`--shot 出力.png [手順 ...]` は、ポートを開かずに画面を絵にします（`Program.cs` の頭に手順の書き方）。ダイアログは出さず、ログに書きます。`G850TRANSFER_HOME` で設定の置き場所を変えられます。

## 13.7 テスト

`tests/G850Transfer.Tests` は 3 つに分かれます。

| 部分 | 確かめること |
|---|---|
| 単体（`Program.cs`） | Intel HEX の読み書き、`MachineImage`（`.asm` の `END`、開始番地の行を送らない、`.txt` の中身での判定）、BASIC の変換、設定とワークエリアの往復、`Sender` と `TextCollector`、各機種の手順の文 |
| エミュレータ（`EndToEnd.cs`） | 7 機種の ROM で（どちらの 2 択で送るかは `PocketModel.Find(機種の名前)` で決める）、最初の設定、`MON` → `USER` → `R`（`.asm`）→ `G` → `W` → `CALL`、TEXT の `Load` → `Save` で同じバイト → `Basic←text` → `RUN`、`Text←basic` → `Save` |
| z88dk（`Z88dk.cs`） | テストの中の C のプログラムを `zcc +g800` で作り、その `.ihx` を PC-G850V の ROM のモニタの `R` に送り、`G` で動かして結果のバイトを見る。`zcc`（`G850_ZCC`、なければ PATH）がなければ飛ばす |

エミュレータの部分は、`g850core.dll`（`G850_CORE`、なければ隣の `Emulator/app`）と ROM（`G850_ROM_DIR`、PC-E220 は `G850_E220_ROM`）がないと飛ばします。キーの押し方と画面の文字の読み方（ROM の字の形と照らす）は `g850dbg` から写したものです。期待値は自分で書いたプログラムとバイト列だけで、ROM の中身は入れていません。

エミュレータのコアの 11 ピンの SIO は、もとは PC-G850 シリーズだけでした。このアプリのために、PC-E200 系（E200、E220、G802、G813）と PC-G815 にも広げています（エミュレータの `src/native/sio.h`、`g850.cpp`、`api.cpp`）。1 ビットの長さは機種の組ごとに、ROM の送る処理の待ちのループを動かして測ったものです。

## 13.8 変更の手順

| したいこと | 直す所 | 確かめ |
|---|---|---|
| 機種を足す | `PocketModel.Find` の名前の一覧と、`EndToEnd.cs` の `Machines`。送り方が 2 つのどちらとも違うなら `PocketFamily` を足し、それを見る所（`Bauds`、`Defaults`、`TextKey`、`MonitorReadTakesEndOfFile`）と画面の一覧を直す | ROM で Format と `R` を確かめ、`EndToEnd.cs` が通ること |
| 手順の文を変える | `Guide.cs` | 単体のテストと、`--shot` で絵を見る |
| 送り方を変える（待ちなど） | `Sender` | 単体のテストとエミュレータのテスト。実機で確かめたら文書の「確かめていない」を直す |
| 新しいファイルの形を読む | `MachineImage.FromFile`、`IsBin` | 単体のテスト |

## まとめ

| 覚えること | 内容 |
|---|---|
| 通信 | `ISioLink`。COM ポートは `SerialPortLink`、テストは `EmulatorLink` |
| 機種の違い | 画面は 2 択。`PocketModel` に集める。値はエミュレータで ROM を動かして確かめたもの。PC-G850VS は実機で転送が動いた（利用者の確認） |
| 画面の文 | `Guide` だけが作る |
| テスト | `Transfer/build.cmd -TestOnly`。コアと ROM がなければエミュレータの部分を飛ばす |

## 次に読むもの

- [送り受けのアプリ](../tools/29_TRANSFER_APP.md): 使い方
- [実機へ送る](../tools/11_TRANSFER.md): `R`、`W`、TEXT の `Sio`
- [テスト、ビルド、配布](05_BUILD_TEST_RELEASE.md): ビルドのスクリプト
