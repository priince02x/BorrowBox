@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 goto neednode
node.exe -e "process.exit(Number(process.versions.node.split('.')[0])>=24 ? 0 : 1)"
if errorlevel 1 goto neednode
set "APP_ORIGIN="
set "HOST=127.0.0.1"
set "PORT=3000"
set "CAMPUS_NAME="
set "CAMPUS_DOMAIN="
set "DATA_DIR=sample-data"
echo Using local sample data. Keep this window open while using BorrowBox.
echo Press Ctrl+C to stop the server.
node.exe server.js --demo --open
if errorlevel 1 pause
exit /b
:neednode
echo Install Node.js 24 or newer from https://nodejs.org/ and reopen this file.
pause
exit /b 1
