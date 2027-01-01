# Darts – Scoreboard & Training

Persönliche Darts-App (Dartszähler, Training, Statistik). Läuft im Browser, ohne Server und ohne Cloud.
**Stand: Version 0.5.1 – Phase 3 (Spielbildschirm).** Die App ist auf das iPhone ausgerichtet und hat vier Erscheinungsbilder.
Ganze Matches (301/501, Best of oder Leg-Anzahl, zu zweit oder solo) sind spielbar, mit Checkout-Hilfe, Rückgängig und Korrektur.
Getestet ist die Version am Windows-PC sowie auf iPhone und iPad, dort auch das Update von 0.5.0 auf 0.5.1, Offline-Betrieb, App-Wechsel und
wach bleibender Bildschirm; das Update von 0.4.0 auf 0.5.1 ist nur am PC simuliert (Einzelheiten in `docs/TESTBERICHT.md`).
**In Arbeit (Zweig `phase-4`, noch nicht veröffentlicht):** Offene Spiele werden auf dem Gerät gespeichert und auf „Start“ mit „Fortsetzen“
angeboten, auch mehrere. Das Speichern eines Spiels ist auf iPhone und iPad geprüft, mehrere offene Spiele und „Spiel abbrechen“ noch nicht. Die veröffentlichte Version 0.5.1 speichert noch keine Spiele. Konzept: Version 1.0 mit Ergänzung „Mobile First“.

## App starten

**Am Windows-PC:** Ordner entpacken (nicht aus der ZIP-Datei heraus starten), dann **Doppelklick auf `start.bat`**.
Das schwarze Fenster offen lassen, solange du die App benutzt.

**Auf dem iPhone/iPad (gleiches WLAN wie der PC):**
1. Am PC **Doppelklick auf `start-iphone.bat`** (braucht Python; `start.bat` braucht es nicht).
2. Fragt Windows nach der Firewall: „Private Netzwerke“ erlauben.
3. Im schwarzen Fenster steht eine Zeile wie `http://192.168.178.23:8080/`. Diese Adresse in Safari auf dem iPhone eintippen.
4. Optional: Teilen › „Zum Home-Bildschirm“. Dann startet die App ohne Safari-Leisten.

Wichtig: Über das WLAN gibt es **keinen Offline-Betrieb** (dafür braucht Safari https). In den Einstellungen steht dann
„Offline-Betrieb: Nur über HTTPS oder localhost“ – das ist in diesem Fall richtig. Offline geht auf dem iPhone mit der
veröffentlichten App auf GitHub Pages (https).

## Automatische Prüfung (ca. 1 Minute, am PC)

**Doppelklick auf `start-tests.bat`.** Der Browser öffnet eine Testseite, oben steht nach ein bis zwei Minuten „561 bestanden, 0 fehlgeschlagen“.
Das schwarze Fenster danach schließen.

## So prüfst du die Oberfläche von Hand (ca. 10 Minuten, am besten auf dem iPhone)

Navigation und Design
- [ ] Einstellungen › Erscheinungsbild: Green, Dark, Blue und Red antippen; Auswahl bleibt nach dem Neustart der App.
- [ ] iPhone hochkant: Tab-Leiste unten, hellgrauer Hintergrund (Green), weiße Gruppen, große Seitentitel.
- [ ] Beim Scrollen (z. B. Einstellungen) erscheint oben eine kleine Titelleiste.
- [ ] iPad hochkant: Tab-Leiste unten. iPad quer und PC (Fenster breit): Seitenleiste links.

Spiel einrichten
- [ ] Spielen: 301/501, Solo/2 Spieler, Best of (1, 3, 5, 7) oder Leg-Anzahl (1 bis 10), erster Anwurf. Bei Solo gibt es nur die Leg-Anzahl.
- [ ] „Spiel starten“ öffnet den Spielbildschirm mit deinen Einstellungen im Titel, z. B. „501 · Best of 3“.

Spielbildschirm (ohne Tab-Leiste, nichts scrollt)
- [ ] Zahlentasten zeigen S1–S20. Triple antippen → sofort T1–T20. Nach einem Dart springt die Auswahl auf Single zurück (S1–S20).
- [ ] Gleiches mit Double (D1–D20). Double zweimal antippen = zurück auf Single.
- [ ] Bull (25), Bullseye (50), Miss und die Schnellwahl erfassen je genau einen Dart.
- [ ] Jede Treffertaste leuchtet beim Antippen kurz grau auf, in allen vier Erscheinungsbildern.
- [ ] Nach drei Darts wechselt der Spieler; die **letzte Aufnahme** bleibt in der Spielerkarte sichtbar (Darts + Summe).
- [ ] Rückgängig: erst die Darts der laufenden Aufnahme, dann die vorige Aufnahme – auch über den Spielerwechsel hinweg.
- [ ] Hochkant heißt die Taste „Zurück“ und steht rechts neben der Summe der Aufnahme. Sie lässt sich mit dem Daumen gut treffen, auch knapp neben dem
      sichtbaren Rand. Quer steht „Rückgängig“ auf iPad und PC mit Abstand allein unter Bull und Bullseye, auf dem iPhone neben Bullseye.
- [ ] Miss steht hochkant etwas abgesetzt neben der Schnellwahl und ist nur umrandet.
- [ ] Ab Rest 170 erscheint der Checkout-Weg in Orange.
- [ ] Reichen ein oder zwei Darts nicht mehr, steht dort ein Setup, zum Beispiel bei Rest 94 mit einem Dart: „Setup T18 → 40, dann D20“.
- [ ] Bust (z. B. überwerfen): Darts rot durchgestrichen, „Bust“, Rest bleibt.
- [ ] Checkout: Rest zeigt **0** und „Leg gewonnen mit …“, keine negative Zahl. Die Tasten sind gesperrt, Rückgängig geht.
- [ ] Leg-Ende: An der Stelle der Tasten stehen Leggewinner, Stand, nächster Werfer, Average und Darts des Legs. Erst „Nächstes Leg“ startet weiter.
- [ ] Die Spielerkarte zeigt Average und Darts nur für das aktuelle Leg („Leg-Ø“) und beginnt im nächsten Leg neu. Am Matchende stehen Match-Average, Gesamtdarts und gespielte Legs im Ergebnis.
- [ ] Matchende: Matchsieger, „Unentschieden“ oder bei Solo „Alle Legs gespielt“. „Nochmal“ startet mit denselben Einstellungen und demselben
      ersten Spieler. „Fertig“ schließt das Match und öffnet „Neues Spiel“, danach geht kein Rückgängig mehr.
- [ ] Rückgängig nach Leg-Ende, direkt nach „Nächstes Leg“ und nach Matchende öffnet das Leg wieder.
- [ ] „Menü“ öffnet an der Stelle der Tasten vier Punkte, am Matchende drei. „Schließen“ ändert nichts. „Aufnahmen korrigieren“ geht ab dem ersten Dart.
- [ ] Korrektur öffnen: auf einen geworfenen Dart, auf „Letzte Aufnahme“ oder Menü › Aufnahmen korrigieren (alle Aufnahmen, auch frühere Legs).
- [ ] Treffer ändern: Dart antippen, neuen Treffer eingeben. Die Vorschau zeigt vorher und nachher. Erst „Übernehmen“ ändert das Spiel.
- [ ] Vergessener Dart: „+ 1“, „+ 2“ oder „+ 3“ antippen, Treffer eingeben. Die folgenden Darts rücken nach, auch zum anderen Spieler.
- [ ] Dart zu viel: Dart antippen, „Entfernen“. Auch hier rücken die folgenden Darts nach.
- [ ] „Weiter ändern“ sammelt mehrere Korrekturen, „Abbrechen“ verwirft alle.
- [ ] Nachrücken geht nur im zuletzt gespielten Leg und nur, bis das nächste gestartet ist. Sonst ist „Übernehmen“ gesperrt und der Grund steht da.
- [ ] Menü › Checkout-Hilfe: Ausschalten blendet den Checkout-Weg sofort aus, nichts verschiebt sich. Derselbe Schalter steht in den Einstellungen.
      Nach dem Neuladen der App ist die Hilfe wieder an.
- [ ] Menü › Neues Spiel starten: vor dem ersten Dart ohne Rückfrage, danach mit. „Weiterspielen“ ändert nichts, „Neu starten“ bricht das Spiel ab
      und beginnt mit denselben Einstellungen.
- [ ] Menü › Spiel abbrechen: fragt immer nach. „Weiterspielen“ ändert nichts, „Spiel abbrechen“ beendet das Match ohne Sieger und öffnet „Start“.
      Es wird dort nicht mehr angeboten, seine Darts bleiben gespeichert. Ohne Dart sagt die Abfrage, dass nichts gespeichert wird.
- [ ] „Verlassen“ pausiert das Spiel ohne Rückfrage: Auf „Neues Spiel“ steht oben die Karte „Offenes Spiel“ mit Format, Leg, Legstand, Rest und Spieler am Zug.
      „Zurück zum Spiel“ öffnet es genau so, wie es war, auch nach einem Besuch anderer Seiten.
- [ ] Auch ein beendetes Match bleibt nach „Verlassen“ offen, Rückgängig geht weiter. Erst „Fertig“ oder ein neues Spiel schließt es.
- [ ] „Verlassen“ und dann „Spiel starten“: Das neue Spiel beginnt ohne Rückfrage, das alte steht pausiert auf „Start“. Nur ein Spiel ohne Dart entfällt.
- [ ] Während des Spiels bleibt der Bildschirm an, am Matchende und nach „Verlassen“ geht er wie gewohnt aus. Als App vom Home-Bildschirm
      braucht das iOS 18.4 oder neuer. Über das WLAN (http) geht es nicht, dafür braucht der Browser https.
- [ ] iPhone quer: Anzeige links, Tasten rechts.
- [ ] iPad quer und PC: links beide Spieler mit großem Rest, Leg-Ø, Darts und letzter Aufnahme, rechts die Eingabe über die ganze Höhe. Nichts scrollt, auch beim Ändern der Fenstergröße.

Speichern und Fortsetzen
- [ ] Ein paar Darts werfen, die App ganz schließen und neu öffnen: Auf „Start“ steht das Spiel mit „Fortsetzen“, jeder Dart ist da.
- [ ] Dasselbe nach einem Bust, am Leg-Ende, nach einer Korrektur und am Matchende (dort „Ergebnis ansehen“). Rückgängig geht danach weiter.
- [ ] Nach „Fertig“ wird das Match nicht mehr angeboten. Ein Spiel ohne Dart wird nicht gespeichert.
- [ ] Mehrere Spiele beginnen und verlassen: Auf „Start“ steht das zuletzt gespielte als Karte, die anderen darunter mit Datum und Uhrzeit.
      Antippen setzt genau dieses Spiel fort, auch nach einem Neustart der App.
- [ ] „Fortsetzen“ und „Letzte Spiele“ sind auf „Start“ immer gleich hoch, ob Solo, zu zweit oder ohne Spiel.
- [ ] Am PC die App in einem zweiten Tab öffnen: Dort steht nur „Schon geöffnet“. Den ersten Tab schließen: Der zweite zeigt das Spiel.
- [ ] Einstellungen: „Dauerhafter Speicher“ zeigt, ob der Browser die Daten auch bei wenig Platz behält.

Schnellwahl
- [ ] Einstellungen › Schnellwahl-Tasten: Taste antippen, Trefferart + Zahl (oder Bull/Bullseye) wählen. Miss ist fest.
- [ ] Danach ein Spiel starten: Die neuen Tasten erscheinen oben im Tastenfeld.
- [ ] Hinweis: Die Auswahl gilt, solange die App geöffnet ist. Dauerhaft gespeichert wird sie noch nicht.

Aktualisierung (nur über https oder am PC über `start.bat`)
- [ ] Einstellungen › Nach Update suchen: Mit Netz steht dort „Du hast die neueste Version.“ oder „Neue Version bereit.“
- [ ] Ohne Netz (Flugmodus) steht dort „Aktualisierung konnte gerade nicht geprüft werden. Bitte später noch einmal versuchen.“

Bitte melde mir alles, was unpraktisch, zu klein, abgeschnitten oder falsch berechnet ist (am liebsten mit Bildschirmfoto).

## Ordnerstruktur

```
index.html, version.js, manifest.webmanifest, service-worker.js, start.bat, start-iphone.bat, start-tests.bat
css/        Design-System (variables, base, layout, components, pages)
js/app.js   Einstieg: Navigation, Seitenwechsel, Update-Hinweis (nie während eines Spiels), Schutz des offenen Spiels, Hinweise zur Speicherung
js/config.js, js/texts/de.js     Einstellungen und alle deutschen Texte
js/ui/      Bausteine (dom, icons, components, nav, router, segments, match-text), pages/ (9 Seiten)
            und game/: result.js (Ergebnis am Leg- und Matchende), menu.js (Menü im Spiel),
            open-game.js (Karte und Zeilen zu offenen Spielen), keypad.js (Eingabetasten), correction.js (Korrekturansicht), alle reine Anzeige;
            reload-guard.js (Rückfrage des Browsers vor dem Neuladen), wake-lock.js (Bildschirm wach halten)
js/theme-boot.js, js/state/theme.js   Erscheinungsbild (dauerhaft gespeichert)
js/state/   quickpicks.js – Schnellwahl-Einstellung (nur im Arbeitsspeicher)
            checkout-help.js – Schalter der Checkout-Hilfe (ebenso)
            match-setup.js – Auswahl für ein neues Spiel, startet match.js, enthält den Schnellstart (siehe unten)
            match.js – zuletzt gespieltes Spiel, pausieren, fortsetzen, wechseln, abbrechen, ruft js/core/ auf; match-view.js – alle Anzeigewerte des Spielbildschirms
            storage.js – speichert jeden neuen Stand aus match.js, kennt alle offenen Spiele und lädt sie (siehe „Speicherung“)
            correction.js – Entwurf, Vorschau und Nachrücken der Korrektur, übernommen wird in match.js
js/core/    Spiellogik ohne Oberfläche und Speicherung:
            segments (Treffer), model (Datensätze), x01 (Regeln, Ablauf, Rückgängig), correction (Korrektur),
            checkout-table und checkout (Checkout-Hilfe), stats (Statistik und Kontrollsummen)
js/data/    lokale Datenbank (IndexedDB), nur js/state/storage.js benutzt sie:
            schema (Name, Version, Tabellen), migrations (Umwandlung von Version zu Version), db (Öffnen, Lesen, Schreiben, Fehler),
            matches (Spiel speichern und laden), validate (geladene Spiele prüfen)
js/pwa/     Service-Worker-Anbindung
assets/icons/                    App-Icons
tools/      serve.py (lokaler Server, --lan für iPhone), serve.ps1, make_icons.py
tests/      index.html (Testseite im Browser), core/ (Spiellogik), state/ (Spielzustand), data/ (Datenbank), ui/ (Oberfläche),
            run-core.mjs, run-static.mjs, run-logic.mjs (nur Node; run-logic: Treffer-Kürzel, Schnellwahl, feste Spielfälle),
            run-browser.mjs (Node + Python + Playwright)
.github/    workflows/tests.yml – automatische Tests bei GitHub in Chromium und WebKit
docs/       CHANGELOG.md, TESTBERICHT.md
```

## Speicherung

- **Speichern:** Jeder Dart, jedes Rückgängig, jede Korrektur und jeder Wechsel geht sofort in die Datenbank `darts-app` auf dem Gerät. Eine
  Transaktion enthält immer einen vollständigen Stand, ganz oder gar nicht. Es läuft nur ein Schreibvorgang, das Spiel wartet nie darauf.
- **Laden:** Beim Start wird nur das zuletzt gespielte offene Spiel ganz gelesen, geprüft und auf „Start“ angeboten, von den anderen nur die
  Kopfdaten. Laden schreibt nichts.
- **Mehrere Spiele:** Es läuft höchstens eines. „Verlassen“, ein neues Spiel oder der Wechsel zu einem anderen pausieren es, beim Wechsel stehen beide
  Stände in einer Transaktion. Endgültig beendet wird ein Match nur durch das letzte Leg, „Spiel abbrechen“ oder „Neues Spiel starten“ im Menü.
- **Fehler:** Antwortet die Datenbank 5 Sekunden nicht oder meldet sie einen Fehler, läuft das Spiel weiter. Ein Hinweis bleibt stehen, alles noch
  nicht Bestätigte liegt als Notfallkopie im `localStorage` (`darts.notfallkopie`), und die App versucht es weiter: nach jeder Aktion, bei der
  Rückkehr in die App und nach 2, 5, 15, dann alle 60 Sekunden. Beim Start gilt der neuere Stand von Datenbank und Notfallkopie.
- **Fenster:** Nur ein Fenster darf speichern (Web Locks). Ein zweites zeigt einen Hinweis und übernimmt, wenn das erste geschlossen ist. Über http
  im WLAN gibt es diese Sperre nicht, dort bitte nur ein Fenster benutzen.
- **Kennungen:** Der Hauptspieler ist auf allen seinen Geräten `player-1`. Das ist keine Kennung für alle Nutzer der App: Bestände zweier
  Personen dürfen darüber nie zusammengeführt werden. Jeder Gast bekommt je Match eine neue Kennung.

## Datenbank ändern (für die Entwicklung)

1. In `js/data/schema.js` die Tabellen anpassen und `SCHEMA_VERSION` um eins erhöhen.
2. In `js/data/migrations.js` einen neuen Schritt anhängen. Veröffentlichte Schritte nie ändern, sonst haben Geräte mit derselben Versionsnummer
   einen verschiedenen Aufbau.
3. Die Tests vergleichen Beschreibung und tatsächlichen Aufbau. Für den neuen Schritt einen eigenen Test mit alten Datensätzen ergänzen.

Regeln: Jede zusammengehörige Änderung steht in einer Transaktion (ganz oder gar nicht). Geschrieben wird streng (`durability: 'strict'`).
Eine Datenbank aus einer neueren App-Version bleibt unverändert, die ältere App meldet den Fehler `newer`.

## Schnellstart (technisch vorhanden, zurzeit ohne Taste)

`js/state/match-setup.js` enthält die Einstellungen `QUICK_START` (501, zwei Spieler, Best of 3, Spieler 1 beginnt) und
`matchSetup.startQuick()`. Um ihn wieder anzubieten:
1. In `js/texts/de.js` einen Text für die Taste ergänzen.
2. In `js/ui/pages/start.js` neben „Neues Spiel“ eine Taste mit der Adresse des Spielbildschirms einfügen
   (`#/spiel`) und bei ihrem Klick (`addEventListener`) `matchSetup.startQuick()` aufrufen.

Andere Einstellungen: nur `QUICK_START` ändern. Dasselbe Objekt bestimmt auch die Vorauswahl von Startwert, Spielern, Formatart
und erstem Anwurf auf „Neues Spiel“.

## Updates der App

Die App legt sich im Browser-Zwischenspeicher ab und erkennt neue Versionen selbst („Aktualisieren“).
Während eines Spiels erscheint kein Hinweis und die App lädt nicht neu, auch wenn ein zweiter Tab aktualisiert. Ein verlassenes und gespeichertes
Spiel hält die neue Version nicht auf, ein noch nicht geschlossenes Ergebnis schon.
Dafür lädt sie beim Spielstart alle Seiten vor. In den Einstellungen geht es trotzdem, dort fragt die App bei einem offenen Spiel vorher nach. Ein gespeichertes Spiel geht danach auf „Start“ weiter.
„Nach Update suchen“ in den Einstellungen wartet, bis eine gefundene Version vollständig geladen ist, höchstens 20 Sekunden. Scheitert die Suche
(kein Netz, Fehler auf dem Server, Datei fehlt), steht das dort. Eine schon bereitliegende Version bleibt trotzdem angeboten.
Wer Dateien ändert, muss in `version.js` die Versionsnummer erhöhen.
Ist noch eine ältere Version geöffnet oder installiert, erscheint beim nächsten Öffnen der Hinweis zum Aktualisieren. Vor dem Wechsel von 0.4.0
auf 0.5.1 bitte das laufende Spiel beenden und weitere Tabs mit der App schließen: 0.4.0 kennt den Schutz des laufenden Spiels noch nicht.

## Tests (optional, nur für die Entwicklung)

Ohne Zusatzprogramme: `start-tests.bat` (Spiellogik, Spielzustand, Oberfläche und bestehende Logik-Prüfungen im Browser).

Bei GitHub: nach jedem Push automatisch (Reiter „Actions“). WebKit ersetzt keinen Test auf dem iPhone.

Mit Node: `node tests/run-core.mjs`, `node tests/run-static.mjs`, `node tests/run-logic.mjs` und `node tests/run-browser.mjs` (braucht Playwright und Chrome).
