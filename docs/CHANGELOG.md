# Änderungen

## In Arbeit – Phase 4: Speicherung (Ziel 0.6.0, noch nicht veröffentlicht)

Schritt 2: Datenbank und Schema (2026-12-28). In der App ändert sich nichts, es wird weiterhin nichts gespeichert. Die Versionsnummer bleibt bis zum Abschluss 0.5.1.

Neu
- Datenschicht in `js/data/` ohne zusätzliche Bibliothek: Datenbank `darts-app`, Schema 1 mit acht Tabellen (Profile, Spiele, Legs, Aufnahmen, Darts, Korrekturprotokoll, Einstellungen, Gerät).
- Umwandlung von einer Schemaversion zur nächsten. Scheitert sie, bleibt der alte Stand vollständig.
- Strenges Schreiben, neue Verbindung nach einem Abbruch, Zeitgrenze beim Öffnen und feste Fehlerarten.
- Drei neue Dateien in der Offline-Liste des Service Workers (damit 59 Einträge). Die Cache-Strategie ist unverändert.

Schritt 3: Spiele schreiben, laden und prüfen (2026-12-29). Auch damit ist in der App nichts anders zu sehen, sie benutzt die neuen Funktionen noch nicht. Einzige Ausnahme im laufenden Spiel ist das Korrekturprotokoll im Arbeitsspeicher, das nirgends angezeigt wird.

Neu
- Ein Spiel lässt sich mit allen Darts, Aufnahmen, Legs und dem Korrekturprotokoll speichern und laden. Geschrieben wird nur, was sich geändert hat, und immer ganz oder gar nicht.
- Beim Laden wird jedes Spiel geprüft und aus den Darts nachgerechnet. Beschädigte Spiele werden mit Grund gemeldet und bleiben unverändert gespeichert. Weichen nur berechnete Werte ab, gilt die Rechnung.
- Gespeichert wird ein Spiel erst ab dem ersten Dart. Wird der einzige aktive Dart rückgängig gemacht, verschwindet das Spiel ganz aus der Datenbank. Der nächste Dart speichert es neu, ohne den zurückgenommenen Dart und ohne Protokolleintrag dazu.
- Spiellogik: Pausieren, Fortsetzen und Abbrechen sowie ein Name je Spieler im Match. In der App noch nicht erreichbar.
- Zwei weitere Dateien in der Offline-Liste (jetzt 61 Einträge).

Geändert
- Korrekturprotokoll: Rückt ein Dart durch eine Korrektur an eine andere Stelle, bekommt er einen eigenen Eintrag mit vorheriger und neuer Zuordnung, Zeitpunkt, Grund und Verweis auf die auslösende Korrektur. Unveränderte Darts bekommen keinen.

Schritt 4, Teil A: Speichern und Wiederherstellen (2026-12-31). Ab hier speichert die App. Auf iPhone und iPad von Lukas geprüft (2027-01-01).

Neu
- Das offene Spiel wird ab dem ersten Dart nach jeder Aktion auf dem Gerät gespeichert. Nach einem Neustart steht es auf „Start“ mit „Fortsetzen“, ein beendetes Match mit „Ergebnis ansehen“. Es öffnet sich nie von selbst (E9).
- Fällt der Speicher aus, läuft das Spiel weiter: bleibender Hinweis im Spiel und auf jeder Seite, neue Versuche und eine Notfallkopie des ganzen offenen Spiels (E8).
- Ein zweites Fenster speichert nicht und zeigt „Schon geöffnet“. Wird das erste geschlossen, übernimmt es dessen Stand (E10).
- Ein beschädigtes Spiel wird auf „Start“ gemeldet, bleibt gespeichert und hindert nicht am Weiterspielen.
- Einstellungen: „Dauerhafter Speicher“ zeigt, ob der Browser die Daten auch bei wenig Platz behält. Die App bittet nach dem ersten Speichern einmal darum.
- Zwei neue Dateien in der Offline-Liste (jetzt 63 Einträge).

Geändert
- Gäste bekommen je Match eine neue, eindeutige Kennung statt `player-2`. Der Hauptspieler behält `player-1` (E21).
- Der Browser am PC fragt beim Neuladen nur noch nach, solange etwas nicht gespeichert ist.
- Texte, die einen Verlust beim Neuladen ankündigten, sind weg oder angepasst: „Neues Spiel“, „Vorhandenes Spiel ersetzen?“, „Spiel neu starten?“, „Aktualisieren?“ und die Fehlerseite.
- Lädt eine neue Version nach „Fertig“ die App neu, wartet sie, bis das Match gespeichert ist.

Behoben
- Hochkant auf schmalen Bildschirmen (320 bis 375 px) konnten drei Treffer unter „Letzte Aufnahme“ mit breiter Schrift in zwei Zeilen umbrechen. Dadurch rutschte „Zurück“ einige Pixel nach unten. Sie bleiben jetzt in einer Zeile.

Schritt 4, Teil B: Verlassen, Fortsetzen und Abbrechen (2027-01-01). Auf iPhone und iPad noch nicht geprüft.

Neu
- „Verlassen“ pausiert das Spiel. Mehrere Spiele können offen sein: Auf „Start“ steht das zuletzt gespielte als Karte, die anderen darunter als Zeilen mit Datum und Uhrzeit. Antippen setzt genau dieses Spiel fort.
- Menü › „Spiel abbrechen“ beendet das Match nach einer Abfrage endgültig, ohne Sieg oder Niederlage, und führt zu „Start“. Alle Darts bleiben gespeichert. Ohne Dart wird nichts gespeichert.

Geändert
- „Spiel starten“ fragt nicht mehr, ob das vorhandene Spiel ersetzt werden soll. Das alte ist danach pausiert, nur ein Spiel ohne Dart entfällt.
- Menü › „Neues Spiel starten“ bricht das bisherige Spiel ab und beginnt mit denselben Einstellungen neu. Die Taste, die nichts ändert, heißt im laufenden Spiel jetzt „Weiterspielen“.
- „Fortsetzen“ und „Letzte Spiele“ sind auf „Start“ immer gleich hoch, unabhängig von Solo, zwei Spielern, Leg- oder Matchende.
- Ein pausiertes, gespeichertes Spiel hält eine neue App-Version nicht mehr auf, ein laufendes weiterhin. Mit einem noch nicht geschlossenen Ergebnis wartet sie ebenfalls.
- Spiele, die unter Teil A ersetzt wurden, stehen jetzt als pausiert in der Liste.
- „Fertig“, „Spiel abbrechen“ und der Aufruf des Spielbildschirms ohne Spiel übergeben dem Browser die vollständige Adresse statt nur `#/start` oder `#/spielen`. In der App ist davon nichts zu sehen. Im Rahmen der Testseite öffnete WebKit mit der kurzen Angabe die falsche Seite, siehe Testbericht.

Noch nicht enthalten: Schnellwahl und Checkout-Hilfe dauerhaft speichern sowie die Hinweise zu iPad-Sperre und Safari (Teil C). Abgebrochene und beendete Spiele sind gespeichert, aber erst mit dem Verlauf zu sehen.

## 0.5.1 – Phase 3: Korrekturen nach dem Praxistest (2026-12-28)

Korrekturen aus dem Praxistest von 0.5.0 auf iPhone und iPad. Spielregeln, Datenkern und Statistik sind unverändert.

Neu
- Treffertasten leuchten nach jedem angenommenen Dart 150 ms hellgrau auf und sind schon beim Drücken grau (2026-12-28). Ein ignorierter Tipp leuchtet nicht auf. In der Korrektur gibt es nur das Grau beim Drücken, weil dort sofort die Vorschau erscheint.
- Querformat für iPad und PC (ab 700 px Breite und 521 px Höhe): links der Spielstand mit großem Rest, Leg-Ø und Darts als eigene Zeilen, letzter Aufnahme, Checkout- oder Setup-Hinweis, laufender Aufnahme und Meldung. Rechts die Eingabe über die ganze Höhe, die Tasten wachsen mit dem Fenster statt bei 64 px zu enden. „Rückgängig“ steht mit Abstand in einer eigenen Reihe unter Bull und Bullseye. Die Korrektur benutzt dieselbe Aufteilung.
- Setup-Hinweis: Reichen ein oder zwei Darts der Aufnahme für keinen Checkout, zeigt die Checkout-Hilfe die Felder für eine gute nächste Aufnahme, zum Beispiel bei Rest 94 mit einem Dart „Setup T18 → 40, dann D20“. Der Schalter der Checkout-Hilfe gilt auch dafür.
- Match-Zusammenfassung am Matchende: Ergebnis, Match-Average, Gesamtdarts und gespielte Legs. Bisher standen dort nur die Werte des letzten Legs.

Behoben
- „Nach Update suchen“ meldete „Du hast die neueste Version“, auch wenn die Suche gescheitert war: ohne Netz, bei einem Fehler auf dem Server oder wenn eine Datei der neuen Version fehlte. Jetzt steht dort „Aktualisierung konnte gerade nicht geprüft werden. Bitte später noch einmal versuchen.“ Eine schon bereitliegende Version bleibt angeboten.
- Lud eine neue Version länger als 1,2 Sekunden, stand dort zuerst ebenfalls „Du hast die neueste Version“. Jetzt bleibt „Suche …“ stehen, bis sie bereitliegt, höchstens 20 Sekunden.
- Der Hinweistext nach „Rückgängig“ und nach einem Bust wurde auf iPhones teilweise vom Tastenfeld verdeckt. Er hat jetzt festen Platz, die Texte sind kürzer: „Gast: Aufnahme wieder offen.“, „Leg 1 läuft wieder.“ und „Bust! 0 Punkte. Gast ist dran.“
- Im Querformat ab 1024 px Breite (iPad, PC) blieb im Spiel links ein leerer Streifen von 248 px stehen. Das Spiel nutzt jetzt die ganze Breite.

Geändert
- Rückgängig steht im Hochformat als „Zurück“ rechts neben der Summe der Aufnahme statt direkt neben Bullseye. Die Tippfläche ist rundum 8 px größer als die sichtbare Taste. Bei offenem Menü und offener Sicherheitsabfrage ist sie gesperrt. Im iPhone-Querformat bleibt es neben Bullseye.
- Bull und Bullseye teilen sich im Hochformat und im Querformat von iPad und PC eine Reihe und sind dadurch doppelt so breit.
- Miss ist im Hochformat und im Querformat von iPad und PC weiter von der Schnellwahl entfernt (mindestens 11 statt 6 px) und nur umrandet, damit es nicht wie ein Trefferfeld aussieht.
- Drei Hinweise in der Korrektur nennen die Taste nicht mehr beim Namen, weil sie je nach Ausrichtung anders heißt.
- Die Spielerkarte zeigt Average und Darts des aktuellen Legs („Leg-Ø 31,31 · 48 Darts“) statt des ganzen Matches und beginnt mit jedem Leg neu. Die Berechnung ist unverändert.
- Checkout-Hilfe: 119 über T19 T10 D16 und 74 über T14 D16. Alle anderen Wege sind unverändert, eine Prüfung der ganzen Tabelle ist für später vorgemerkt.
- Mit drei Darts und einem Rest ohne Checkout (169, 168, 166, 165, 163, 162, 159) steht dort jetzt „mit drei Darts nicht möglich“.
- Schnellwahl-Einstellung: Vorschau und Zusammenfassung zeigen 25 und 50 statt „Bull“ und „Bullseye“, die beiden Auswahltasten sehen aus wie im Spiel.
- Auf iPhones ab 831 px Höhe sind die Tasten höchstens 2 px niedriger, damit der Hinweistext Platz hat.

## 0.5.0 – Phase 3: Spielbildschirm (2026-12-25)

Der Spielbildschirm benutzt jetzt die getestete Spiellogik aus 0.4.0. Regeln und Datenkern sind unverändert. Auf iPhone und iPad ist diese Version noch nicht geprüft.

Neu
- Neues Spiel: 301 oder 501, Best of 1/3/5/7 zu zweit, Leg-Anzahl 1–10 zu zweit oder solo, erster Anwurf wählbar oder ausgelost. „Leg-Anzahl“ ersetzt überall die Bezeichnung „Feste Legs“.
- Ganze Matches: Leg-Ende mit Stand, nächstem Werfer, Average und Darts; erst „Nächstes Leg“ startet weiter. Matchende mit Sieger, Unentschieden oder Solo-Ergebnis, danach „Nochmal“ oder „Fertig“.
- Average und Dartzahl je Spieler für das Match, am Leg-Ende zusätzlich für das Leg.
- Checkout-Hilfe aus der abgestimmten Tabelle ab Rest 170, abschaltbar im Menü und in den Einstellungen (gilt bis zum Neuladen).
- Menü im Spiel statt „Neu“: Checkout-Hilfe, Aufnahmen korrigieren, neues Spiel starten (ab dem ersten Dart mit Abfrage).
- Korrektur: Treffer ändern, entfernen oder vergessene Darts ergänzen, auch in früheren Legs. Immer mit Vorschau und „Übernehmen“. Ergänzte und entfernte Darts lassen die folgenden nachrücken, nur im zuletzt gespielten Leg und bis das nächste gestartet ist. Bei einem Widerspruch bleibt alles unverändert.
- „Verlassen“ statt „Beenden“: Das Spiel bleibt offen, eine Karte auf „Neues Spiel“ führt zurück. Auch ein beendetes Match bleibt bis „Fertig“ offen.
- Schutz des laufenden Spiels: Browser am PC fragen vor dem Neuladen nach, im Spiel erscheint kein Update-Hinweis und die App lädt nicht neu.
- Der Bildschirm bleibt im Spiel an, wenn das Gerät es erlaubt (https, als installierte App ab iOS 18.4).

Behoben
- Aktualisierte ein zweiter Tab, während der Tab mit dem Spiel eingefroren war, konnten danach Seiten aus der neuen Version erscheinen. Die App lädt jetzt beim Spielstart alle Seiten vor.

Technik
- Spielzustand und Anzeigewerte in `js/state/` (match, match-view, match-setup, correction, checkout-help). Die Oberfläche enthält keine Spielregel.
- Schnellstart (501, zwei Spieler, Best of 3) ist technisch vorhanden, aber ohne Taste.
- Die Vorschau-Rechnung aus Phase 1b ist vollständig entfernt, ebenso vier unbenutzte Texte.
- Service Worker und Cache-Strategie sind unverändert, der Speicher heißt jetzt `darts-shell-0.5.0`.

Tests
- Automatische Tests bei GitHub in Chromium und WebKit nach jedem Push. Neue Prüfungen für Spielzustand und Oberfläche in elf Größen und allen vier Erscheinungsbildern.
- 24 feste Fälle der alten Vorschau-Rechnung prüfen jetzt Spielzustand und Kern, 300 Zufallsspiele vergleichen Anzeige und Kern.

Bewusst noch nicht enthalten: Speicherung sowie Pausieren, Fortsetzen und Abbrechen (Phase 4). Der Netzwerkabbruch in WebKit aus den Tests ist weiter ungeklärt (siehe Testbericht).

## 0.4.0 – Phase 2: Spiellogik und Datenkern (2026-12-22)

In der App ändert sich fast nichts: Der Spielbildschirm benutzt bis Phase 3 weiter die Vorschau-Logik. Die neue Spiellogik liegt fertig und getestet daneben.

Neu im Kern (`js/core/`, ohne Oberfläche und ohne Speicherung)
- X01-Regeln (301/501, Straight In, Double Out): Bust, Checkout, automatisches Ende der Aufnahme nach dem dritten Dart, Spielerwechsel.
- Spielformate: Best of 1/3/5/7 zu zweit; Feste Legs 1–10 zu zweit und solo. Feste Legs werden immer alle gespielt, Gleichstand ist ein Unentschieden. Solo hat keinen Sieger. Der Anwurf wechselt nach jedem Leg, das nächste Leg wird bewusst gestartet.
- Rückgängig über Aufnahmen, Spieler, Legs und das Matchende bis zum ersten Dart, solange das Spiel nicht geschlossen ist.
- Korrektur beliebiger Darts als Entwurf (Treffer oder Ziel ändern, entfernen, einfügen) mit Vorschau der Folgen. Widersprüche verhindern das Übernehmen, es wird nie automatisch etwas gelöscht.
- Checkout-Tabelle mit 285 Einträgen für 3, 2 und 1 Dart (Grundlage: Finish-Liste von dartn.de, mit den abgestimmten Änderungen). Der angezeigte Weg bleibt nur, wenn exakt das vorgeschlagene Feld getroffen wurde.
- Statistikfunktionen nach Konzept 8.5, 8.7 und 8.8 samt Kontrollsummen.

Architekturentscheidungen
- Maßgeblich sind nur die einzelnen Darts. Rest, Bust, Aufnahmen, Legs, Ergebnis und Statistik werden immer daraus neu berechnet.
- Jeder Dart behält seine ID, auch wenn sich seine Reihenfolge ändert. Entfernte Darts bleiben markiert erhalten und stehen im Korrekturprotokoll.
- Vorschau und Kern sind getrennt. Gemeinsam sind nur die Trefferfelder und Punktwerte (`js/core/segments.js`), `js/ui/segments.js` enthält nur noch die Beschriftungen.

Geändert
- Hinweis zu Spielbeginn: „Vorschau bis Phase 3.“ Der frühere Text nannte Phase 2 und war auf dem iPhone-Format zu lang für eine Zeile.

Tests
- 94 neue Prüfungen des Kerns (`tests/core/`), `tests/run-core.mjs` für Node.
- Neue Testseite im Browser: Doppelklick auf `start-tests.bat`, ohne Node oder andere Programme.

Bewusst noch nicht enthalten: Anbindung an den Spielbildschirm (Phase 3), Speicherung sowie Pausieren, Fortsetzen und Abbrechen (Phase 4).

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
