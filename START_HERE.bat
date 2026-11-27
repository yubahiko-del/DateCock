@echo off
setlocal
cd /d "%~dp0"
title DateClock setup

rem --- If this is opened straight from inside the zip, ask to extract first ---
echo %~dp0 | findstr /i /c:"\Temp\" >nul
if not errorlevel 1 (
  echo.
  echo Please EXTRACT the zip file first - right-click the zip, then Extract All.
  echo After that, double-click START_HERE.bat inside the extracted folder.
  echo.
  pause
  exit /b 1
)

rem --- Already set up? Just start. ---
if exist "node_modules\electron\dist\electron.exe" goto :launch

echo ================================================
echo  DateClock one-time setup. Please wait a few minutes.
echo  Do not close this window.
echo ================================================
echo.

rem --- 1. Node.js ---
where node >nul 2>nul
if errorlevel 1 set "PATH=%PATH%;%ProgramFiles%\nodejs"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Installing it automatically...
  winget install -e --id OpenJS.NodeJS.LTS --silent --accept-package-agreements --accept-source-agreements
  set "PATH=%PATH%;%ProgramFiles%\nodejs"
)
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Could not install Node.js automatically.
  echo Opening the download page. Install the LTS version,
  echo then double-click START_HERE.bat again.
  start "" https://nodejs.org/
  pause
  exit /b 1
)

rem --- 2. Download the required parts ---
echo Downloading the required parts... ^(log: setup_log.txt^)
call npm install > setup_log.txt 2>&1
if not exist "node_modules\electron\dist\electron.exe" (
  echo Retrying the download of the app engine...
  node node_modules\electron\install.js >> setup_log.txt 2>&1
)
if not exist "node_modules\electron\dist\electron.exe" (
  echo.
  echo ---- SETUP FAILED ----
  echo The app engine could not be downloaded.
  echo Please check your internet connection ^(or security software^) and run START_HERE.bat again.
  echo If it still fails, send the file setup_log.txt in this folder to the developer.
  echo.
  echo Last lines of the log:
  powershell -NoProfile -Command "Get-Content -Tail 12 setup_log.txt"
  echo.
  pause
  exit /b 1
)

rem --- 3. Desktop shortcut ---
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\DateClock.lnk');$s.TargetPath='%SystemRoot%\System32\wscript.exe';$s.Arguments='\"%~dp0launch.vbs\"';$s.WorkingDirectory='%~dp0';$s.IconLocation='%~dp0node_modules\electron\dist\electron.exe,0';$s.Save()" >nul 2>nul

:launch
start "" wscript.exe "%~dp0launch.vbs"
exit /b 0
