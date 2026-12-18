@echo off
setlocal
chcp 65001 >nul
title Party Arena
cd /d "%~dp0"

rem --- find Python (prefer the "py" launcher) ---
set "PY=python"
where py >nul 2>nul
if not errorlevel 1 set "PY=py -3"

%PY% --version >nul 2>nul
if errorlevel 1 (
  echo.
  echo [Party Arena] Python was not found.
  echo Install Python 3.10 or newer from https://www.python.org/downloads/
  echo and tick "Add python.exe to PATH" during setup.
  echo.
  pause
  exit /b 1
)

rem --- make sure the two packages are available ---
%PY% -c "import websockets, segno" >nul 2>nul
if errorlevel 1 (
  echo [Party Arena] Installing required packages ^(websockets, segno^)...
  %PY% -m pip install -r requirements.txt
  if errorlevel 1 (
    echo.
    echo [Party Arena] Package installation failed. Check your internet connection and try again.
    echo.
    pause
    exit /b 1
  )
)

rem --- run the server (Ctrl+C to stop) ---
%PY% -X utf8 server.py

echo.
echo [Party Arena] Server stopped.
pause
endlocal
