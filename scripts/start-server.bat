@echo off
chcp 65001 >nul
setlocal

set "APP_NAME=restopro-local-server"
set "PORT=3001"
set "JWT_SECRET=restopro-local-secret-change-me"
set "UPLOAD_DIR=%~dp0..\uploads"
set "DB_PATH=%~dp0..\restopro.db"
set "SERVER_BIN=%~dp0..\local-server\target\release\%APP_NAME%.exe"

for /f "tokens=*" %%a in ('tasklist ^| findstr /I "%APP_NAME%.exe"') do (
  echo El servidor ya está corriendo.
  goto :eof
)

if not exist "%UPLOAD_DIR%" mkdir "%UPLOAD_DIR%"

if exist "%SERVER_BIN%" (
  echo Iniciando RestoPro Local Server ^(binario^) en puerto %PORT%...
  start "RestoPro Server" /MIN cmd /c "set JWT_SECRET=%JWT_SECRET% && set LOCAL_SERVER_PORT=%PORT% && set UPLOAD_DIR=%UPLOAD_DIR% && \"%SERVER_BIN%\" \"%DB_PATH%\""
) else (
  echo No se encontró binario. Compilando e iniciando con cargo ^(puede tardar^)...
  start "RestoPro Server" /MIN cmd /c "cd /d %~dp0\..\local-server && set JWT_SECRET=%JWT_SECRET% && set LOCAL_SERVER_PORT=%PORT% && set UPLOAD_DIR=%UPLOAD_DIR% && cargo run --release -- \"%DB_PATH%\""
)

echo Servidor iniciado. Accede a http://localhost:%PORT%/api/health
