@echo off
setlocal DisableDelayedExpansion
title AURELIA (3d-c3) - Updater

set "REPO=mtb-coding/3d-c3"
set "IS_RUNNER=0"
set "SELF_BAT=%~f0"
set "TARGET_DIR=%~dp0"
set "FORCE_UPDATE=0"
set "NO_PAUSE=0"

:parse_args
if "%~1"=="" goto args_done
if /i "%~1"=="--runner" (
    set "IS_RUNNER=1"
    shift
    goto parse_args
)
if /i "%~1"=="--dir" (
    set "TARGET_DIR=%~2"
    shift
    shift
    goto parse_args
)
if /i "%~1"=="--force" (
    set "FORCE_UPDATE=1"
    shift
    goto parse_args
)
if /i "%~1"=="--no-pause" (
    set "NO_PAUSE=1"
    shift
    goto parse_args
)
shift
goto parse_args

:args_done
if "%TARGET_DIR:~-1%"=="\" if not "%TARGET_DIR:~1%"==":\" set "TARGET_DIR=%TARGET_DIR:~0,-1%"

setlocal EnableDelayedExpansion

if "!IS_RUNNER!"=="0" (
    set "RUNNER_SCRIPT=%TEMP%\3d-c3-updater-%RANDOM%.bat"
    copy /y "!SELF_BAT!" "!RUNNER_SCRIPT!" >nul 2>nul
    if !ERRORLEVEL! EQU 0 (
        set "FORWARD_FLAGS=--runner --dir "!TARGET_DIR!""
        if "!FORCE_UPDATE!"=="1" set "FORWARD_FLAGS=!FORWARD_FLAGS! --force"
        if "!NO_PAUSE!"=="1" set "FORWARD_FLAGS=!FORWARD_FLAGS! --no-pause"
        call "!RUNNER_SCRIPT!" !FORWARD_FLAGS!
        set "RUNNER_RC=!ERRORLEVEL!"
        del /f /q "!RUNNER_SCRIPT!" >nul 2>nul
        exit /b !RUNNER_RC!
    )
)

cd /d "!TARGET_DIR!"
if !ERRORLEVEL! NEQ 0 (
    echo [ERROR] Could not access directory: !TARGET_DIR!
    goto fail
)

echo ==================================================
echo   AURELIA Updater (%REPO%)
echo ==================================================
echo Install folder: !TARGET_DIR!
echo.

for %%T in (node npm curl) do (
    where %%T >nul 2>nul
    if !ERRORLEVEL! NEQ 0 (
        echo [ERROR] %%T is required and was not found in PATH.
        goto fail
    )
)

echo [1/4] Checking latest release on GitHub...
set "REL_JSON=%TEMP%\3d-c3-release-%RANDOM%.json"
curl -fsSL -H "Accept: application/vnd.github+json" -H "User-Agent: 3d-c3-updater" "https://api.github.com/repos/%REPO%/releases/latest" -o "!REL_JSON!"
if !ERRORLEVEL! NEQ 0 (
    echo [ERROR] Could not fetch latest release from GitHub.
    del /f /q "!REL_JSON!" >nul 2>nul
    goto fail
)

set "META_CMD=%TEMP%\3d-c3-meta-%RANDOM%.cmd"
node -e "const fs=require('fs'),c=require('crypto');const r=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));const tag=String(r.tag_name||'').trim();if(tag==='')process.exit(2);const lat=tag.replace(/^v/i,'');let cur='0.0.0',hash='';try{const pkg=JSON.parse(fs.readFileSync('package.json','utf8'));cur=String(pkg.version||'0.0.0');hash=c.createHash('sha256').update(JSON.stringify({d:pkg.dependencies||{},dd:pkg.devDependencies||{}})).digest('hex');}catch{}const cmp=(a,b)=>{const pa=a.split('.').map(n=>parseInt(n,10)||0),pb=b.split('.').map(n=>parseInt(n,10)||0);for(let i=0;i<Math.max(pa.length,pb.length);i++){const d=(pa[i]||0)-(pb[i]||0);if(d)return d>0?1:-1;}return 0;};const newer=cmp(lat,cur)>0?'1':'0';fs.writeFileSync(process.argv[2],['set \"CURRENT_VER='+cur+'\"','set \"LATEST_TAG='+tag+'\"','set \"LATEST_VER='+lat+'\"','set \"IS_NEWER='+newer+'\"','set \"PKG_HASH_BEFORE='+hash+'\"'].join('\r\n')+'\r\n','utf8');" "!REL_JSON!" "!META_CMD!"
set "META_RC=!ERRORLEVEL!"
del /f /q "!REL_JSON!" >nul 2>nul
if !META_RC! NEQ 0 (
    echo [ERROR] Failed to parse GitHub release metadata.
    del /f /q "!META_CMD!" >nul 2>nul
    goto fail
)
call "!META_CMD!"
del /f /q "!META_CMD!" >nul 2>nul

echo Current version: v!CURRENT_VER!
echo Latest release:  !LATEST_TAG!

if "!IS_NEWER!"=="0" if "!FORCE_UPDATE!"=="0" (
    echo.
    echo Already up to date ^(v!CURRENT_VER!^). Pass --force to reinstall.
    goto done
)

if not defined PORT set "PORT=4173"
set "STOPPED_PID="
for /f "tokens=5" %%P in ('netstat -ano -p tcp 2^>nul ^| findstr /R /C:":%PORT% .*LISTENING"') do (
    if not "%%P"=="0" if not "!STOPPED_PID!"=="%%P" (
        echo Stopping running server on port %PORT% ^(PID %%P^)...
        taskkill /F /PID %%P >nul 2>&1
        set "STOPPED_PID=%%P"
    )
)
if defined STOPPED_PID timeout /t 1 /nobreak >nul

echo.
echo [2/4] Downloading !LATEST_TAG!...
set "ZIP_FILE=%TEMP%\3d-c3-!LATEST_TAG!-%RANDOM%.zip"
set "EXTRACT_DIR=%TEMP%\3d-c3-extract-%RANDOM%"
curl -fsSL "https://github.com/%REPO%/archive/refs/tags/!LATEST_TAG!.zip" -o "!ZIP_FILE!"
if !ERRORLEVEL! NEQ 0 (
    echo [ERROR] Failed to download release archive.
    del /f /q "!ZIP_FILE!" >nul 2>nul
    goto fail
)

mkdir "!EXTRACT_DIR!" >nul 2>nul
tar -xf "!ZIP_FILE!" -C "!EXTRACT_DIR!" >nul 2>nul
if !ERRORLEVEL! NEQ 0 (
    powershell -NoProfile -Command "Expand-Archive -Path '!ZIP_FILE!' -DestinationPath '!EXTRACT_DIR!' -Force"
    if !ERRORLEVEL! NEQ 0 (
        echo [ERROR] Failed to extract release archive.
        del /f /q "!ZIP_FILE!" >nul 2>nul
        rmdir /s /q "!EXTRACT_DIR!" >nul 2>nul
        goto fail
    )
)
del /f /q "!ZIP_FILE!" >nul 2>nul

set "SRC_ROOT="
for /d %%D in ("!EXTRACT_DIR!\*") do set "SRC_ROOT=%%~fD"
if not defined SRC_ROOT (
    echo [ERROR] Extracted archive was empty.
    rmdir /s /q "!EXTRACT_DIR!" >nul 2>nul
    goto fail
)

echo [3/4] Copying updated files...
robocopy "!SRC_ROOT!" "!TARGET_DIR!" /E /XD node_modules dist .git /NFL /NDL /NJH /NJS /NP >nul
set "RC_CODE=!ERRORLEVEL!"
rmdir /s /q "!EXTRACT_DIR!" >nul 2>nul
if !RC_CODE! GEQ 8 (
    echo [ERROR] robocopy failed with exit code !RC_CODE!.
    goto fail
)

set "NEED_INSTALL=0"
if not exist "node_modules\.bin\vite.cmd" if not exist "node_modules\vite\bin\vite.js" set "NEED_INSTALL=1"
if "!NEED_INSTALL!"=="0" (
    for /f "delims=" %%H in ('node -e "const fs=require('fs'),c=require('crypto');const pkg=JSON.parse(fs.readFileSync('package.json','utf8'));console.log(c.createHash('sha256').update(JSON.stringify({d:pkg.dependencies||{},dd:pkg.devDependencies||{}})).digest('hex'));"') do set "PKG_HASH_AFTER=%%H"
    if not "!PKG_HASH_AFTER!"=="!PKG_HASH_BEFORE!" set "NEED_INSTALL=1"
)

if "!NEED_INSTALL!"=="1" (
    echo [4/4] Installing dependencies and building dist\...
    call npm install --include=dev --legacy-peer-deps
    if !ERRORLEVEL! NEQ 0 (
        echo [ERROR] npm install failed.
        goto fail
    )
) else (
    echo [4/4] Dependencies unchanged; rebuilding dist\...
)

call npm run build
if !ERRORLEVEL! NEQ 0 (
    echo [ERROR] Production build failed.
    goto fail
)

echo.
echo Updated AURELIA from v!CURRENT_VER! to !LATEST_TAG!. Run start.bat to play.

:done
if "!NO_PAUSE!"=="0" pause
exit /b 0

:fail
if "!NO_PAUSE!"=="0" pause
exit /b 1
