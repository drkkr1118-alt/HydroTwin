@echo off
chcp 65001 >nul
title HydroTwin — Dijital İkiz ve ESP32 Sunucusu
cd /d "%~dp0"
echo HydroTwin baslatiliyor...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1" -Port 8080
pause
