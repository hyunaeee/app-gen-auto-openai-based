@echo off
setlocal
chcp 65001 >nul
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js 22 or later is required. See SETUP.txt.
  pause
  exit /b 1
)
node "%~dp0bridge\member.mjs" %*
if errorlevel 1 pause
