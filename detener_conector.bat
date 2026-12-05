@echo off
cd /d "%~dp0"
echo Deteniendo ConectorWeb...
where pm2 >nul 2>&1
if %errorlevel% equ 0 (
    call pm2 stop conectorweb >nul 2>&1
    call pm2 delete conectorweb >nul 2>&1
    call pm2 kill >nul 2>&1
)
taskkill /F /IM node.exe /T >nul 2>&1
netstat -ano | findstr ":3000 " | findstr "LISTENING" >nul 2>&1
if %errorlevel% equ 0 (
    echo AVISO: El puerto 3000 sigue ocupado. Haz clic derecho en detener_conector.bat y elige "Ejecutar como administrador".
    pause
) else (
    echo ConectorWeb detenido correctamente.
    timeout /t 2 >nul
)
