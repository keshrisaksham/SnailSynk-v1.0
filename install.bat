@echo off
setlocal EnableDelayedExpansion

:: Set console to a clean state
cls
color 07

:: Print script start
echo ===============================
echo   Snail.bat Setup
echo   Starting at %date% %time%
echo ===============================

:: Get the current directory
set "CURRENT_DIR=%~dp0"
set "CURRENT_DIR=%CURRENT_DIR:~0,-1%"
echo.
echo [[ INFO    ]] Current directory: %CURRENT_DIR%

:: Check if current directory is in PATH
echo [[ CHECK   ]] Checking if directory is in PATH...
echo %PATH% | find /i "%CURRENT_DIR%" >nul
if %ERRORLEVEL% == 0 (
    echo [[ SUCCESS ]] Directory already in PATH.
) else (
    echo [[ CHECK   ]] Adding directory to PATH...
    setx PATH "%PATH%;%CURRENT_DIR%" >nul 2>&1
    if %ERRORLEVEL% == 0 (
        color 0A
        echo [[ SUCCESS ]] Directory added to PATH!
        color 07
    ) else (
        color 0C
        echo [[ ERROR ]] Failed to add directory to PATH. Check permissions.
        pause
        color 07
        exit /b 1
    )
)

:: Check if snail.bat exists
echo [[ CHECK   ]] Checking for snail.bat...
if not exist "%CURRENT_DIR%\snail.bat" (
    color 0C
    echo [[ ERROR ]] snail.bat not found in %CURRENT_DIR%
    pause
    color 07
    exit /b 1
) else (
    echo [[ SUCCESS ]] snail.bat found.
)

:: Check if icon.ico exists
echo [[ CHECK   ]] Checking for icon.ico...
if not exist "%CURRENT_DIR%\icon.ico" (
    color 0C
    echo [[ ERROR   ]] icon.ico not found in %CURRENT_DIR%
    pause
    color 07
    exit /b 1
) else (
    echo [[ SUCCESS ]] icon.ico found.
)

:: Create desktop shortcut for snail.bat with icon.ico
echo [[ CHECK   ]] Creating desktop shortcut for snail.bat...
set "SHORTCUT_NAME=%USERPROFILE%\Desktop\Snail.lnk"
set "TARGET_PATH=%CURRENT_DIR%\snail.bat"
set "ICON_PATH=%CURRENT_DIR%\icon.ico"
echo [[ INFO    ]] Shortcut will be created at: %SHORTCUT_NAME%

:: Use PowerShell to create the shortcut
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('%SHORTCUT_NAME%'); $s.TargetPath = '%TARGET_PATH%'; $s.WorkingDirectory = '%CURRENT_DIR%'; $s.IconLocation = '%ICON_PATH%'; $s.Save()" > "%CURRENT_DIR%\powershell_output.log" 2>&1

if %ERRORLEVEL% == 0 (
    color 0A
    echo [[ SUCCESS ]] Shortcut created for snail.bat with custom icon!
    color 07
) else (
    color 0C
    echo [[ ERROR   ]] Failed to create shortcut. Check %CURRENT_DIR%\powershell_output.log
    echo [[ ERROR   ]] Try running as Administrator.
    pause
    color 07
    exit /b 1
)

:: Print script completion
echo.
echo ===============================
echo [[ SUCCESS ]] Setup completed successfully!
echo Check your Desktop for the Snail shortcut.
echo ===============================
pause
endlocal