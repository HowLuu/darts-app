@echo off
rem Startet die Darts-App lokal und oeffnet sie im Browser.
rem Doppelklick genuegt. Beenden: Fenster schliessen oder Strg+C.
cd /d "%~dp0"
title Darts-App (lokaler Server)

rem 1. Python-Launcher "py", 2. "python" (der Store-Platzhalter wird erkannt und uebersprungen), 3. PowerShell
py --version >nul 2>nul
if %errorlevel%==0 goto usepy

python --version >nul 2>nul
if %errorlevel%==0 goto usepython

goto usepowershell

:usepy
py tools\serve.py
goto end

:usepython
python tools\serve.py
goto end

:usepowershell
echo Python wurde nicht gefunden, es wird PowerShell verwendet.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\serve.ps1"

:end
echo.
echo Der Server wurde beendet.
pause
