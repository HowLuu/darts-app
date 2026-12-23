# Darts – Scoreboard & Training

Persönliche Darts-App (Dartszähler, Training, Statistik). Läuft im Browser, ohne Server und ohne Cloud.
**Stand: Version 0.4.0 – Phase 2 (Spiellogik).** Die App ist auf das iPhone ausgerichtet und hat vier Erscheinungsbilder.
Die Spiellogik (Regeln, Best of, Feste Legs, Rückgängig, Korrektur, Checkout-Tabelle, Statistik) ist fertig und getestet, aber noch
nicht mit der Oberfläche verbunden. Der Spielbildschirm bleibt bis Phase 3 eine **bedienbare Vorschau** mit eigener, einfacher
Rechenlogik und speichert nichts. Konzept: Version 1.0 mit Ergänzung „Mobile First“.

## App starten

**Am Windows-PC:** Ordner entpacken (nicht aus der ZIP-Datei heraus starten), dann **Doppelklick auf `start.bat`**.
Das schwarze Fenster offen lassen, solange du die App benutzt.

**Auf dem iPhone/iPad (gleiches WLAN wie der PC):**
1. Am PC **Doppelklick auf `start-iphone.bat`** (braucht Python; `start.bat` braucht es nicht).
2. Fragt Windows nach der Firewall: „Private Netzwerke“ erlauben.
3. Im schwarzen Fenster steht eine Zeile wie `http://192.168.178.23:8080/`. Diese Adresse in Safari auf dem iPhone eintippen.
4. Optional: Teilen › „Zum Home-Bildschirm“. Dann startet die App ohne Safari-Leisten.

Wichtig: Über das WLAN gibt es **keinen Offline-Betrieb** (dafür braucht Safari https). In den Einstellungen steht dann
„Offline-Betrieb: Nur über HTTPS oder localhost“ – das ist in diesem Fall richtig. Offline auf dem iPhone kommt mit GitHub Pages in Phase 7.

## So prüfst du Phase 2 (ca. 1 Minute, am PC)

**Doppelklick auf `start-tests.bat`.** Der Browser öffnet eine Testseite, oben steht nach etwa 20 Sekunden „186 bestanden, 0 fehlgeschlagen“.
Das schwarze Fenster danach schließen.

## So prüfst du die Oberfläche aus Phase 1b (ca. 10 Minuten, am besten auf dem iPhone)

Navigation und Design
- [ ] Einstellungen › Erscheinungsbild: Green, Dark, Blue und Red antippen; Auswahl bleibt nach dem Neustart der App.
- [ ] iPhone hochkant: Tab-Leiste unten, hellgrauer Hintergrund (Green), weiße Gruppen, große Seitentitel.
- [ ] Beim Scrollen (z. B. Einstellungen) erscheint oben eine kleine Titelleiste.
- [ ] iPad hochkant: Tab-Leiste unten. iPad quer und PC (Fenster breit): Seitenleiste links.

Spiel einrichten
- [ ] Spielen: 301/501, Best of, Solo/2 Spieler, erster Anwurf. „Spiel starten“ öffnet den Spielbildschirm.

Spielbildschirm (ohne Tab-Leiste, nichts scrollt)
- [ ] Zahlentasten zeigen S1–S20. Triple antippen → sofort T1–T20. Nach einem Dart springt die Auswahl auf Single zurück (S1–S20).
- [ ] Gleiches mit Double (D1–D20). Double zweimal antippen = zurück auf Single.
- [ ] Bull (25), Bullseye (50), Miss und die Schnellwahl erfassen je genau einen Dart.
- [ ] Nach drei Darts wechselt der Spieler; die **letzte Aufnahme** bleibt in der Spielerkarte sichtbar (Darts + Summe).
- [ ] Rückgängig: erst die Darts der laufenden Aufnahme, dann die vorige Aufnahme – auch über den Spielerwechsel hinweg.
- [ ] Ab Rest 170 erscheint der Checkout-Weg in Orange.
- [ ] Bust (z. B. überwerfen): Darts rot durchgestrichen, „Bust“, Rest bleibt.
- [ ] Checkout: Rest zeigt **0** und „Leg gewonnen mit …“, keine negative Zahl.
- [ ] iPhone quer: Anzeige links, Tasten rechts.

Schnellwahl
- [ ] Einstellungen › Schnellwahl-Tasten: Taste antippen, Trefferart + Zahl (oder Bull/Bullseye) wählen. Miss ist fest.
- [ ] Danach ein Spiel starten: Die neuen Tasten erscheinen oben im Tastenfeld.
- [ ] Hinweis: Die Auswahl gilt, solange die App geöffnet ist. Dauerhaft gespeichert wird sie ab Phase 4.

Bitte melde mir alles, was unpraktisch, zu klein, abgeschnitten oder falsch berechnet ist (am liebsten mit Bildschirmfoto).

## Ordnerstruktur

```
index.html, version.js, manifest.webmanifest, service-worker.js, start.bat, start-iphone.bat, start-tests.bat
css/        Design-System (variables, base, layout, components, pages)
js/app.js   Einstieg: Navigation, Seitenwechsel, Update-Hinweis
js/config.js, js/texts/de.js     Einstellungen und alle deutschen Texte
js/ui/      Bausteine (dom, icons, components, nav, router, segments) und pages/ (9 Seiten)
js/theme-boot.js, js/state/theme.js   Erscheinungsbild (dauerhaft gespeichert)
js/state/   quickpicks.js – Schnellwahl-Einstellung (bis Phase 4 nur im Arbeitsspeicher)
            match.js – laufendes Spiel, ruft js/core/ auf; match-view.js – Anzeigewerte daraus (beide noch ohne Oberfläche)
js/preview/ x01-preview.js – VORLÄUFIGE Rechenlogik des Spielbildschirms (wird in Phase 3 ersetzt)
js/core/    Spiellogik ohne Oberfläche und Speicherung:
            segments (Treffer), model (Datensätze), x01 (Regeln, Ablauf, Rückgängig), correction (Korrektur),
            checkout-table und checkout (Checkout-Hilfe), stats (Statistik und Kontrollsummen)
js/data/                         leer, für die Speicherung (Phase 4)
js/pwa/     Service-Worker-Anbindung
assets/icons/                    App-Icons
tools/      serve.py (lokaler Server, --lan für iPhone), serve.ps1, make_icons.py
tests/      index.html (Testseite im Browser), core/ (Spiellogik), state/ (Spielzustand), ui/ (Oberfläche),
            run-core.mjs, run-static.mjs, run-logic.mjs (nur Node), run-browser.mjs (Node + Python + Playwright)
.github/    workflows/tests.yml – automatische Tests bei GitHub in Chromium und WebKit
docs/       CHANGELOG.md, TESTBERICHT.md
```

## Updates der App

Die App legt sich im Browser-Zwischenspeicher ab und erkennt neue Versionen selbst („Aktualisieren“).
Wer Dateien ändert, muss in `version.js` die Versionsnummer erhöhen.
Hast du Version 0.1.0 schon im Browser geöffnet, erscheint beim nächsten Öffnen der Hinweis zum Aktualisieren.

## Tests (optional, nur für die Entwicklung)

Ohne Zusatzprogramme: `start-tests.bat` (Spiellogik, Spielzustand, Oberfläche und bestehende Logik-Prüfungen im Browser).

Bei GitHub: nach jedem Push automatisch (Reiter „Actions“). WebKit ersetzt keinen Test auf dem iPhone.

Mit Node: `node tests/run-core.mjs`, `node tests/run-static.mjs`, `node tests/run-logic.mjs` und `node tests/run-browser.mjs` (braucht Playwright und Chrome).
