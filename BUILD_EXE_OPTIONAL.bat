@echo off
setlocal
cd /d "%~dp0"
rem Optional: makes a standalone DateClock.exe (can be moved anywhere). Run START_HERE.bat once first.
where node >nul 2>nul
if errorlevel 1 set "PATH=%PATH%;%ProgramFiles%\nodejs"
call npm install
if errorlevel 1 (
  echo Setup failed.
  pause
  exit /b 1
)
call npm run build:win
if errorlevel 1 (
  echo Build failed.
  pause
  exit /b 1
)
echo.
echo Done: dist\DateClock-win32-x64\DateClock.exe
start "" explorer "%~dp0dist\DateClock-win32-x64"
pause
