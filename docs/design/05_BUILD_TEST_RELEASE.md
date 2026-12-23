# 5. テスト、ビルド、配布

この章はツールのソースを直す人が、ツールを作り、確かめ、配るまでの手順です。どのテストが何を守っているかを知っておくと、直したあとに「どこまで動かせば安心か」を自分で決められます。ビルドのスクリプトの中身、実行ファイルの形、版の上げ方、文書の確かめ方もここにまとめます。ツールを使うだけの人は、作ってある配布物を展開して使います（[Windows](../tools/05_INSTALL_WINDOWS.md)、[Linux](../tools/06_INSTALL_LINUX.md)、[macOS](../tools/07_INSTALL_MACOS.md) のインストールの章）。この章の手順は要りません。

[目次へ戻る](README.md)

## この章で分かること

- 何を入れれば、どの OS で何を作れるか、ソースの取り方
- `build.cmd` / `build.ps1` / `build.sh` が何をしているか
- 2 つのテストのプロジェクトが何を確かめているか、何件あるか
- `Directory.Build.props` の `PathMap` の意味
- 自己完結型の 1 ファイルの実行ファイルと、`app\` の中身
- 版の番号の場所と、配る前にすること（配布物を作る `scripts/package-tools.ps1`）
- 文書のリンクと Mermaid の確かめ方

## 5.1 必要なもの

| 対象 | 必要なもの |
|---|---|
| ビルドとテスト | .NET 10 SDK（この章は 10.0.402 で確かめた） |
| Windows のスクリプト | Windows PowerShell 5.1（Windows に入っているもの）。`build.cmd` が呼ぶ |
| Linux、macOS のスクリプト | `sh` と `uname` |

| できること | Windows | Linux | macOS |
|---|---|---|---|
| アセンブラのテストと `g850asm` | ○（`build.cmd`） | ○（`build.sh`） | ○（`build.sh`） |
| 逆アセンブラのテストと `g850dasm` | ○ | ○ | ○ |
| `G850Disassembler`（画面） | ○ | −（Windows Forms） | − |
| ほかの OS 用の `g850asm` `g850dasm` を作る | ○（`-Runtime`） | −（スクリプトにない） | − |

### 入れ方とソースの取り方

| OS | .NET 10 SDK と Git の入れ方 |
|---|---|
| Windows | `winget install --id Microsoft.DotNet.SDK.10 -e` と `winget install --id Git.Git -e`。入れたらターミナルを開き直す |
| Ubuntu など | `sudo apt install -y git dotnet-sdk-10.0`。パッケージがないときは、Microsoft の `dotnet-install.sh`（`--channel 10.0`）でホームフォルダに入れる |
| macOS | Git は `xcode-select --install`。.NET は Microsoft のページの SDK のインストーラー（Apple シリコンは Arm64、Intel は x64） |

`dotnet --list-sdks` に `10.` で始まる行が出れば使えます（Windows で実験）。ソースは `git clone <リポジトリの URL> pc-g850_tools` で取り、そのフォルダで 5.3 と 5.6 のスクリプトを動かします。

## 5.2 Directory.Build.props

リポジトリの根の `Directory.Build.props` は、その下のすべてのプロジェクト（`*.csproj`）に自動で読み込まれます。

| 設定 | 値 | 意味 |
|---|---|---|
| `PathMap` | `$(MSBuildThisFileDirectory)=/_/` | コンパイラが DLL や EXE に書き込むソースのパス（例外の情報、デバッグ情報）を、リポジトリのフォルダから `/_/` に書き換える |
| `Deterministic` | `true` | 同じソースからは同じバイト列ができるようにする |

ビルドした PC のフォルダには、ふつう利用者の名前が入っています。`PathMap` がないと、配った EXE の中にその名前が残ります。手元で作った 3 つの EXE（`g850asm.exe`、`g850dasm.exe`、`G850Disassembler.exe`）を調べると、利用者の名前は 1 つもなく、`/_/` で始まるパスだけが入っていました（実験）。

この設定を消したり、`PathMap` を上書きするプロジェクトを足したりしないでください。新しいプロジェクトはリポジトリの中に置けば、自動でこの設定が効きます。

## 5.3 ビルドのスクリプト

各道具のフォルダ（`Assembler`、`DisAssembler`）に 3 つずつあります（`Transfer`、`RomDump` にも `build.cmd` と `build.ps1` があります。`Transfer` は [13 章](13_TRANSFER_APP.md)）。

| ファイル | 中身 |
|---|---|
| `build.cmd` | `powershell -NoProfile -ExecutionPolicy Bypass -File build.ps1` に引数をそのまま渡し、終了コードを返す。PowerShell の実行ポリシーに関係なく動かすための入口 |
| `build.ps1` | テストを動かし、通れば `dotnet publish` で実行ファイルを作る。引数は `-TestOnly` と `-Runtime` |
| `build.sh` | Linux、macOS 用。`uname` で OS と CPU を調べ、テスト、`dotnet publish` の順に動く。引数は `--test-only` |

### build.ps1 の流れ

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  A["フォルダを移る"] --> T1["dotnet run テスト<br>（-c Release）"]
  T1 -- 失敗 --> F["Tests failed で止まる"]
  T1 -- 通る --> Q{"-TestOnly か"}
  Q -- はい --> E["終わり"]
  Q -- いいえ --> P["dotnet publish CLI"]
  P --> G{"逆アセンブラで<br>Windows 用か"}
  G -- はい --> PG["dotnet publish GUI"]
  G -- いいえ --> E
  PG --> E
```

| | `Assembler\build.ps1` | `DisAssembler\build.ps1` |
|---|---|---|
| 動かすテスト | `tests/G850Assembler.Tests` | `tests/G850Disassembler.Tests`、続けて `../Assembler/tests/G850Assembler.Tests` |
| 失敗のメッセージ | `Tests failed` | `Disassembler tests failed`、`Assembler tests failed` |
| 作るもの | `src/G850Assembler.Cli` | `src/G850Disassembler.Cli`。`-Runtime` が `win-` で始まれば `src/G850Disassembler.Gui` も |
| 出力先 | `-Runtime` が `win-x64`（既定）なら `app`、ほかは `app/<RID>` | 同じ |

逆アセンブラがアセンブラのテストも動かすのは、照合にアセンブラを使うからです（[1.2](01_ARCHITECTURE.md#12-依存の向き)）。

`dotnet publish` に渡しているオプションは次のとおりです。

| オプション | 意味 |
|---|---|
| `-c Release` | 最適化した版 |
| `-r <RID>` | どの OS と CPU 用か（`win-x64`、`linux-x64`、`linux-arm64`、`osx-x64`、`osx-arm64`） |
| `--self-contained true` | .NET の実行環境を中に含める。.NET を入れていない PC でも動く |
| `-p:PublishSingleFile=true` | 1 つのファイルにまとめる |
| `-p:DebugType=None` | `.pdb`（デバッグ情報）を作らない |
| `-o app` など | 出力先 |

### build.sh

| `uname -s`-`uname -m` | RID |
|---|---|
| `Linux-x86_64` | `linux-x64` |
| `Linux-aarch64` | `linux-arm64` |
| `Darwin-x86_64` | `osx-x64` |
| `Darwin-arm64` | `osx-arm64` |
| そのほか | `build.sh: unknown system` で終了コード 2 |

`set -e` なので、テストが失敗するとそこで止まります。出力先は RID によらず `app` です（`app/g850asm`、`app/g850dasm`）。逆アセンブラの `build.sh` は画面版を作りません。引数は 1 つ目だけを見ます。

## 5.4 プロジェクトと実行ファイル

### プロジェクトの設定

| プロジェクト | 種類 | 主な設定 |
|---|---|---|
| `G850Assembler.Core`、`G850Disassembler.Core` | ライブラリ | `net10.0` |
| `G850Assembler.Cli` | `Exe`、名前 `g850asm` | `net10.0`、`InvariantGlobalization` |
| `G850Disassembler.Cli` | `Exe`、名前 `g850dasm` | `net10.0`、`InvariantGlobalization` |
| `G850Disassembler.Gui` | `WinExe`、名前 `G850Disassembler` | `net10.0-windows`、`UseWindowsForms` |
| 2 つのテスト | `Exe` | `net10.0`、`InvariantGlobalization` |

どのプロジェクトも `Nullable`（null の扱いの検査）、`ImplicitUsings`、`TreatWarningsAsErrors`（警告もエラーにする）を有効にしています。警告が 1 つでも出るとビルドが止まるので、直したら警告も消します。

`InvariantGlobalization` は、国や言語の設定によって数や文字の扱いが変わらないようにする設定で、実行ファイルも小さくなります。Shift-JIS などの文字コードは別の部品（`CodePagesEncodingProvider`）なので、この設定でも `--encoding shift_jis` は使えます。

### 自己完結型の 1 ファイル

| 実行ファイル | 大きさ（手元の `win-x64`） |
|---|---|
| `g850asm.exe` | 約 74 MB |
| `g850dasm.exe` | 約 74 MB |
| `G850Disassembler.exe` | 約 116 MB（Windows Forms を含む） |

.NET の実行環境をまるごと含むので大きくなります。その代わり、利用者は .NET を入れずに使えます。GitHub の 1 ファイルの上限を超えるので、リポジトリには入れません（`.gitignore`）。

### app\ の中身

| ファイル | リポジトリ | 作るもの |
|---|---|---|
| `Assembler/app/README.md` | 入れる | 人（「`build.cmd` で作る」の案内） |
| `Assembler/app/g850asm.exe` | 入れない | `Assembler\build.cmd` |
| `Assembler/app/g850asm` | 入れない | `Assembler/build.sh` |
| `Assembler/app/<RID>/` | 入れない | `Assembler\build.cmd -Runtime <RID>` |
| `DisAssembler/app/README.md` | 入れる | 人 |
| `DisAssembler/app/g850dasm.exe`、`G850Disassembler.exe` | 入れない | `DisAssembler\build.cmd` |
| `DisAssembler/app/g850dasm` | 入れない | `DisAssembler/build.sh` |
| `DisAssembler/app/<RID>/` | 入れない | `DisAssembler\build.cmd -Runtime <RID>` |

フォルダの `g850asm.cmd`、`g850dasm.cmd` は `app\` の EXE に引数を渡して終了コードを返すだけ、`G850Disassembler.cmd` は画面版を `start` で開くだけです。

## 5.5 テスト

| 対象 | Windows | Linux、macOS | 件数 |
|---|---|---|---|
| アセンブラ | `.\Assembler\build.cmd -TestOnly` | `sh Assembler/build.sh --test-only` | 990 |
| 逆アセンブラ（とアセンブラ） | `.\DisAssembler\build.cmd -TestOnly` | `sh DisAssembler/build.sh --test-only` | 137（続けてアセンブラの 990） |

件数は 2026-12-04 に、Windows で下の 2 つのテストのプロジェクトを動かして確かめました（`PASS: 990 checks`、`PASS: 137 checks`）。`-TestOnly` と `--test-only` は「テストだけを動かし、実行ファイルは作らない」という意味です。テストのプロジェクトを直接動かすこともできます。

```text
dotnet run --project Assembler/tests/G850Assembler.Tests -c Release
dotnet run --project DisAssembler/tests/G850Disassembler.Tests -c Release
```

テストは xUnit などのライブラリを使わない、ただのコンソールのプログラムです。`Check` が 1 件ずつ数え、失敗すると例外で止まり、終了コードが 0 でなくなります。`build.ps1` は終了コードを見て止まります。だから、失敗は最初の 1 件しか出ません。

### 何が何を守っているか

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%
flowchart TD
  Z["ザイログの命令表<br>（書き下した文字列）"] --> AT["G850Assembler.Tests<br>golden vector"]
  AT --> ENC["InstructionEncoder"]
  ENC --> DT["G850Disassembler.Tests<br>照合、RoundTrip"]
  W["書き下した<br>デコードの期待値"] --> DT
  DT --> DEC["Decoder"]
```

| テスト | 守っているもの | 中身 |
|---|---|---|
| アセンブラ | 命令の符号、式、疑似命令、出力、エラー、内蔵アセンブラの書式 | 基本の頁 252、`ED` の頁 58、`CB` の頁 488、IX と別の書き方 65、疑似命令と出力 16、エラー 29、内蔵アセンブラの書式 82（[2.10](02_ASSEMBLER.md#210-テスト)） |
| 逆アセンブラ | デコードの文字列、照合と `DB`、往復、入力の形式 | 1 命令ずつ 41、`DB` になるもの、全オペコードと 48 KB の乱数の往復、端の場合、Intel HEX、ROM の頁（[3.8](03_DISASSEMBLER.md#38-テスト)） |

golden vector（期待するバイト列）は、プログラムの出力からではなく命令表から書き起こします。出力を写すと、誤りもそのまま正解になるからです。

### 直したときに動かすもの

| 直したもの | 動かすもの |
|---|---|
| `Assembler/src` | アセンブラのテスト、逆アセンブラのテスト（照合と往復に効くため） |
| `DisAssembler/src/G850Disassembler.Core` | 逆アセンブラのテスト |
| `DisAssembler/src/G850Disassembler.Cli` | テストのほかに、実際に `g850dasm` を動かす（CLI のテストはない） |
| `DisAssembler/src/G850Disassembler.Gui` | ビルドして画面で確かめる（画面のテストはない） |
| `Assembler/include/g850.inc` | [4.6](04_INCLUDE_FILES.md#46-確かめ方) の手順 |
| `docs/` | [5.9](#59-文書の確かめ方) |

CLI のプログラム（オプション、出力の保護、ファイル名）には自動テストがありません。直したら `dotnet run --project Assembler/src/G850Assembler.Cli -- 引数` などで動かし、終了コードと出力を確かめます。

## 5.6 Linux と macOS で作る

```sh
sh Assembler/build.sh
sh DisAssembler/build.sh
```

| コマンド | 何をするか | できるもの |
|---|---|---|
| 1 行目 | アセンブラのテストを動かし、通れば実行ファイルを作る | `Assembler/app/g850asm` |
| 2 行目 | 逆アセンブラとアセンブラのテストを動かし、通れば CLI を作る | `DisAssembler/app/g850dasm` |

- `.sh` は `.gitattributes` で LF に決めてあります。CR LF になると Linux や macOS で動きません。
- `sh build.sh` と打てば、実行の印（`chmod +x`）がなくても動きます。
- Windows で `-Runtime linux-x64` などを付けて作ったものを Linux にコピーしたときは、`chmod +x` で実行の印を付けます。
- macOS（Apple Silicon）は署名のない実行ファイルを動かしません。自分の Mac の `build.sh` で作ったものは、そのまま動くはずです。Windows で作った配布物は、利用者が `codesign --sign -` で署名を付けます（5.7 の「配布物」）。
- この章の手順は Windows で確かめました。Linux と macOS での `build.sh` の実行は、この章を書いた時点では確かめていません。

## 5.7 版の上げ方

版の番号は 2 つの CLI の `Program.cs` に、それぞれ 2 か所あります。

| ファイル | 場所 | 今の値 |
|---|---|---|
| `Assembler/src/G850Assembler.Cli/Program.cs` | `--version` の行（`g850asm 0.1.3 (Z80)`）と `--help` の 1 行目 | 0.1.3 |
| `DisAssembler/src/G850Disassembler.Cli/Program.cs` | `--version` の行（`g850dasm 0.1.3 (Z80)`）と `--help` の 1 行目 | 0.1.3 |

`*.csproj` には `Version` を書いていません（.NET の既定の 1.0.0.0 のまま）。画面版は版の番号を表示しません。変更の記録はリポジトリの直下の `CHANGELOG.md` に書きます（`G850Transfer`、`G850RomDump`、`g850asm`、`g850dasm`、`G850Disassembler`。VS Code 拡張は拡張の `CHANGELOG.md`。[12 章](12_EXTENSION_BUILD_TEST_RELEASE.md)）。直したことは「未公開」の節に書き足します。

### 配る前に

1. 2 つの `Program.cs` の 4 か所の番号を上げる（`grep -n "0.1.3"` で探す）。`CHANGELOG.md` の「未公開」の見出しを版の番号と日付にする。
2. `.\Assembler\build.cmd`、`.\DisAssembler\build.cmd` でテストと実行ファイルを作る。
3. `g850asm --version`、`g850dasm --version` で番号を確かめる。
4. `Assembler/examples/sum.asm` をアセンブルし、`examples` の `.bin` `.ihx` `.lst` `.sym` と同じになるかを見る（違えば、出力の形が変わった理由を確かめ、例を作り直す）。テキストの出力の改行は OS のもの（Windows は CR LF）なので、比べるのは同じ OS で作ったものどうしにする。
5. 逆アセンブラで `sum.bin` を戻し、アセンブルし直して同じバイト列になるかを見る。
6. 配布物を作る（下の「配布物」）。

### 配布物

利用者に配るものは、Windows で `scripts\package-tools.ps1` を動かして作ります。

```powershell
powershell -ExecutionPolicy Bypass -File scripts\package-tools.ps1 -Version 0.1.3
```

`-Version` は省けません（`README.txt` に書く版の番号で、既定の値を置くと版を上げるときに直し忘れるためです）。アセンブラと逆アセンブラのテストを動かし、通れば `dist\` の前のファイルを消してから 5 つを作ります。前のものを消すのは、`SHA256.txt` とリリースに古いファイルが混ざらないようにするためです。win-x64 を作るときは、Windows のアプリ `G850Transfer` と `G850RomDump` のテストも動かし、それぞれの zip も作ります。最後に、全部の SHA-256 を並べた `SHA256.txt` を書きます。テストを飛ばすときは `-SkipTests`、作る種類を絞るときは `-Runtimes win-x64,linux-x64`、アプリの zip を作らないときは `-SkipApps` を付けます。

| ファイル | 中身 |
|---|---|
| `pc-g850-tools-win-x64.zip` | `g850asm.exe`、`g850dasm.exe`、`G850Disassembler.exe` |
| `pc-g850-tools-linux-x64.tar.gz`、`linux-arm64`、`osx-x64`、`osx-arm64` | `g850asm`、`g850dasm`（実行してよい印 755 を付けたもの） |
| `G850Transfer-win-x64.zip` | 送り受けのアプリ `G850Transfer.exe`（中のフォルダは `G850Transfer`） |
| `G850RomDump-win-x64.zip` | ROM を吸い出すアプリ `G850RomDump.exe`（中のフォルダは `G850RomDump`） |

アセンブラと逆アセンブラの 5 つは、中の 1 つのフォルダ `pc-g850-tools` に、実行ファイル、`include/`（拡張の `inc/*.inc` の 18 個）、`examples/sum.asm`、`README.txt`（スクリプトが書く）、`LICENSE`、`third_party/dotnet/`（中に含む .NET のライセンス）を入れます。ファイルの名前にもフォルダの名前にも版を入れません。ファイルの名前は、インストールの章が `releases/latest/download/` のアドレスでいつも最新を取れるように、フォルダの名前は、新しくしても PATH とインストールの章のパスが変わらないようにするためです。ROM やエミュレータは入れません。

アプリの zip には、`exe`（.NET を中に持つ 1 つのファイル。`build.cmd` と同じ発行の設定）、`README.txt`（スクリプトが書く。実機で確かめたことと、ガイドの場所）、`LICENSE`、`third_party/dotnet/`（Windows デスクトップのライセンスも）を入れます。2 つの zip を展開して、どちらの exe も窓が開くことを確かめました（実験、2026-12-05）。11 ピンでの送り受けは、この zip の exe では試していません。

| 決まり | 理由 |
|---|---|
| zip の中の名前は `/` で区切る | Windows PowerShell 5.1 の `CreateFromDirectory` は `\` で書き、Windows 以外で展開するとフォルダに分かれない。スクリプトは 1 つずつ `/` で書く |
| Linux と macOS は tar.gz | Windows で作った zip には実行してよい印が残らない。スクリプトが tar の見出しに 755 を書く |
| macOS 用には署名がない | 利用者が `xattr` と `codesign --sign -` を打つ（[7.2](../tools/07_INSTALL_MACOS.md#72-取って展開する)）。Mac では確かめていない |

win-x64 は Windows で、linux-x64 は WSL の Ubuntu で、展開して動くことを確かめました（実験、2026-12-05）。linux-arm64 と macOS 用は動かしていません。できたものは、拡張の VSIX と一緒に [Releases](https://github.com/litchi-gh/pc-g850_tools/releases) に付けます（[12.5 公開する](12_EXTENSION_BUILD_TEST_RELEASE.md#公開する)）。`dist/` はリポジトリに入れません（`.gitignore`）。

### リポジトリに入れないもの

| 入れないもの | `.gitignore` | 理由 |
|---|---|---|
| `bin/` `obj/` `*.user` `.vs/` | ○ | ビルドで作れる |
| `app/*.exe`、`app/*.pdb`、`app/g850asm`、`app/g850dasm`、`app/*/` | ○ | 大きい。ビルドで作れる |
| `Assembler/tmp/`、`DisAssembler/tmp/`、`Assembler/tests/output/` | ○ | 作業用 |
| `/.claude/*`、`/.vscode/` | ○ | 個人の環境（PC のパスを含む） |
| ROM、ROM を逆アセンブルした出力 | − | 配れない。リポジトリの外で扱う（`AGENTS.md`） |

## 5.8 改行と文字コード

| 種類 | 決まり | 理由 |
|---|---|---|
| `.cs`、`.md`、`.inc`、`.asm` など | UTF-8（BOM なし）、LF | |
| `.sh` | LF（`.gitattributes` で固定） | CR LF だと Linux、macOS で動かない |
| `.cmd` | CR LF（`.gitattributes` で固定） | LF だと `cmd.exe` がラベルや `goto` を読み違えることがある |

Windows PowerShell 5.1 の `Get-Content` / `Set-Content` でソースや文書を書き換えないでください。既定の文字コードが UTF-8 でないので、日本語が壊れます。

## 5.9 文書の確かめ方

文書の決まり（章の形、根拠の書き方）は `docs/README.md` と `AGENTS.md` にあります。文書を直したら、次を確かめます。自動のテストはないので、検索の道具や小さなスクリプトで調べます（スクリプトはリポジトリに入れていません）。

| 確かめること | やり方 |
|---|---|
| リンクの先がある | リンクの相対パスを、そのファイルのフォルダから見てファイルがあるか |
| 見出しへのリンク | `#` の後ろが、行き先のファイルの見出しから作った名前と同じか。名前は GitHub の作り方で、英字を小文字にし、記号（`.` や全角の括弧も）を消し、空白を `-` にする。例: `## 2.10 テスト` → `#210-テスト` |
| コードの囲み | バッククォート 3 つの囲みの数が偶数か |
| 個人の情報 | 人の名前、メールアドレス、PC のパス（利用者のフォルダの名前を含むもの）がないか |
| 改行 | CR LF が混ざっていないか |
| ROM の中身 | 逆アセンブルの並び、16 進のダンプ、フォントのドットを載せていないか |

まだ書かれていない章へのリンクは、名前の一覧（`docs` の各 README）にある名前で張ってあれば、そのままにします。

### Mermaid

| 決まり | 内容 |
|---|---|
| 1 行目 | `%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false, "wrappingWidth": 1000}}}%%`。GitHub が HTML のラベルの日本語を途中で切るため |
| 改行 | ラベルの中は `<br>` でだけ改行する |
| ラベル | 日本語や記号を含むラベルは `["…"]` で囲む。`"` は中に書かない |
| 画像 | 画像ファイルは作らない。図は Mermaid で書く（SVG は後で `docs/images` に別に描く） |

Mermaid の書き間違いは、GitHub に上げて表示を見るのがいちばん確かです。手元では、Mermaid を表示できるプレビュー（VS Code の拡張や、`@mermaid-js/mermaid-cli` の `mmdc`）で確かめられます。この章の図は、手元ではそうした道具で描いて確かめてはいません。

## 5.10 よくある失敗

| 症状 | 原因 |
|---|---|
| `build.cmd` が `Tests failed` | テストの 1 件目の失敗で止まる。出た `expected … got …` や `wrong error` の行の入力と期待値を見る |
| 警告でビルドが止まる | `TreatWarningsAsErrors`。null の扱い（`Nullable`）の警告が多い |
| `dotnet` が見つからない、版が違う | .NET 10 SDK が入っていない。`dotnet --version` で確かめる |
| 逆アセンブラのテストが、アセンブラを直したあとに失敗する | 符号化が変わり、照合や往復が崩れた。アセンブラのテストだけでは見つからない |
| Linux で `build.sh` が動かない | 改行が CR LF になった |
| 日本語が化ける | ソースや文書を UTF-8 以外で書き直した |
| EXE が古いまま | `-TestOnly` で動かした。実行ファイルを作るには付けずに動かす |

## まとめ

| 覚えること | 内容 |
|---|---|
| ビルド | `build.cmd` / `build.sh` はテストが先。通らないと実行ファイルを作らない |
| テスト | アセンブラ 990 件、逆アセンブラ 137 件。逆アセンブラはアセンブラのテストも動かす |
| 実行ファイル | 自己完結型の 1 ファイル。`app\` に作り、リポジトリには入れない |
| `PathMap` | 配る EXE に PC のフォルダ名を残さない |
| 版 | 2 つの `Program.cs` の 4 か所 |

## 次に読むもの

- [全体の構造](01_ARCHITECTURE.md#14-どこを直せばよいか): 変更と、直す場所の表
- [アセンブラ](02_ASSEMBLER.md#210-テスト): アセンブラのテストの中身
- [逆アセンブラ](03_DISASSEMBLER.md#38-テスト): 逆アセンブラのテストの中身
