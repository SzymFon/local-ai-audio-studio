@echo off
rem Opens Audio Studio. The first start runs the setup.
cd /d "%~dp0"
if not exist "backend\.venv\Scripts\python.exe" goto setup
if not exist "frontend\dist\index.html" goto setup
if not exist "desktop\node_modules\electron\dist\electron.exe" goto setup
goto run
:setup
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1"
if errorlevel 1 (pause & exit /b 1)
:run
start "" "desktop\node_modules\electron\dist\electron.exe" "%~dp0desktop"
