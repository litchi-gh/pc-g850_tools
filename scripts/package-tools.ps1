# Packages g850asm and g850dasm (and, on Windows, G850Disassembler) so that they run without the repository, Git
# or .NET: one archive per system in dist/. Each program is a self-contained single file.
#   powershell -ExecutionPolicy Bypass -File scripts\package-tools.ps1 -Version 0.1.3 [-Runtimes win-x64,linux-x64] [-SkipTests] [-SkipApps]
# With win-x64 it also makes G850Transfer-win-x64.zip and G850RomDump-win-x64.zip (the Windows apps; -SkipApps leaves them out).
# Windows gets a .zip; Linux and macOS get a .tar.gz, written here with the programs' mode 755 (a zip made on
# Windows loses the mode, and the programs would not run). Needs the .NET 10 SDK. Works in Windows PowerShell 5.1.
# リポジトリも Git も .NET もなしに動く g850asm と g850dasm（Windows では G850Disassembler も）を、OS ごとの 1 つのファイルにまとめて dist/ に置く。
# Windows は .zip、Linux と macOS は実行の権限（755）を付けた .tar.gz。名前に版を入れない。SHA256.txt も書く。docs/tools/05〜07 の「取って展開する」（5.2、6.2、7.2）。
# win-x64 のときは、Windows のアプリ G850Transfer と G850RomDump の zip も作る（docs/tools/29、RomDump/README.md）。
param(
    # The number written in README.txt: no default, which would stay behind when the version goes up.
    [Parameter(Mandatory = $true)][string]$Version,
    [string[]]$Runtimes = @('win-x64', 'linux-x64', 'linux-arm64', 'osx-x64', 'osx-arm64'),
    [switch]$SkipTests,
    [switch]$SkipApps
)
$ErrorActionPreference = 'Stop'
# With -File, "-Runtimes a,b" arrives as one string: split it.
$Runtimes = @($Runtimes | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root 'dist'
$work = Join-Path $dist 'work'
# The folder inside every archive: the same name in every version, so that PATH and the docs' paths do not change.
$top = 'pc-g850-tools'
$utf8 = New-Object System.Text.UTF8Encoding($false)

function Invoke-Dotnet([string[]]$Arguments) {
    & dotnet @Arguments
    if ($LASTEXITCODE -ne 0) { throw "dotnet $($Arguments -join ' ') failed" }
}

# The README in the archive: in Japanese, with the lines for this system.
function Get-Readme([string]$Rid) {
    $win = $Rid -like 'win-*'
    $mac = $Rid -like 'osx-*'
    $asm = if ($win) { 'g850asm' } else { './g850asm' }
    $dasm = if ($win) { 'g850dasm' } else { './g850dasm' }
    $lines = @(
        "pc-g850_tools $Version（$Rid）",
        '',
        'SHARP PC-G850 シリーズ（CPU は Z80）のクロスアセンブラ g850asm と、逆アセンブラ g850dasm です。',
        '.NET を中に持った 1 つのファイルなので、展開するだけで動きます（.NET、Git、リポジトリは要りません）。',
        '',
        '■ 入っているもの',
        "  $(if ($win) { 'g850asm.exe' } else { 'g850asm' })           アセンブラ（Z80 の全命令、BIN と Intel HEX の出力）",
        "  $(if ($win) { 'g850dasm.exe' } else { 'g850dasm' })          逆アセンブラ（BIN、Intel HEX、ROM。アセンブルし直せる ASM に戻す）"
    )
    if ($win) { $lines += '  G850Disassembler.exe  逆アセンブラ（画面で使うもの）' }
    $lines += @(
        '  include/              INCLUDE ファイル（ROM の番地の名前 g850.inc、ゲーム用のルーチン game.inc など 18 個。',
        '                        PC-E200 / E220 は e200.inc、PC-G815 は g815.inc）',
        '  examples/sum.asm      試しのソース',
        '  LICENSE               このツールのライセンス（MIT）',
        '  third_party/dotnet/   中に含む .NET のライセンス',
        '',
        '■ 使い方（展開したフォルダで）',
        "  $asm examples/sum.asm                    examples/sum.bin を作る",
        "  $asm prog.asm -f hex                     Intel HEX（prog.ihx）を作る",
        "  $asm prog.asm -I include -o prog.bin     include の g850.inc を INCLUDE できるようにする",
        "  $dasm prog.bin --org 100 -o prog_dis.asm",
        "  $asm --help                              オプションの一覧",
        ''
    )
    if ($win) {
        $lines += @(
            '■ Windows で初めて動かすとき',
            '  インターネットから取ったファイルなので、「Windows によって PC が保護されました」と出ることがあります。',
            '  「詳細情報」→「実行」で動かせます。先に、展開する前の zip を右クリック →「プロパティ」→「許可する」に',
            '  チェックを入れてから展開すると出ません。',
            '  どのフォルダからでも打てるようにするには、展開したフォルダを PATH に足します。',
            ''
        )
    } elseif ($mac) {
        $lines += @(
            '■ macOS で初めて動かすとき',
            '  署名していないプログラムなので、展開したフォルダで次を 1 回打ちます。',
            '    xattr -dr com.apple.quarantine .',
            '    codesign --force --sign - g850asm g850dasm',
            '  1 行目はインターネットから取った印を消し、2 行目はこの Mac の中だけで通る署名を付けます',
            '  （Apple シリコンの Mac は、署名のないプログラムを動かしません）。',
            '  どのフォルダからでも打てるようにするには、展開したフォルダを PATH に足します。',
            ''
        )
    } else {
        $lines += @(
            '■ Linux で動かすとき',
            '  展開したフォルダで ./g850asm --help と打って、使い方が出れば動きます。',
            '  どのフォルダからでも打てるようにするには、展開したフォルダを PATH に足します。',
            ''
        )
    }
    $lines += @(
        '■ もっと詳しく',
        '  https://github.com/litchi-gh/pc-g850_tools の docs/tools（使い方、インストール、レシピ）',
        '  VS Code で書くなら、拡張「PC-G850 開発ツール」にも同じアセンブラが入っています。'
    )
    $nl = if ($win) { "`r`n" } else { "`n" }
    return ($lines -join $nl) + $nl
}

# The README in the zip of a Windows app (G850Transfer, G850RomDump), with the state of the checks on real machines.
function Get-AppReadme([string]$App) {
    $repo = 'https://github.com/litchi-gh/pc-g850_tools'
    if ($App -eq 'G850Transfer') {
        $lines = @(
            "G850Transfer（pc-g850_tools $Version、win-x64）",
            '',
            'PC と SHARP のポケコン（PC-G850 シリーズ、PC-E200 / E220、PC-G815 シリーズ）の間で、BASIC と機械語を',
            '11 ピンの SIO で送り受けする Windows のアプリです。USB シリアルのケーブルでつないで使います。',
            '',
            '■ 実機で確かめたこと',
            '  PC-G850VS の実機で転送が動きました（利用者の確認）。ほかの機種は実機で試していません。',
            '',
            '■ 使い方',
            '  G850Transfer.exe をダブルクリックして開きます。機種、COM ポートを選んで［接続］し、',
            '  「すること」を選んで、黄色い欄と左の手順のとおりに本体と PC を操作します。',
            "  はじめての人向けのガイド（画面の写真つき）: $repo/blob/main/Transfer/docs/GUIDE.md",
            "  くわしい使い方: $repo/blob/main/docs/tools/29_TRANSFER_APP.md"
        )
    } else {
        $lines = @(
            "G850RomDump（pc-g850_tools $Version、win-x64）",
            '',
            'PC-G850 系・PC-E200 系・PC-G800 系のポケコンの内蔵 ROM を 11 ピンの SIO で PC に取り出し、',
            'PC-G850 エミュレータで使える ROM ファイルにする Windows のアプリです。',
            '',
            '■ 実機で確かめたこと',
            '  11 ピンでの送受信は、実機で試していません。確かめたことは次の README にあります。',
            "  $repo/blob/main/RomDump/README.md",
            '',
            '■ 使い方',
            '  G850RomDump.exe をダブルクリックして開きます。本体で打つのは MON、USER0400、R、G100 の 4 つです。',
            "  手順書（画面の写真つき）: $repo/blob/main/RomDump/docs/GUIDE.md",
            '  吸い出した ROM は、公開や配布をしないでください。'
        )
    }
    $lines += @(
        '',
        '■ 入っているもの',
        "  $App.exe             アプリ（.NET を中に持った 1 つのファイル。.NET を入れなくても動きます）",
        '  LICENSE               このアプリのライセンス（MIT）',
        '  third_party/dotnet/   中に含む .NET のライセンス',
        '',
        '■ 初めて動かすとき',
        '  インターネットから取ったファイルなので、「Windows によって PC が保護されました」と出ることがあります。',
        '  「詳細情報」→「実行」で動かせます。先に、展開する前の zip を右クリック →「プロパティ」→「許可する」に',
        '  チェックを入れてから展開すると出ません。'
    )
    return ($lines -join "`r`n") + "`r`n"
}

# A zip whose entries are '<top>/<path>', written entry by entry with '/' (CreateFromDirectory in Windows
# PowerShell 5.1 writes '\' into the names, and the folders would not come apart elsewhere).
function Write-Zip([string]$Out, [string]$Stage, [string]$Top) {
    if (Test-Path -LiteralPath $Out) { Remove-Item -LiteralPath $Out -Force }
    Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
    $zip = [System.IO.Compression.ZipFile]::Open($Out, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
        Get-ChildItem -LiteralPath $Stage -Recurse -File | ForEach-Object {
            $rel = "$Top/" + $_.FullName.Substring($Stage.Length + 1).Replace('\', '/')
            [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel, [System.IO.Compression.CompressionLevel]::Optimal)
        }
    } finally { $zip.Dispose() }
}

# tar (ustar) with gzip, so that the modes are kept. Entries: @{ Name = 'dir/file'; Path = 'C:\...'; Mode = 493 }
function Write-TarGz([string]$OutFile, $Entries, [string]$Top) {
    $fs = [System.IO.File]::Create($OutFile)
    $gz = New-Object System.IO.Compression.GZipStream($fs, [System.IO.Compression.CompressionMode]::Compress)
    try {
        $mtime = [long]([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
        # Every folder above a file, parents first.
        $dirs = @($Entries | ForEach-Object {
            $parts = $_.Name.Split('/')
            for ($i = 1; $i -lt $parts.Length; $i++) { ($parts[0..($i - 1)] -join '/') }
        }) + @($Top) | Sort-Object -Unique
        $all = @($dirs | Where-Object { $_ } | ForEach-Object { @{ Name = "$_/"; Path = $null; Mode = 493 } }) + @($Entries)
        foreach ($e in $all) {
            $bytes = if ($e.Path) { [System.IO.File]::ReadAllBytes($e.Path) } else { [byte[]]@() }
            $h = New-Object byte[] 512
            $nameBytes = [System.Text.Encoding]::ASCII.GetBytes($e.Name)
            if ($nameBytes.Length -gt 99) { throw "name too long for tar: $($e.Name)" }
            [Array]::Copy($nameBytes, 0, $h, 0, $nameBytes.Length)
            $put = { param($text, $offset) $b = [System.Text.Encoding]::ASCII.GetBytes($text); [Array]::Copy($b, 0, $h, $offset, $b.Length) }
            & $put ([Convert]::ToString($e.Mode, 8).PadLeft(7, '0') + "`0") 100
            & $put ('0000000' + "`0") 108
            & $put ('0000000' + "`0") 116
            & $put ([Convert]::ToString([long]$bytes.Length, 8).PadLeft(11, '0') + "`0") 124
            & $put ([Convert]::ToString($mtime, 8).PadLeft(11, '0') + "`0") 136
            & $put '        ' 148
            $h[156] = if ($e.Path) { [byte][char]'0' } else { [byte][char]'5' }
            & $put ("ustar`0" + '00') 257
            $sum = 0; foreach ($b in $h) { $sum += $b }
            & $put ([Convert]::ToString($sum, 8).PadLeft(6, '0') + "`0 ") 148
            $gz.Write($h, 0, 512)
            if ($bytes.Length -gt 0) {
                $gz.Write($bytes, 0, $bytes.Length)
                $pad = (512 - ($bytes.Length % 512)) % 512
                if ($pad) { $gz.Write((New-Object byte[] $pad), 0, $pad) }
            }
        }
        $end = New-Object byte[] 1024
        $gz.Write($end, 0, $end.Length)
    } finally { $gz.Dispose(); $fs.Dispose() }
}

Push-Location -LiteralPath $root
try {
    if (-not $SkipTests) {
        Invoke-Dotnet @('run', '--project', 'Assembler/tests/G850Assembler.Tests', '-c', 'Release')
        Invoke-Dotnet @('run', '--project', 'DisAssembler/tests/G850Disassembler.Tests', '-c', 'Release')
    }
    # Archives of an earlier run would go into SHA256.txt and onto the release beside the new ones.
    Get-ChildItem -LiteralPath $dist -File -ErrorAction SilentlyContinue | Remove-Item
    New-Item -ItemType Directory -Force $dist | Out-Null
    foreach ($rid in $Runtimes) {
        $win = $rid -like 'win-*'
        # No version in the name, so that releases/latest/download/<name> always gives the newest (as in pc-e500_tools).
        $name = "pc-g850-tools-$rid"
        $stage = Join-Path $work $name
        if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
        New-Item -ItemType Directory -Force $stage | Out-Null
        $common = @('-c', 'Release', '-r', $rid, '--self-contained', 'true', '-p:PublishSingleFile=true', '-p:DebugType=None', '-o', $stage)
        Invoke-Dotnet (@('publish', 'Assembler/src/G850Assembler.Cli') + $common)
        Invoke-Dotnet (@('publish', 'DisAssembler/src/G850Disassembler.Cli') + $common)
        if ($win) { Invoke-Dotnet (@('publish', 'DisAssembler/src/G850Disassembler.Gui') + $common) }
        Get-ChildItem -LiteralPath $stage -Filter *.pdb | Remove-Item -Force
        New-Item -ItemType Directory -Force (Join-Path $stage 'include'), (Join-Path $stage 'examples'), (Join-Path $stage 'third_party/dotnet') | Out-Null
        # All 18 INCLUDE files of the extension (g850.inc, e200.inc and g815.inc are copies of Assembler/include).
        Copy-Item 'VSCodeExtensions/pc-g850-devtools/inc/*.inc' (Join-Path $stage 'include')
        Copy-Item 'Assembler/examples/sum.asm' (Join-Path $stage 'examples')
        Copy-Item 'LICENSE' $stage
        Copy-Item 'third_party/dotnet/DOTNET-LICENSE.txt', 'third_party/dotnet/DOTNET-THIRD-PARTY-NOTICES.txt' (Join-Path $stage 'third_party/dotnet')
        if ($win) { Copy-Item 'third_party/dotnet/WINDOWSDESKTOP-LICENSE.txt' (Join-Path $stage 'third_party/dotnet') }
        [System.IO.File]::WriteAllText((Join-Path $stage 'README.txt'), (Get-Readme $rid), $utf8)

        if ($win) {
            $out = Join-Path $dist "$name.zip"
            Write-Zip $out $stage $top
        } else {
            $out = Join-Path $dist "$name.tar.gz"
            $entries = Get-ChildItem -LiteralPath $stage -Recurse -File | ForEach-Object {
                $rel = $_.FullName.Substring($stage.Length + 1).Replace('\', '/')
                $exec = $rel -in @('g850asm', 'g850dasm')
                @{ Name = "$top/$rel"; Path = $_.FullName; Mode = $(if ($exec) { 493 } else { 420 }) }
            }
            Write-TarGz $out $entries $top
        }
        '{0}  {1:N1} MB' -f $out, ((Get-Item -LiteralPath $out).Length / 1MB)
    }
    # The Windows apps: one zip each, with the folder of the app's name inside.
    if (($Runtimes -contains 'win-x64') -and -not $SkipApps) {
        $apps = @(
            @{ Name = 'G850Transfer'; Project = 'Transfer/src/G850Transfer.Gui'; Tests = 'Transfer/tests/G850Transfer.Tests' },
            @{ Name = 'G850RomDump'; Project = 'RomDump/src/G850RomDump.Gui'; Tests = 'RomDump/tests/G850RomDump.Tests' }
        )
        foreach ($app in $apps) {
            if (-not $SkipTests) { Invoke-Dotnet @('run', '--project', $app.Tests, '-c', 'Release') }
            $stage = Join-Path $work "$($app.Name)-win-x64"
            if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
            New-Item -ItemType Directory -Force $stage, (Join-Path $stage 'third_party/dotnet') | Out-Null
            Invoke-Dotnet @('publish', $app.Project, '-c', 'Release', '-r', 'win-x64', '--self-contained', 'true', '-p:PublishSingleFile=true', '-p:IncludeNativeLibrariesForSelfExtract=true', '-p:DebugType=None', '-o', $stage)
            Get-ChildItem -LiteralPath $stage -File | Where-Object { $_.Name -ne "$($app.Name).exe" } | Remove-Item -Force
            Copy-Item 'LICENSE' $stage
            Copy-Item 'third_party/dotnet/DOTNET-LICENSE.txt', 'third_party/dotnet/DOTNET-THIRD-PARTY-NOTICES.txt', 'third_party/dotnet/WINDOWSDESKTOP-LICENSE.txt' (Join-Path $stage 'third_party/dotnet')
            [System.IO.File]::WriteAllText((Join-Path $stage 'README.txt'), (Get-AppReadme $app.Name), $utf8)
            $out = Join-Path $dist "$($app.Name)-win-x64.zip"
            Write-Zip $out $stage $app.Name
            '{0}  {1:N1} MB' -f $out, ((Get-Item -LiteralPath $out).Length / 1MB)
        }
    }
    Remove-Item -LiteralPath $work -Recurse -Force
    # SHA256.txt for every archive in dist/ (the sha256sum format), to attach to the release.
    $sums = Get-ChildItem -LiteralPath $dist -File | Where-Object { $_.Name -like 'pc-g850-tools-*' -or $_.Name -like 'G850*-win-x64.zip' } | Sort-Object Name | ForEach-Object {
        '{0}  {1}' -f (Get-FileHash -Algorithm SHA256 -LiteralPath $_.FullName).Hash.ToLowerInvariant(), $_.Name
    }
    [System.IO.File]::WriteAllText((Join-Path $dist 'SHA256.txt'), (($sums -join "`n") + "`n"), $utf8)
    Join-Path $dist 'SHA256.txt'
} finally { Pop-Location }
