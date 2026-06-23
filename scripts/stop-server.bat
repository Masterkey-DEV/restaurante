@echo off
chcp 65001 >nul
echo Deteniendo RestoPro Local Server...
taskkill /FI "WINDOWTITLE eq RestoPro Server" /F >nul 2>&1
taskkill /IM "restopro-local-server.exe" /F >nul 2>&1
echo Servidor detenido.
