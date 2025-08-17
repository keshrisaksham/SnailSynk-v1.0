@echo off
setlocal EnableDelayedExpansion

:: Set console to a clean state
cls
color 07
title SnailSynk Server

:: Print script start
echo ===============================
echo   SnailSynk Launcher
echo   Starting at %date% %time%
echo   Testing for pre-requisites...
echo ===============================

:: Set the working directory to this script's directory
cd /d "%~dp0"
echo.
echo [[ INFO    ]] Current directory: %CD%

:: 1. Check for necessary files
echo [[ CHECK   ]] Checking for SnailSynk.py...
if not exist "SnailSynk.py" (
    color 0C
    echo [[ ERROR   ]] SnailSynk.py not found.
    pause
    color 07
    exit /b 1
) else (
    echo [[ SUCCESS ]] SnailSynk.py found.
)

echo [[ CHECK   ]] Checking for requirements.txt...
if not exist "requirements.txt" (
    color 0C
    echo [[ ERROR   ]] requirements.txt not found.
    pause
    color 07
    exit /b 1
) else (
    echo [[ SUCCESS ]] requirements.txt found.
)

:: 2. Check for Python
echo [[ CHECK   ]] Checking for Python...
python --version >nul 2>nul
if %errorlevel% neq 0 (
    color 0C
    echo [[ ERROR   ]] Python is not installed or not in PATH.
    pause
    color 07
    exit /b 1
) else (
    echo [[ SUCCESS ]] Python found.
)

:: 3. Check and Install Dependencies if it's the first run
echo [[ CHECK   ]] Checking for first-time setup...
if not exist ".install_lock" (
    echo [[ CHECK   ]] Installing dependencies...
    pip install -r requirements.txt
    if %errorlevel% neq 0 (
        color 0C
        echo [[ ERROR   ]] Failed to install packages from requirements.txt.
        pause
        color 07
        exit /b 1
    )
    color 0A
    echo [[ SUCCESS ]] Dependencies installed.
    color 07
    :: Create a lock file so this step is skipped in the future
    echo Installed > .install_lock
) else (
    echo [[ SUCCESS ]] Dependencies already installed.
)

:: 4. Launch the Application
echo.
echo ================================
echo [[ SUCCESS ]] Starting SnailSynk Server...
echo ================================
echo.
python SnailSynk.py

echo.
echo ===============================
echo [[ INFO    ]] SnailSynk server has been stopped.
echo ===============================
pause
endlocal