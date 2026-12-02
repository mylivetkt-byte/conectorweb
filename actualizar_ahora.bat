@echo off
cd /d "%~dp0"
echo Descargando ultima version desde GitHub...
git fetch origin main
git reset --hard origin/main
echo Instalando dependencias si hay cambios...
call npm install --omit=dev
echo Reiniciando ConectorWeb...
where pm2 >nul 2>&1
if %errorlevel% equ 0 (
    call pm2 restart conectorweb >nul 2>&1 || wscript.exe "%~dp0iniciar_conector.vbs"
) else (
    wscript.exe "%~dp0iniciar_conector.vbs"
)
echo.
echo Actualizacion completada.
pause
