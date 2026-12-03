@echo off
rem Rayrun Bot portable uninstaller.
rem
rem Default: stop the cloud computers used by the bots, remove the app folder and
rem shortcuts, and keep %LOCALAPPDATA%\RayrunBot.
rem --purge:    also remove bots, sessions, logs and the managed DSH profile.
rem --yes:      skip the confirmation prompts (for scripted removal).
rem --no-cloud: skip the cloud-computer stop (offline or scripted removal).
rem
rem No mode destroys a Rayrun cloud computer. Stop is reversible; deleting a
rem cloud computer must be done explicitly in the Rayrun account.
setlocal EnableExtensions
set "PORTABLE=%~dp0"
if "%PORTABLE:~-1%"=="\" set "PORTABLE=%PORTABLE:~0,-1%"
set "DATA_DIR=%LOCALAPPDATA%\RayrunBot"
set "PURGE="
set "ASSUME_YES="
set "NO_CLOUD="

:parse
if "%~1"=="" goto parsed
if /I "%~1"=="--purge" set "PURGE=1"
if /I "%~1"=="--yes" set "ASSUME_YES=1"
if /I "%~1"=="--no-cloud" set "NO_CLOUD=1"
shift
goto parse
:parsed

echo Rayrun Bot uninstaller
echo.
echo App folder: %PORTABLE%
echo User data:  %DATA_DIR%
echo.
echo The uninstaller stops the cloud computers used by this app's bots.
echo It never destroys a cloud computer; use your Rayrun account to delete one.
echo.

if not defined ASSUME_YES (
  choice /c YN /m "Remove Rayrun Bot from this folder"
  if errorlevel 2 exit /b 1
)

rem Ask about user data only when the caller did not choose --purge and this is
rem an interactive run. Scripted runs keep user data unless --purge is passed.
if not defined ASSUME_YES if not defined PURGE (
  choice /c YN /m "Also delete bots, sessions, logs and settings under %DATA_DIR%"
  if errorlevel 2 (set "PURGE=") else set "PURGE=1"
)

rem Close the app gracefully first so it can stop its bundled DSH host.
tasklist /FI "IMAGENAME eq Rayrun Bot.exe" 2>nul | find /I "Rayrun Bot.exe" >nul
if not errorlevel 1 (
  if not defined ASSUME_YES (
    choice /c YN /m "Rayrun Bot is running. Close it now? A cloud turn may be interrupted"
    if errorlevel 2 (
      echo Close Rayrun Bot and run this uninstaller again.
      exit /b 1
    )
  )
  taskkill /IM "Rayrun Bot.exe" /T >nul 2>&1
  ping -n 4 127.0.0.1 >nul
  tasklist /FI "IMAGENAME eq Rayrun Bot.exe" 2>nul | find /I "Rayrun Bot.exe" >nul
  if not errorlevel 1 taskkill /IM "Rayrun Bot.exe" /T /F >nul 2>&1
)

rem Stop the cloud computers this app's bots use. The app runs hidden with the
rem managed profile, so the Rayrun token stays in the local vault. It only
rem stops Running machines and never destroys one.
if not defined NO_CLOUD (
  echo Stopping cloud computers used by this app's bots...
  start "" /wait "%PORTABLE%\Rayrun Bot.exe" --uninstall-cleanup
  if errorlevel 1 (
    echo Could not confirm that the cloud computers were stopped.
    echo Check them in your Rayrun account. Uninstall will continue.
  )
)

rem Stop only the DSH runtime that lives inside this portable folder. An
rem installed DeepSeek Harness is a separate product and is left alone.
set "RAYRUN_PORTABLE=%PORTABLE%"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$root = $env:RAYRUN_PORTABLE + '\resources\dsh\'; Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>&1
ping -n 3 127.0.0.1 >nul

if exist "%USERPROFILE%\Desktop\Rayrun Bot.lnk" del /f /q "%USERPROFILE%\Desktop\Rayrun Bot.lnk" >nul 2>&1
if exist "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Rayrun Bot.lnk" del /f /q "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Rayrun Bot.lnk" >nul 2>&1

if defined PURGE (
  if exist "%DATA_DIR%" (
    rmdir /s /q "%DATA_DIR%"
    if exist "%DATA_DIR%" echo Some files under "%DATA_DIR%" are still in use. Close Rayrun Bot and delete that folder manually.
  )
) else (
  echo Kept "%DATA_DIR%". Run this uninstaller with --purge to remove it later.
)

echo Removing "%PORTABLE%" ...
set "HELPER=%TEMP%\rayrun-bot-uninstall-%RANDOM%%RANDOM%.cmd"
(
  echo @echo off
  echo ping -n 3 127.0.0.1 ^>nul
  echo rmdir /s /q "%PORTABLE%"
  echo if exist "%PORTABLE%" echo Could not remove "%PORTABLE%". Close Rayrun Bot and delete it manually.
  echo del /f /q "%%~f0" ^>nul 2^>^&1
) > "%HELPER%"
start "" /min cmd /c "%HELPER%"
exit /b 0
