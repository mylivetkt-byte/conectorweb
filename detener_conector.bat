@echo off
cd /d "%~dp0"
echo Deteniendo ConectorWeb...
where pm2 >nul 2>&1
if %errorlevel% equ 0 (
    call pm2 stop conectorweb >nul 2>&1
    call pm2 delete conectorweb >nul 2>&1
)
taskkill /F /IM node.exe >nul 2>&1
echo ConectorWeb detenido.
timeout /t 2 >nul
