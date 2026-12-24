@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "studio\desktop\node_modules\.bin\electron.cmd" (
  echo 请安装 Node.js 22.12+ 并在项目根目录执行 npm ci --prefix studio/desktop。
  pause
  exit /b 1
)
call studio\desktop\node_modules\.bin\electron.cmd studio\desktop %*
if errorlevel 1 pause
