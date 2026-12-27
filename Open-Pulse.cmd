@echo off
setlocal
chcp 65001 >nul
where.exe node.exe >nul 2>nul
if errorlevel 1 (
  echo Для запуска Пульса установите Node.js 24 или новее.
  pause
  exit /b 1
)
node.exe "%~dp0pulse.mjs" launch
if errorlevel 1 pause
