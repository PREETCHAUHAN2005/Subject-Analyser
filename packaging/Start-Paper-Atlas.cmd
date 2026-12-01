@echo off
setlocal
cd /d "%~dp0"
if not defined DATA_DIR set "DATA_DIR=%LOCALAPPDATA%\PaperAtlas"
set "HOST=127.0.0.1"
echo Paper Atlas - leave this window open while you study.
echo.
"%~dp0node.exe" --import tsx server/start.ts --production
if errorlevel 1 pause
