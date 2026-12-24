@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
if not "%~1"=="" goto console

set "KOUBO_WINDOWS_ROOT=%~dp0"
if not exist "%~dp0scripts\install-windows.ps1" (
  echo 找不到安装向导。请先解压整个 ZIP，再双击安装.cmd。
  pause
  exit /b 1
)
start "" "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -STA -WindowStyle Hidden -Command "$ErrorActionPreference='Stop'; try { $script=Join-Path $env:KOUBO_WINDOWS_ROOT 'scripts/install-windows.ps1'; & ([ScriptBlock]::Create([IO.File]::ReadAllText($script))) -Root $env:KOUBO_WINDOWS_ROOT } catch { Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.MessageBox]::Show(('安装向导无法打开。请确认发布包已完整解压。'+[Environment]::NewLine+$_.Exception.Message),'LikeAdmin 数字人口播') }"
if errorlevel 1 (
  echo 无法启动图形向导，请确认 Windows PowerShell 可用。
  pause
  exit /b 1
)
exit /b 0

:console
pushd "%~dp0" || goto cannot_open
if defined KOUBO_WINDOWS_STATUS_DIR title LikeAdmin 安装与密钥输入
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
goto report
:cannot_open
echo 无法打开安装目录，请解压完整发布包后重试。
set "RESULT=1"
:report
if not defined KOUBO_WINDOWS_STATUS_DIR exit /b %RESULT%
if /i "%~1"=="--update" goto write_status
if "%RESULT%"=="0" (
  echo 安装成功。请回到安装向导查看使用方法。
) else (
  echo 安装未完成。请查看上面的原因，在安装向导里重试。
)
:write_status
if exist "%KOUBO_WINDOWS_STATUS_DIR%\." >"%KOUBO_WINDOWS_STATUS_DIR%\exit-code" echo %RESULT%
exit /b %RESULT%
