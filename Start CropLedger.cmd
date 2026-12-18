@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js 22.13 or newer, then open this file again.
  pause
  exit /b 1
)
echo Open http://127.0.0.1:5397 in your browser. Keep this window open.
if exist CropLedger.cjs (
  node CropLedger.cjs
) else (
  node server/index.js
)
pause
