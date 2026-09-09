@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Please run npm ci and npm run build first. See README.md.
  pause
  exit /b 1
)
call npm.cmd start
pause
