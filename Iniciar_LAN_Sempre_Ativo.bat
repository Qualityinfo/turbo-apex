@echo off
title TURBO APEX 16 - Servidor LAN Sempre Ativo
cd /d "%~dp0"
:loop
echo [%date% %time%] Iniciando servidor LAN TURBO APEX 16...
node server.js
echo [%date% %time%] Servidor encerrado. Reiniciando automaticamente em 2 segundos...
timeout /t 2 /nobreak >nul
goto loop
