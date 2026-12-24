@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
if not defined KOUBO_CONFIG_DIR set "KOUBO_CONFIG_DIR=%USERPROFILE%\.config\likeadmin-koubo"

if /i not "%PROCESSOR_ARCHITECTURE%"=="AMD64" if /i not "%PROCESSOR_ARCHITEW6432%"=="AMD64" (
  echo 此安装向导当前提供 Windows x64 版本。
  goto failed
)
where node >nul 2>nul && where npm >nul 2>nul && node -e "process.exit(parseInt(process.versions.node,10) < 22 ? 1 : 0)" && goto run
set /p KOUBO_NODE_VERSION=<scripts\node-release.txt
set "KOUBO_NODE_NAME=node-%KOUBO_NODE_VERSION%-win-x64"
set "KOUBO_NODE_BIN=%KOUBO_CONFIG_DIR%\runtime\%KOUBO_NODE_NAME%"
if exist "%KOUBO_NODE_BIN%\node.exe" goto managed

echo 正在准备 Node.js，第一次安装需要下载。
powershell.exe -NoLogo -NoProfile -Command "$ErrorActionPreference='Stop'; $archiveName=$env:KOUBO_NODE_NAME+'.zip'; $hash=[regex]::Match([IO.File]::ReadAllText((Join-Path (Get-Location) 'scripts\node-release.txt')),'(?m)^([a-f0-9]{64})  '+[regex]::Escape($archiveName)+'\r?$').Groups[1].Value; if (-not $hash) { throw 'Missing Node.js release checksum' }; $parent=Split-Path -Parent $env:KOUBO_NODE_BIN; $temp=Join-Path $parent ('.node-'+[guid]::NewGuid()); [void][IO.Directory]::CreateDirectory($temp); try { $archive=Join-Path $temp $archiveName; Invoke-WebRequest -UseBasicParsing -Uri ('https://nodejs.org/dist/'+$env:KOUBO_NODE_VERSION+'/'+$archiveName) -OutFile $archive -TimeoutSec 300; if ((Get-FileHash -Algorithm SHA256 -LiteralPath $archive).Hash -ne $hash) { throw 'Node.js SHA256 mismatch' }; Expand-Archive -LiteralPath $archive -DestinationPath $temp; if (-not (Test-Path -LiteralPath $env:KOUBO_NODE_BIN)) { Move-Item -LiteralPath (Join-Path $temp $env:KOUBO_NODE_NAME) -Destination $env:KOUBO_NODE_BIN } } finally { Remove-Item -LiteralPath $temp -Recurse -Force }"
if errorlevel 1 goto failed

:managed
set "PATH=%KOUBO_NODE_BIN%;%PATH%"
:run
node "scripts\setup.mjs" %*
set "RESULT=%ERRORLEVEL%"
goto done

:failed
set "RESULT=1"
:done
popd
if "%~1"=="" pause
exit /b %RESULT%
