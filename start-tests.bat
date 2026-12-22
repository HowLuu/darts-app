@echo off
rem Startet die Tests der Spiellogik im Browser. Doppelklick genuegt.
rem Beenden: Fenster schliessen oder Strg+C.
rem Eigener Port 8090, damit die gespeicherte App auf Port 8080 die Testseite nicht verdeckt.
cd /d "%~dp0"
title Darts-App (Tests)
echo Testseite: http://localhost:8090/tests/index.html
echo Nennt der Server gleich einen anderen Port, bitte diesen in der Adresse verwenden.
start "" /b cmd /c "ping -n 3 127.0.0.1 >nul & start http://localhost:8090/tests/index.html"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\serve.ps1" -Port 8090 -NoBrowser
pause
