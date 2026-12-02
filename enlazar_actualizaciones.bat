@echo off
cd /d "%~dp0"
echo Enlazando carpeta con https://github.com/mylivetkt-byte/conectorweb.git ...
git init
git branch -M main
git remote get-url origin >nul 2>&1
if %errorlevel% equ 0 (
    git remote set-url origin https://github.com/mylivetkt-byte/conectorweb.git
) else (
    git remote add origin https://github.com/mylivetkt-byte/conectorweb.git
)
git fetch origin main
git reset --hard origin/main
echo.
echo Listo. Repositorio enlazado y actualizado.
pause
