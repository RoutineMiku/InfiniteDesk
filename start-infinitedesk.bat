@echo off
setlocal
cd /d "%~dp0"
set PORT=8765
where python >nul 2>nul
if errorlevel 1 (
  echo Python not found. Opening index.html directly - file storage will be session only.
  start "" "index.html"
  exit /b
)
echo Starting InfiniteDesk on http://localhost:%PORT%/
start "" "http://localhost:%PORT%/index.html"
python -m http.server %PORT%
