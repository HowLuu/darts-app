# Änderungen

## 0.3.1 – Korrektur gegen die iOS-Unschärfe am oberen Rand (2026-12-22)

- Neu: 11 px hoher, vollständig durchsichtiger und nicht antippbarer Streifen am oberen Rand (`.ios-top-strip` in `css/layout.css`, ein Element in `index.html`). Nur in der installierten App auf iPhone und iPad im Hochformat. Er verdeckt nichts, auch nicht beim Scrollen: Die Hintergrundfarbe ist nur angegeben und wird wegen `background-clip: text` nicht gezeichnet.
- Anlass: In der App vom Home-Bildschirm (iOS 27.2.1) ist die Schrift oben leicht unscharf, in Safari nicht. Wahrscheinliche Ursache ist ein Effekt von iOS. Test auf dem iPhone am 2026-12-22 erfolgreich: Mit dem Streifen ist die Schrift oben scharf.
- Unverändert: Safari, PC, Querformat, untere Menüleiste, Abstände und Safe Areas, Spiellogik, Checkout-Hilfe.
- Entfernen: den markierten Block in `css/layout.css` und das Element in `index.html` löschen, Version erhöhen.

## 0.3.0 – Phase 1b: Optik und mobile Bedienung (2026-12-22)

Neu
- Vier Erscheinungsbilder unter Einstellungen › Erscheinungsbild: Green (Standard), Dark, Blue, Red. Mit kleiner Vorschau, Wechsel sofort beim Antippen, Auswahl bleibt auf dem Gerät gespeichert, Standard jederzeit wiederherstellbar.
- Aktiver Spieler im Spiel deutlich hervorgehoben: farbige Fläche und Rahmen, Name und Restpunktzahl in kräftiger Akzentfarbe. Der andere Spieler bleibt neutral grau.

Geändert
- Tab-Leiste: fünf gleich breite Spalten, Schriftgröße passt sich an, „Einstellungen“ wird nicht mehr abgeschnitten.
- Seitentitel sitzen deutlich höher (die unsichtbare kleine Titelleiste belegt keinen Platz mehr).
- Spielbildschirm: Abstand zwischen Statusleiste/Dynamic Island und „Beenden / Vorschau / Neu“, Titel genau mittig.
- Spielbildschirm: Tastenhöhe richtet sich nach dem wirklich freien Platz. Karten, Checkout-Hilfe und Tastenfeld überlappen auf niedrigen Bildschirmen (Safari mit eingeblendeten Leisten) nicht mehr.
- Querformat iPhone: seitliche Safe Area wurde doppelt gerechnet, behoben; Tasten dort höher.
- Orange (Checkout), Erfolg und Bust haben eigene Farben, unabhängig vom Akzent.

Technik
- Alle Farben zentral in `css/variables.css` über `data-theme`. `js/theme-boot.js` lädt die Auswahl vor dem ersten Zeichnen, `js/state/theme.js` ist die Schnittstelle für die App (in Phase 4 auf IndexedDB umstellbar).
- Spiellogik unverändert (Phase 2 nicht begonnen).

## 0.2.0 – Phase 1b: Mobile First (2026-12-21)

Grundlage: freigegebene iPhone-Design-Vorschau und Konzept-Ergänzung „Mobile First“.

Geändert
- Design im iOS-Stil: hellgrauer Hintergrund, weiße abgerundete Gruppen, große Seitentitel mit kleiner Titelleiste beim Scrollen, Grundschrift 17 px, Antipp-Rückmeldung statt Hover. Grün bleibt Hauptfarbe, neu ist warmes Orange nur für die Checkout-Hilfe.
- Navigation: Tab-Leiste unten auf iPhone und iPad hochkant; Seitenleiste auf iPad quer und PC (ab 1024 px Breite im Querformat).
- Alle Seiten neu gestaltet: Start, Spielen (jetzt mit Auswahl Startwert, Format, Spieler, Anwurf), Training, Statistik, Einstellungen, Design-Vorschau.
- Version 0.2.0, Entwicklungsstand „Phase 1b – Mobile First“.

Neu
- Spielbildschirm als bedienbare Vorschau (Vollbild, ohne Scrollen): große Restpunktzahl, laufende Aufnahme mit Summe, letzte Aufnahme je Spieler dauerhaft sichtbar, Rückgängig über mehrere Aufnahmen und Spielerwechsel, Checkout-Hilfe in Orange, Rest 0 nach dem Checkout.
- Dart-Eingabe: Single vorausgewählt, Double/Triple gelten für einen Dart; die 20 Zahlentasten zeigen S1–S20, D1–D20 oder T1–T20. Eigene Tasten für Bull (25), Bullseye (50) und Miss.
- Schnellwahl unter Einstellungen frei wählbar (vier Tasten, Miss fest). Gilt bis Phase 4 nur, solange die App geöffnet ist.
- Querformat: Anzeige links, Tasten rechts (iPhone, iPad, PC).
- `start-iphone.bat` und `serve.py --lan` zeigen die Adresse für Safari auf dem iPhone.
- Neue Tests: `tests/run-logic.mjs` (41 Prüfungen); Browser-Tests auf 144 Prüfungen erweitert.

Bewusst noch nicht enthalten: getestete Spiellogik und Checkout-Tabelle (Phase 2), Best of, Pausieren/Fortsetzen, Speicherung (Phase 3/4).

## 0.1.0 – Phase 1: Fundament (2026-12-21)

Neu (alles ist neu, es gab noch keinen Code):

- Projektstruktur mit sauber getrennten Ordnern (Oberfläche, Texte, PWA, später Spiellogik und Datenhaltung).
- Design-System: helles Design, grüner Akzent, einheitliche Farben, Abstände, Schriften, Buttons, Karten, Listen, Hinweise. Mindest-Tippgröße 48 px, Rücksicht auf Notch/Home-Balken (Safe Areas), Option "Bewegung reduzieren".
- Navigation mit 5 Bereichen (Start, Spielen, Training, Statistik, Einstellungen): Tab-Leiste unten auf Handy, Seitenleiste auf iPad/PC, flache Leiste im Querformat des iPhones.
- Seitenwechsel über Adresse (#/start …), funktioniert mit Zurück/Vor und später auf GitHub Pages.
- 6 Seiten als Platzhalter mit Hinweis, in welcher Phase sie entstehen; Einstellungen mit Versions- und Statusanzeige; Design-Vorschau.
- PWA-Grundgerüst: Manifest, Icons, Service Worker mit Offline-Cache, Update-Hinweis mit "Aktualisieren".
- Lokaler Start: `start.bat`, `tools/serve.py`, Ersatz `tools/serve.ps1`.
- Tests: 39 statische Prüfungen und 69 Browser-Prüfungen.

Nicht enthalten (bewusst, spätere Phasen): Spiellogik, Spielbildschirm, Speicherung, Statistik, Training, Export/Import.
