@echo off
setlocal enabledelayedexpansion

set "PROJECT_DIR=%~dp0"
cd /d "%PROJECT_DIR%" 2>nul
set "LOG=%PROJECT_DIR%instalador.log"

echo Instalador iniciado: %date% %time% > "%LOG%"
echo Carpeta: %PROJECT_DIR% >> "%LOG%"

echo.
echo ============================================
echo   Instalador CONECTORWEB
echo   Carpeta: %PROJECT_DIR%
echo ============================================
echo.

:: ---------- PASO 1: Node.js ----------
echo [1/5] Verificando Node.js...
echo [1/5] Verificando Node.js... >> "%LOG%"
where node >nul 2>&1
if %errorlevel% neq 0 goto INSTALL_NODE
echo      OK - Node.js ya instalado
echo      OK - Node.js ya instalado >> "%LOG%"
goto STEP2

:INSTALL_NODE
echo      Node.js NO encontrado. Buscando instalador...
echo      Node.js NO encontrado >> "%LOG%"
set "NODE_INSTALLER="
for %%f in ("%PROJECT_DIR%node-v*.msi" "%PROJECT_DIR%node-v*.exe") do if not defined NODE_INSTALLER set "NODE_INSTALLER=%%f"
if defined NODE_INSTALLER goto RUN_NODE
for %%f in ("%PROJECT_DIR%node*.exe") do if not defined NODE_INSTALLER set "NODE_INSTALLER=%%f"
if defined NODE_INSTALLER goto RUN_NODE
echo      ERROR - No se encontro instalador Node.js en esta carpeta.
echo      ERROR - No se encontro instalador Node.js >> "%LOG%"
echo      Coloca node-v*.msi o node-v*.exe junto a este .bat
goto FAIL

:RUN_NODE
echo      Instalador: !NODE_INSTALLER!
echo      Instalador: !NODE_INSTALLER! >> "%LOG%"
echo      Ejecutando instalador de Node - pedira permisos de administrador
echo      Ejecutando instalador Node >> "%LOG%"
start "" /wait "!NODE_INSTALLER!"
where node >nul 2>&1
if %errorlevel% neq 0 goto NODE_NOT_READY
echo      OK - Node.js instalado correctamente
echo      OK - Node.js instalado >> "%LOG%"
goto STEP2

:NODE_NOT_READY
echo      ERROR - Node.js sigue sin estar disponible
echo      ERROR - Node.js sigue sin estar disponible >> "%LOG%"
echo      Cierra esta ventana, abre una nueva y vuelve a ejecutar.
goto FAIL

:: ---------- PASO 2: npm ----------
:STEP2
echo.
echo [2/5] Verificando npm...
echo [2/5] Verificando npm... >> "%LOG%"
where npm >nul 2>&1
if %errorlevel% neq 0 goto NPM_MISSING
echo      OK - npm disponible
echo      OK - npm disponible >> "%LOG%"
goto STEP3

:NPM_MISSING
echo      ERROR - npm no disponible. Reinstala Node.js.
echo      ERROR - npm no disponible >> "%LOG%"
goto FAIL

:: ---------- PASO 3: dependencias ----------
:STEP3
echo.
echo [3/5] Verificando dependencias Node...
echo [3/5] Verificando dependencias Node... >> "%LOG%"
if not exist "node_modules" goto NPM_INSTALL_FRESH
echo      node_modules existe. Comprobando integridad...
echo      node_modules existe >> "%LOG%"
call npm ls --depth=0 >nul 2>&1
if %errorlevel% neq 0 goto NPM_REPAIR
echo      OK - Dependencias completas
echo      OK - Dependencias completas >> "%LOG%"
goto STEP4

:NPM_REPAIR
echo      Reparando dependencias con npm install...
echo      Reparando dependencias >> "%LOG%"
call npm install
if %errorlevel% neq 0 goto NPM_FAIL
echo      OK - Dependencias reparadas
echo      OK - Dependencias reparadas >> "%LOG%"
goto STEP4

:NPM_INSTALL_FRESH
echo      Instalando dependencias con npm install...
echo      Instalando dependencias >> "%LOG%"
call npm install
if %errorlevel% neq 0 goto NPM_FAIL
echo      OK - Dependencias instaladas
echo      OK - Dependencias instaladas >> "%LOG%"
goto STEP4

:NPM_FAIL
echo      ERROR - Fallo npm install
echo      ERROR - Fallo npm install >> "%LOG%"
goto FAIL

:: ---------- PASO 4: .env ----------
:STEP4
echo.
echo [4/5] Verificando archivo .env...
echo [4/5] Verificando archivo .env... >> "%LOG%"
if exist ".env" goto ENV_OK
if not exist ".env.example" goto ENV_WARN
echo      Creando .env desde .env.example...
echo      Creando .env >> "%LOG%"
copy ".env.example" ".env" >nul
if %errorlevel% neq 0 goto ENV_FAIL
echo      OK - .env creado
echo      OK - .env creado >> "%LOG%"
goto STEP5

:ENV_OK
echo      OK - .env ya existe
echo      OK - .env ya existe >> "%LOG%"
goto STEP5

:ENV_WARN
echo      WARN - No hay .env.example. Crea .env manualmente.
echo      WARN - No hay .env.example >> "%LOG%"
goto STEP5

:ENV_FAIL
echo      ERROR - No se pudo crear .env
echo      ERROR - No se pudo crear .env >> "%LOG%"
goto STEP5

:: ---------- PASO 5: ODBC ----------
:STEP5
echo.
echo [5/5] Verificando driver ODBC WinDev HFSQL...
echo [5/5] Verificando driver ODBC >> "%LOG%"
reg query "HKLM\SOFTWARE\ODBC\ODBCINST.INI\WinDev HFSQL" >nul 2>&1
if %errorlevel% neq 0 goto INSTALL_ODBC
echo      OK - Driver ODBC ya registrado
echo      OK - Driver ODBC ya registrado >> "%LOG%"
goto FINISH

:INSTALL_ODBC
echo      Driver ODBC NO registrado. Buscando instalador...
echo      Driver ODBC NO registrado >> "%LOG%"
set "ODBC_INSTALLER="
for %%f in ("%PROJECT_DIR%WX*ODBC*.exe" "%PROJECT_DIR%HFSQL*.exe" "%PROJECT_DIR%odbc*.exe") do if not defined ODBC_INSTALLER set "ODBC_INSTALLER=%%f"
if defined ODBC_INSTALLER goto RUN_ODBC
echo      ERROR - No hay instalador ODBC en esta carpeta.
echo      ERROR - No hay instalador ODBC >> "%LOG%"
echo      Se espera: WX*ODBC*.exe  o  HFSQL*.exe  o  odbc*.exe
goto STEP6_PM2

:RUN_ODBC
echo      Instalador: !ODBC_INSTALLER!
echo      Instalador: !ODBC_INSTALLER! >> "%LOG%"
echo      Ejecutando instalador de ODBC - pedira permisos de administrador
echo      Ejecutando instalador ODBC >> "%LOG%"
start "" /wait "!ODBC_INSTALLER!"
reg query "HKLM\SOFTWARE\ODBC\ODBCINST.INI\WinDev HFSQL" >nul 2>&1
if %errorlevel% neq 0 goto ODBC_FAIL
echo      OK - Driver ODBC registrado
echo      OK - Driver ODBC registrado >> "%LOG%"
goto STEP6_PM2

:ODBC_FAIL
echo      ERROR - Driver ODBC no se registro correctamente
echo      ERROR - Driver ODBC no se registro >> "%LOG%"
goto STEP6_PM2

:: ---------- PASO 6: PM2 y Git (Auto-actualizacion) ----------
:STEP6_PM2
echo.
echo [6/6] Verificando PM2 y Git...
echo [6/6] Verificando PM2 y Git... >> "%LOG%"
where pm2 >nul 2>&1
if %errorlevel% neq 0 (
    echo      Instalando PM2 globalmente...
    call npm install -g pm2
) else (
    echo      OK - PM2 ya instalado
)

where git >nul 2>&1
if %errorlevel% neq 0 (
    echo      AVISO - Git no encontrado. Instala Git for Windows para recibir actualizaciones automaticas.
    echo      AVISO - Git no encontrado >> "%LOG%"
    goto FINISH
)
if not exist ".git" (
    echo      Enlazando repositorio de actualizaciones automaticas...
    git init
    git branch -M main
    git remote add origin https://github.com/mylivetkt-byte/conectorweb.git
    git fetch origin main
    git reset --hard origin/main
) else (
    echo      OK - Repositorio Git ya configurado
)
goto FINISH

:: ---------- FIN ----------
:FINISH
echo.
echo ============================================
echo   Proceso terminado - Iniciando ConectorWeb
echo ============================================
echo.
wscript.exe "%PROJECT_DIR%iniciar_conector.vbs"
echo ConectorWeb iniciado con PM2. Log guardado en: %LOG%
echo.
pause
exit /b 0

:FAIL
echo.
echo ============================================
echo   Instalacion detenida por un error
echo   Revisa %LOG%
echo ============================================
echo.
pause
exit /b 1