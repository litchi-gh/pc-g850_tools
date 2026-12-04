# Runs the tests and makes app/G850Transfer.exe (Windows only: it uses WinForms and the serial port).
# The tests also run the transfers on the PC-G850 emulator's core when Emulator/app/g850core.dll and the ROMs are
# found (or G850_CORE, G850_ROM_DIR, G850_E220_ROM); otherwise that part is skipped.
param([switch]$TestOnly)
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
    dotnet run --project tests/G850Transfer.Tests -c Release
    if ($LASTEXITCODE -ne 0) { throw 'Transfer tests failed' }
    if (-not $TestOnly) {
        dotnet publish src/G850Transfer.Gui -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:DebugType=None -o app
        if ($LASTEXITCODE -ne 0) { throw 'GUI publish failed' }
    }
} finally { Pop-Location }
