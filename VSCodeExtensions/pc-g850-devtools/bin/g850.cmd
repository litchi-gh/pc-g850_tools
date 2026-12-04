@echo off
rem Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/bin/e500.cmd (2026-12-01) and made over for the PC-G850 (Z80).
rem The extension from a command line. Runs on Node.js, or on the one inside VS Code.
rem The arguments stay out of ( ) blocks: a parenthesis in one would end the block.
setlocal
rem node.exe of PATH, and not of the folder one happens to be in.
set "G850_NODE="
for %%I in (node.exe) do set "G850_NODE=%%~$PATH:I"
if not defined G850_NODE goto vscode
"%G850_NODE%" "%~dp0..\out\cli\main.js" %*
exit /b %errorlevel%

:vscode
set "G850_CODE=%LOCALAPPDATA%\Programs\Microsoft VS Code\Code.exe"
if not exist "%G850_CODE%" set "G850_CODE=%ProgramFiles%\Microsoft VS Code\Code.exe"
if not exist "%G850_CODE%" (
  echo Node.js or VS Code is needed. 1>&2
  exit /b 2
)
set ELECTRON_RUN_AS_NODE=1
"%G850_CODE%" "%~dp0..\out\cli\main.js" %*
exit /b %errorlevel%
