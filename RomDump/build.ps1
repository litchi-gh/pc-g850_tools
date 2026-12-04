# Runs the tests and makes app/G850RomDump.exe (Windows only: it uses WinForms and the serial port).
param([switch]$TestOnly)
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
    dotnet run --project tests/G850RomDump.Tests -c Release
    if ($LASTEXITCODE -ne 0) { throw 'RomDump tests failed' }
    dotnet run --project ../Assembler/tests/G850Assembler.Tests -c Release
    if ($LASTEXITCODE -ne 0) { throw 'Assembler tests failed' }
    if (-not $TestOnly) {
        dotnet publish src/G850RomDump.Gui -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:DebugType=None -o app
        if ($LASTEXITCODE -ne 0) { throw 'GUI publish failed' }
    }
} finally { Pop-Location }
