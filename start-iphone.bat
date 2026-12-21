@echo off
rem Startet die Darts-App so, dass das iPhone/iPad im selben WLAN sie oeffnen kann.
rem Die Adresse fuer Safari steht danach in diesem Fenster. Beenden: Fenster schliessen oder Strg+C.
rem Windows fragt beim ersten Start evtl. nach der Firewall: "Private Netzwerke" erlauben.
cd /d "%~dp0"
title Darts-App (Server fuer iPhone/iPad im WLAN)

rem 1. Python-Launcher "py", 2. "python" (der Store-Platzhalter wird erkannt und uebersprungen)
py --version >nul 2>nul
if %errorlevel%==0 goto usepy

python --version >nul 2>nul
if %errorlevel%==0 goto usepython

goto usepowershell

:usepy
py tools\serve.py --lan
goto end

:usepython
python tools\serve.py --lan
goto end

:usepowershell
echo Fuer den Zugriff vom iPhone wird Python benoetigt (https://www.python.org).
echo Ohne Python kannst du die App nur hier am PC mit start.bat testen.

:end
echo.
echo Der Server wurde beendet.
pause
