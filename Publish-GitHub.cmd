@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 or newer from https://nodejs.org/ and reopen this file.
  pause
  exit /b 1
)
node.exe scripts\publish.cjs
set "result=%errorlevel%"
pause
exit /b %result%
