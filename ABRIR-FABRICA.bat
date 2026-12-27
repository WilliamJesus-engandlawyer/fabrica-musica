@echo off
chcp 65001 >nul
title Fabrica de Musica
cd /d "%~dp0"

if exist instalado.ok goto abrir
echo Primeira vez: vamos preparar tudo. Nada grande e baixado sem perguntar.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\instalar.ps1"
if errorlevel 1 goto fim

:abrir
"%~dp0ferramentas\node\node.exe" "%~dp0src\index.js"

:fim
echo.
pause
