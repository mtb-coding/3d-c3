@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"
title AURELIA (3d-c3)

where node >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Node.js is not installed or not in PATH.
    echo Install Node.js from https://nodejs.org/ and try again.
    pause
    exit /b 1
)

where npm >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] npm is not installed or not in PATH.
    pause
    exit /b 1
)

if not exist "node_modules\.bin\vite.cmd" if not exist "node_modules\vite\bin\vite.js" (
    echo [1/3] Installing npm dependencies...
    call npm install --include=dev --legacy-peer-deps
    if !ERRORLEVEL! NEQ 0 (
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
    if not exist "node_modules\.bin\vite.cmd" if not exist "node_modules\vite\bin\vite.js" (
        echo [ERROR] vite is still missing after npm install.
        echo Run manually: npm install --include=dev --legacy-peer-deps
        pause
        exit /b 1
    )
    echo.
)

if not exist "dist\index.html" (
    echo [2/3] Building production bundle into dist\...
    call npm run build
    if !ERRORLEVEL! NEQ 0 (
        echo [ERROR] Production build failed.
        pause
        exit /b 1
    )
    echo.
)

if not defined HOST set "HOST=127.0.0.1"
if not defined PORT set "PORT=4173"

set "STOPPED_PID="
for /f "tokens=5" %%P in ('netstat -ano -p tcp 2^>nul ^| findstr /R /C:":%PORT% .*LISTENING"') do (
    if not "%%P"=="0" if not "!STOPPED_PID!"=="%%P" (
        echo Stopping existing server on port %PORT% ^(PID %%P^)...
        taskkill /F /PID %%P >nul 2>&1
        set "STOPPED_PID=%%P"
    )
)
if defined STOPPED_PID timeout /t 1 /nobreak >nul

echo [3/3] Starting AURELIA on http://!HOST!:!PORT! ...
echo Close this window or press Ctrl+C to stop.
echo.

if exist "node_modules\.bin\vite.cmd" (
    call "node_modules\.bin\vite.cmd" preview --host !HOST! --port !PORT! --open
) else (
    node "node_modules\vite\bin\vite.js" preview --host !HOST! --port !PORT! --open
)

pause
