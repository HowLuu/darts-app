# Testbericht Phase 1b (Version 0.2.0)

Stand: 2026-12-21. Getestet wurde automatisiert in einer Linux-Umgebung mit **Google Chrome** (Playwright) und Node 22.
iPhone, iPad und Safari waren dabei **nicht** verfügbar: Bildschirmgrößen wurden in Chrome nachgestellt. Alle Testskripte liegen in `tests/`.

## Ergebnis in Kürze

| Testreihe | Ergebnis |
|---|---|
| Statische Prüfungen (`tests/run-static.mjs`) | 45 bestanden, 0 fehlgeschlagen |
| Logik-Prüfungen (`tests/run-logic.mjs`) | 41 bestanden, 0 fehlgeschlagen |
| Browser-Prüfungen in Chrome (`tests/run-browser.mjs`) | 144 bestanden, 0 fehlgeschlagen (3 Läufe in Folge ohne Fehler) |

## Getestet – deine Schwerpunkte

| Schwerpunkt | Wie geprüft | Ergebnis |
|---|---|---|
| Mobile Darstellung und Navigation | Chrome mit 12 Fenstergrößen (iPhone 320–430 px hoch/quer, iPad 820/1024 hoch und 1024/1180 quer, PC 600–1920 px): Navigationsform, kein seitliches Überlaufen, Tippflächen, Listen ohne Überlappung, kleine Titelleiste beim Scrollen; Bildschirmfotos angesehen | bestanden |
| Navigation je Gerät | Tab-Leiste bei iPhone, iPad hochkant und schmalem PC-Fenster; Seitenleiste bei iPad quer und PC ≥ 1024 px quer | bestanden |
| Dynamische Zahlentasten | Start S1–S20; Triple → T1–T20; Double → D1–D20 (alle 20 Tasten geprüft) | bestanden |
| Zurück auf Single nach jedem Dart | nach T20, D16, nach Schnellwahl-Taste; Double zweimal antippen = Single | bestanden |
| Schnellwahl | Einstellungen › Schnellwahl: Tasten 1–4 ändern, Bull/Bullseye, Tausch bei Doppelbelegung, Miss fest, Standard wiederherstellen; neue Tasten erscheinen im Spiel und erfassen den richtigen Dart | bestanden |
| Aktuelle und letzte Aufnahme | drei Darts + Summe sichtbar; letzte Aufnahme bleibt sichtbar, während der Gegner wirft; Bust rot durchgestrichen | bestanden |
| Rückgängig über mehrere Aufnahmen | im Browser über 2 Spielerwechsel bis zum Spielbeginn; in der Logik über 9 Darts/3 Aufnahmen, nach Bust und nach Checkout | bestanden |
| Darstellung nach dem Checkout | 141 (T20 T19 D12) und 60 (S20 D20) im Browser; deine Fälle 13 (S1 D6) und 75 (Bull, Bullseye) in der Logik: Rest 0, „Leg gewonnen“, nur geworfene Darts | bestanden |
| Spielbildschirm ohne Scrollen | 8 Fenstergrößen: nichts scrollt, alle 31 Tasten im Bild | bestanden |

Außerdem weiterhin geprüft: Seitenwechsel, Zurück/Vor, Tastatur, Offline-Betrieb am PC, Update-Ablauf, Farbkontraste (inkl. Orange: 5,5:1 auf hellem Orange, 6,3:1 auf Weiß), keine Konsolenfehler.

## Gefundene und behobene Fehler

1. In den Einstellungen überlappten „Entwicklungsstand“ und „Phase 1b – Mobile First“ auf dem iPhone. Behoben, Prüfung ergänzt.
2. Die Double/Triple-Tasten waren auf kleinen iPhones nur 36–43 px hoch. Jetzt mindestens 44 px.
3. Die Tab-Leiste war 3 px höher als vorgesehen. Korrigiert.
4. Fünf Fehler lagen in meinen eigenen Tests, nicht in der App (z. B. D16 als 16 statt 32 Punkte gerechnet). Korrigiert.

## Grenzen, die du kennen solltest

- **Tastengröße im iPhone-Querformat:** dort sind die Tasten etwa 37 px hoch (Hochformat ≥ 44 px), weil sechs Tastenreihen in 390 px Höhe passen müssen.
- **Vorschau-Logik:** Der Spielbildschirm rechnet mit vorläufiger Logik (`js/preview/`). Best of, Pausieren und Speichern fehlen bewusst.
- **Checkout-Vorschlag:** vereinfacht (ein Weg, nicht immer der Profi-Weg, z. B. 61 = T19 D2). Die echte Checkout-Tabelle folgt in Phase 2.
- **Schnellwahl:** gilt bis Phase 4 nur, solange die App geöffnet ist.

## Noch auf deinem iPhone zu prüfen (hier nicht testbar)

- **Safari/iOS** generell: Schrift San Francisco, Darstellung, Unschärfe der Tab-Leiste.
- **Notch und Home-Balken** (Safe Areas): Abstand oben im Spielbildschirm und unter dem Tastenfeld.
- **Echte Touch-Bedienung**: Treffsicherheit der Tasten mit dem Daumen, kein versehentliches Zoomen.
- **„Zum Home-Bildschirm“**: Start ohne Safari-Leisten.
- **Zugriff über WLAN** mit `start-iphone.bat` (Windows-Firewall, Adresse). Offline-Betrieb ist darüber nicht möglich (braucht https, Phase 7).

Auch nicht getestet: `start.bat`, `start-iphone.bat` und `serve.ps1` unter Windows (kein Windows hier; nur ASCII/Zeilenenden geprüft), Microsoft Edge und Firefox.
