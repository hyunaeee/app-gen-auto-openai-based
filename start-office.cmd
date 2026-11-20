@echo off
cd /d "%~dp0"
node bridge/run.mjs %*
if errorlevel 1 pause
