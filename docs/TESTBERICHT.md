# Testbericht Phase 4, Schritt 4, Teil B: Vollständige Adresse beim Seitenwechsel

Stand: 2027-01-01, Zweig `phase-4`, lokal auf Grundlage von `9af7406`. Geändert sind `js/ui/router.js`, `js/ui/pages/spiel.js`, das Changelog und dieser
Bericht. Kein Test ist geändert, die Grenze von 300 Sekunden bleibt. Spielregeln (`js/core/`) und Datenbank sind unverändert.

**Befund bei GitHub:** Auch nach der ersten Korrektur (`fcd7a6f`) und mit den Messungen (`e9f37d5`, `9af7406`) brach WebKit 27.2 nach 300 Sekunden ab. Die
Testseite lud dabei nicht neu. Chromium war mit `9af7406` grün. Der rote Chromium-Lauf zu `e9f37d5` war sehr wahrscheinlich ein Testfehler: Die Prüfung verglich Darts
nach der Reihenfolge der Liste statt nach der Spielreihenfolge (behoben mit `9af7406`).

**Ursache**
- In WebKit gemessen: Im Rahmen der Testseite öffnete die Taste „Spiel abbrechen“ nicht `#/start` der App, sondern der äußeren Seite. Auf einer echten Seite
  stand die richtige Seite nach 6 ms. `location.hash`, `location.replace` und `history.replaceState` allein brauchten überall 5 bis 7 ms.
- Grund laut WebKit-Quellcode: `location.replace('#/start')` ergänzt die Adresse nach dem Fenster, dessen Skript den Ablauf begonnen hat. Im Test ist das die Testseite.
- Schlussfolgerung, nur in Chrome nachgestellt: Der Rahmen lud dadurch die ganze Testseite noch einmal. Acht Prüfungen mit „Fertig“ oder „Spiel abbrechen“ brauchten so
  zusammen rund 172 der 300 Sekunden.
- Die frühere Vermutung, `history.back()` lade die Testseite neu, ist für den Abbruch **nicht bestätigt**: Er blieb auch ohne diesen Aufruf.

**Korrektur:** `replaceRoute()` in `js/ui/router.js` bildet die vollständige Adresse. Alle drei Stellen in `js/ui/pages/spiel.js` benutzen sie.

| Test | Umgebung | Ergebnis |
|---|---|---|
| Ganzer `run-browser.mjs`, enthält die Testseite mit 561 Prüfungen | Google Chrome 159, Wegwerfkopie, nachgebildete Playwright-Bedienung | 753 bestanden, 0 fehlgeschlagen |
| Testseite im Vergleich, je zwei Läufe mit und ohne Korrektur | Google Chrome 159, Wegwerfkopie | jedes Mal 562 bestanden (561 + 1), 0 fehlgeschlagen; 301 und 301 s mit, 298 und 302 s ohne |
| Spiel, Speicherung, Schutz und Seiten mit nachgestelltem WebKit-Verhalten | Google Chrome 159, Wegwerfkopie | 118 bestanden (117 + 1), 0 fehlgeschlagen |
| `run-core.mjs` / `run-logic.mjs` / `run-static.mjs` | Node | 248 / 37 / 180 bestanden, 0 fehlgeschlagen |

So hängen die Zahlen zusammen: Die Testseite enthält 561 Prüfungen, 524 eigene und 37 aus `run-logic.mjs`. `run-browser.mjs` prüft zusätzlich, ob die Testseite
vollständig gelaufen ist (+ 1 = 562). Mit den 191 Prüfungen der übrigen Abschnitte sind es 753.

Einschränkung am PC: Er war bei diesen Läufen rund halb so schnell wie am Nachmittag (Testseite rund 300 statt 154 s), auch ohne die Korrektur. Der erste ganze Lauf
erreichte die 300 Sekunden und brach ab (414 von 524 Prüfungen begonnen). Dabei startete die App zeitweise nicht innerhalb von 8 Sekunden im Rahmen. Das trat in den fünf
Läufen danach nicht wieder auf, der Grund ist ungeklärt. Der ganze Lauf in der Tabelle und die Vergleichsläufe hatten nur in der Wegwerfkopie eine längere Grenze; der ganze
Lauf brauchte für die Testseite 296,9 s. Im Projekt gelten weiter 300 Sekunden.

„Zurück“ im Browser, auf einer echten Seite in Chrome
- Nach „Spiel abbrechen“: öffnet kein geschlossenes und kein anderes Spiel (Abschnitt K, fester Bestandteil der Tests).
- Nach „Fertig“ und nach dem Aufruf des Spielbildschirms ohne Spiel: führt zu „Start“, ein anderes offenes Spiel bleibt pausiert (einmalige Zusatzprüfung).
- Gegenprobe: Bleibt der Spielbildschirm absichtlich im Verlauf, schlagen alle drei Prüfungen fehl.

**Noch offen:** WebKit mit dieser Korrektur (erst nach einem freigegebenen Push) sowie Teil B auf iPhone und iPad. WebKit erreicht dann voraussichtlich erstmals alle
Abschnitte mit Teil B, dabei können weitere Fehler auftauchen. Die Messung der Seitenwechsel (Abschnitt W) ist nur Diagnose.

# Testbericht Phase 4, Schritt 4, Teil B: Korrektur nach dem ersten GitHub-Lauf

Stand: 2027-01-01, Zweig `phase-4`, lokal auf Grundlage von `420bd6f`. Geändert sind nur `tests/ui/storage.test.js`, `tests/run-browser.mjs` und dieser Bericht.
Die App ist unverändert.

**Befund bei GitHub (`420bd6f`, Lauf 29):** Chromium bestanden. WebKit 27.2 brach nach 300 Sekunden ab: Die Testseite wurde nicht fertig
(`waitForFunction` auf `TEST_RESULTS`, Abschnitt T). Alle weiteren Abschnitte liefen dort nicht. Teil B ist in WebKit also noch ungeprüft.

**Damalige Vermutung, inzwischen nicht bestätigt (siehe den Abschnitt darüber):** Eine neue Prüfung rief `history.back()` in einem eingebetteten Rahmen auf. Nach dem offenen
[WebKit-Fehler 209753](https://bugs.webkit.org/show_bug.cgi?id=209753) lädt dabei die äußere Seite neu, wenn vorher schon ein Rahmen entfernt wurde. Die Testseite
hätte dann jedes Mal von vorn begonnen. In Chrome erzeugt ein absichtliches Neuladen an dieser Stelle denselben Abbruch. Die App selbst benutzt keine Rahmen.
„0 beobachtete Seiten“ sagte nichts über den Fehler: Die Testseite gehörte nie zu den beobachteten Seiten.

**Korrektur**
- „Zurück“ nach „Spiel abbrechen“ wird jetzt in Abschnitt K auf einer echten Seite geprüft, in beiden Browsern, mit denselben drei Bedingungen (Adresse, Seite,
  Spiel bleibt pausiert). Alle übrigen Prüfungen des bisherigen Tests bleiben im Rahmen.
- Wird die Testseite nicht fertig, nennt das Protokoll die zuletzt begonnene Prüfung, die Zeile der Testdatei, die zuletzt gewartet hat, und jedes Neuladen mit
  dem Stand davor. Die Grenze von 300 Sekunden und der Abbruch als Fehler bleiben.

| Test | Umgebung | Ergebnis |
|---|---|---|
| Ganzer `run-browser.mjs`, enthält die Testseite mit 561 Prüfungen | Google Chrome 159, Wegwerfkopie, nachgebildete Playwright-Bedienung | 753 bestanden, 0 fehlgeschlagen |
| Testseite mit breiter Schrift (Verdana) | Google Chrome 159, Wegwerfkopie | 561 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` / `run-logic.mjs` / `run-static.mjs` | Node | 248 / 37 / 180 bestanden, 0 fehlgeschlagen |

Gegenproben in Chrome, in Wegwerfkopien mit auf 30 Sekunden verkürzter Grenze
- Testseite lädt neu, wartet ewig, steckt in einer Endlosschleife oder wird verlassen: Das Protokoll nennt jedes Mal die richtige Prüfung.
- „Spiel abbrechen“ lässt das abgebrochene Spiel absichtlich im Verlauf: Die verlegte Prüfung schlägt fehl.

**Nachtrag:** Bei GitHub bestand Chromium, WebKit brach wieder ab. Die Vermutung zu `history.back()` erklärt den Abbruch also nicht. iPhone und iPad sind offen.

# Testbericht Phase 4, Schritt 4, Teil B (Verlassen, Fortsetzen, Spiel abbrechen, Version weiterhin 0.5.1)

Stand: 2027-01-01, Zweig `phase-4`, lokal auf Grundlage von `b087e40`. Getestet am Windows-PC. Spielregeln (`js/core/`), Datenbankschema 1 und die
Offline-Liste des Service Workers sind unverändert.

| Test | Umgebung | Ergebnis |
|---|---|---|
| Ganzer `run-browser.mjs`, enthält die Testseite mit 561 Prüfungen | Google Chrome 159, Wegwerfkopie, nachgebildete Playwright-Bedienung | 752 bestanden, 0 fehlgeschlagen |
| Testseite mit breiter Schrift (Verdana) | Google Chrome 159, Wegwerfkopie | 561 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` / `run-logic.mjs` / `run-static.mjs` | Node | 248 / 37 / 180 bestanden, 0 fehlgeschlagen |

**Noch offen:** WebKit und das Chromium von GitHub (beides erst nach einem freigegebenen Push) sowie iPhone und iPad. Alles unten ist nur am PC nachgewiesen.
Teil A hat Lukas am 2027-01-01 auf iPhone und iPad geprüft und bestanden.

Mit echter Datenbank, echtem Neuladen oder echtem Beenden geprüft (Chrome)
- Drei Spiele im Wechsel, nach jedem Wechsel und jedem Dart hart beendet: kein Spiel und kein Dart fehlt, höchstens eines läuft.
- Drei offene Spiele, neu geladen ohne auf das Speichern zu warten: Alle stehen auf „Start“, jedes ist vollständig, abgebrochene kommen nicht wieder.
- Zweiter Tab aktualisiert: Im Spiel bleibt alles, nach „Verlassen“ kommt die neue Version, und das Spiel geht dort mit allen Darts weiter.
- „Spiel abbrechen“ mitten in der Aufnahme, nach Bust, am Leg-Ende, im zweiten Leg ohne Dart, nach einer Korrektur und ganz ohne Dart.
  „Weiterspielen“, Menü und Escape ändern nichts. Danach ist das Match nicht mehr in der Liste, auch nicht über „Zurück“ im Browser. Alle Darts bleiben.
- Spiele, die unter Teil A ersetzt wurden, erscheinen als pausiert und lassen sich fortsetzen.

Nachgestellte Störungen (die Transaktionen dahinter sind echt)
- Wechsel und Abbruch ohne Datenbank: Die Notfallkopie trägt alle betroffenen Spiele. Abbruch mitten in der Transaktion: beide Stände alt oder beide neu.
- Ein gewähltes Spiel lässt sich nicht laden: Meldung auf „Start“, das bisherige Spiel bleibt. Beschädigtes Spiel neben gesunden.

Darstellung in nachgestellten Fenstergrößen (kein Gerät)
- „Fortsetzen“ und „Letzte Spiele“ sind in 17 Größen, vier Erscheinungsbildern, zwei Schriften und acht Zuständen (leer, Solo, zwei Spieler, Leg- und
  Matchende, Unentschieden) gleich hoch. Nichts ist abgeschnitten, nichts überlappt.
- Menü mit vier Punkten und beide Abfragen passen in alle Spielgrößen.

Geänderte bestehende Prüfungen
- „Spiel starten“ bei offenem Spiel: Bisher wurde die Abfrage „Vorhandenes Spiel ersetzen?“ verlangt. Jetzt beginnt das neue Spiel ohne Rückfrage, und das alte
  muss danach vollständig fortsetzbar sein. Die Layoutprüfung dieser Abfrage ist mit ihr entfallen.
- „Neues Spiel starten“: Die Taste, die nichts ändert, heißt im laufenden Spiel „Weiterspielen“ statt „Abbrechen“. Der neue Abfragetext wird geprüft.
- Menü: vier Punkte statt drei, am Matchende weiterhin drei.
- „Verlassen“ und Rückkehr: Bisher musste das Spiel dasselbe Objekt bleiben. Pausieren ändert Status und Änderungszeit, deshalb müssen jetzt Legs, Aufnahmen,
  Darts und Protokoll dieselben Objekte sein und alle übrigen Angaben gleich.
- Updates: Ein verlassenes, gespeichertes Spiel hielt die neue Version bisher auf, jetzt nicht mehr (B4). Die Prüfungen, dass alte und neue Dateien nie gemischt
  werden, laufen deshalb mit einem noch offenen Ergebnis. Dazu kommen drei neue Prüfungen für laufende, pausierte und leere Spiele.
- Übergabe an die Speicherung: Beim Wechsel gehen zwei Spielstände auf einmal hinein, die Prüfung verlangt beide.

Gegenproben: 39 absichtliche Fehler in einer Wegwerfkopie. Zwei blieben zuerst unbemerkt. Für den einen gibt es jetzt eine strengere Prüfung, der
andere zeigte eine überflüssige zweite Anmeldung auf „Start“. Sie ist entfernt, und der Fehler an der verbliebenen Stelle wird erkannt. Damit werden alle 39 erkannt.

Bekannte Einschränkungen
- Ein Spiel, das beim Beenden der App noch lief, gilt in der Datenbank als laufend, bis es geöffnet wird. Bis dahin lädt eine neue Version nicht von selbst.
- Abgebrochene und beendete Spiele sind gespeichert, aber noch nirgends zu sehen. Ein beschädigtes Spiel bleibt in der Liste stehen, weil es noch keinen Papierkorb gibt.
- Gäste heißen noch alle „Gast“. Spiele mit gleichem Format unterscheidet die Liste deshalb nur nach Datum und Uhrzeit.

# Testbericht Phase 4, Schritt 4, Teil A: Korrektur nach dem ersten GitHub-Lauf

Stand: 2026-12-31, Zweig `phase-4`, lokal auf Grundlage von `7ff6033`.

**Befund bei GitHub (`7ff6033`):** Chromium 723 bestanden, 1 fehlgeschlagen. WebKit 702 bestanden, 1 fehlgeschlagen. Beide Male dieselbe Prüfung „Hinweise passen
in allen Größen und Erscheinungsbildern“: Bei 320 x 568 stand „Zurück“ 6,84 px tiefer.

**Ursache:** Der Speicherhinweis war nicht der Auslöser. Die Prüfung gibt vor dem Hinweis `memory` den dritten Dart ein. Damit erscheint „T20 Miss Miss“ unter
„Letzte Aufnahme“. Mit der breiteren Schrift der GitHub-Rechner brach das in zwei Zeilen um, die Karte wurde 13,7 px höher und „Zurück“ rutschte um die Hälfte
nach unten. Am PC mit Verdana auf den Bruchteil genau nachgestellt, mit und ohne Hinweis gleich. Mit der normalen Schrift am PC passt alles in eine Zeile, deshalb
war der Lauf dort grün.

**Korrektur:** nur `css/pages.css`. Hochkant bleibt „Letzte Aufnahme“ in einer Zeile. Reicht der Platz nicht, geben die Felder Innenabstand ab. Bis 340 px Breite
stehen die Buchstaben darin etwas enger.

| Test | Umgebung | Ergebnis |
|---|---|---|
| Ganzer `run-browser.mjs`, enthält die Testseite mit 536 Prüfungen | Google Chrome 159, Wegwerfkopie, nachgebildete Playwright-Bedienung | 725 bestanden, 0 fehlgeschlagen |
| Testseite mit breiter Schrift (Verdana) | Google Chrome 159, Wegwerfkopie | 536 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` / `run-logic.mjs` / `run-static.mjs` | Node | 245 / 37 / 180 bestanden, 0 fehlgeschlagen |

- Die fehlgeschlagene Prüfung ist unverändert. Mit Verdana schlug sie vor der Korrektur mit denselben Werten fehl wie bei GitHub, danach besteht sie.
- Neue Prüfung: In neun Größen, vier Erscheinungsbildern und zwei Schriften erscheint und verschwindet jeder Hinweis im selben Spielstand, vom ersten Dart bis zum
  Leg-Ende. Tasten, Karten und Aufnahme bleiben gleich. Die Hinweistexte setzt sie direkt ein, echte Speicherfehler löst die unveränderte Prüfung aus.
  Ohne die Korrektur schlägt sie fehl. Die breite Schrift ist jetzt fest eingebaut, damit so ein Fehler schon am PC auffällt.

**Noch offen:** WebKit und das Chromium von GitHub (beides erst nach einem freigegebenen Push) sowie iPhone und iPad.

# Testbericht Phase 4, Schritt 4, Teil A (Speichern und Wiederherstellen, Version weiterhin 0.5.1)

Stand: 2026-12-31, Zweig `phase-4` (`7ff6033`). Getestet am Windows-PC. Ab hier speichert die App das offene Spiel. Spielregeln (`js/core/`) und
Datenbankschema 1 sind unverändert.

| Test | Umgebung | Ergebnis |
|---|---|---|
| Ganzer `run-browser.mjs`, enthält die Testseite mit 535 Prüfungen | Google Chrome 159, Wegwerfkopie, nachgebildete Playwright-Bedienung | 724 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` / `run-logic.mjs` / `run-static.mjs` | Node | 245 / 37 / 180 bestanden, 0 fehlgeschlagen |

**Noch offen:** WebKit (läuft nur bei GitHub nach einem freigegebenen Push) sowie iPhone und iPad. Alles unten ist nur am PC nachgewiesen.

Mit echter Datenbank, echtem Neuladen oder echtem Beenden geprüft (Chrome)
- 12 Zufallsspiele, nach jeder Aktion hart beendet und neu geladen: Spielstand und Anzeige gleich, jede weitere Aktion verläuft wie ohne Neustart.
- Neustart vor und nach Bust, Checkout, Leg-Ende, nächstem Leg, Korrektur mit Nachrücken, Matchende und „Fertig“, danach Rückgängig.
- Zwölfmal direkt nach einem Dart neu geladen, ohne auf das Speichern zu warten: kein Dart fehlt, keiner ist doppelt.
- Browser achtmal mitten in schnellen Eingaben ohne Vorwarnung beendet: Das Spiel ist jedes Mal gültig, kein bestätigter Dart fehlt.
- Zwei Tabs, Betrieb ohne Netz, Update mitten im Spiel, eingefrorener Tab.
- 30.000 Darts in 150 weiteren Spielen: Der Start liest nur den letzten Stand und das offene Spiel.

Nachgestellte Störungen (die Transaktionen dahinter sind echt)
- Verbindung weg, Speicher voll, anderer Fehler, keine Antwort, Abbruch mitten in der Transaktion: Spiel läuft weiter, Warnung und vollständige
  Notfallkopie, danach von selbst gespeichert. Jeweils auch mit hartem Beenden während der Störung.
- Verspätete Bestätigung, abgelöster Schreibvorgang, geschrieben aber als Fehler gemeldet, dauerhaft langsame Datenbank, voller `localStorage`.
- Notfallkopie älter, gleich alt, neuer und in 16 Arten beschädigt oder fremd. Nur eine neuere, gültige Kopie wird übernommen.
- Datenbank beim Start gesperrt, ohne Antwort oder aus einer neueren App. Beschädigtes Spiel neben gesunden.
- Hinweise in acht Größen und vier Erscheinungsbildern: nichts läuft über, keine Taste wandert.

Geänderte bestehende Prüfungen
- Prüfungen mit der festen Kennung `player-2` vergleichen jetzt mit der Kennung des Gastes im Match (E21).
- „Die App benutzt die Datenbank nicht“ ist ersetzt durch „nur `js/state/storage.js` benutzt sie“. „Nach allen Tests gibt es keine Datenbank“ ist entfallen.
- Rückfrage des Browsers: Bisher vom ersten Dart bis zum Matchende verlangt, jetzt nur, solange etwas nicht gespeichert ist. Verlusttexte entsprechend angepasst.
- Update: Ein bestätigtes Update beendete das Spiel, jetzt muss es danach weitergehen. Der zweite Tab zeigt nur noch den Hinweis.
- Jeder Rahmen der Oberflächentests hat eine eigene Datenbank, Notfallkopie und Sperre. Deine benutzte App bleibt davon unberührt.
- „Große Titel“ wartet auf das Ende des Einblendens statt fest 250 ms. Ohne Bildschirm zeichnete Chrome das erste Bild manchmal später, der Zustand der App
  war dabei richtig.

Gegenproben: 38 absichtliche Fehler in einer Wegwerfkopie. Vier blieben zuerst unbemerkt, dafür gibt es drei neue Prüfungen und eine strengere. Danach werden
alle 38 erkannt, einer davon daran, dass die Tests nicht mehr enden (keine Zeitgrenze).

Bekannte Einschränkungen
- Wird die App in dem Augenblick beendet, in dem ein Dart erfasst ist, die Datenbank ihn aber noch nicht bestätigt hat und das System kein Zeichen gibt, kann
  dieser letzte Dart fehlen. Das Spiel bleibt gültig. Im Normalfall sind das Millisekunden.
- Notfallkopie und Datenbank liegen beide im Speicher des Browsers. Löscht iOS oder der Nutzer die Daten der Website, ist beides weg.
- Lädt am PC das erste von zwei Fenstern neu, übernimmt das wartende zweite. Der Spielstand bleibt, das erste zeigt dann den Hinweis.
- Über http im WLAN gibt es keine Fenstersperre.
- Ersetzte oder neu gestartete Spiele bleiben in der Datenbank, lassen sich aber erst mit Teil B wieder öffnen.

# Testbericht Phase 4, Schritt 3 (Spiele schreiben, laden und prüfen, Version weiterhin 0.5.1)

Stand: 2026-12-29, Zweig `phase-4`. Getestet am Windows-PC. Die App benutzt das Speichern noch nicht, zu sehen ist keine Änderung. Neu im laufenden
Spiel ist nur das Korrekturprotokoll im Arbeitsspeicher: Nachgerückte Darts bekommen einen Eintrag. Spielregeln, Oberfläche, Texte und Schema 1 sind unverändert.

| Test | Umgebung | Ergebnis |
|---|---|---|
| Ganzer `run-browser.mjs` (63 Prüfungen neu), enthält die Testseite mit 480 Prüfungen | Google Chrome 159, Wegwerfkopie, nachgebildete Playwright-Bedienung | 664 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` (53 neu) / `run-logic.mjs` / `run-static.mjs` | Node | 243 / 37 / 180 bestanden, 0 fehlgeschlagen |
| Testseite „Geräteprobe“, Prüfungen 16 und 17 (nicht Teil dieses Repositorys) | Google Chrome 159, Teilen-Menü nachgestellt | bestanden, siehe unten |

Bei GitHub mit echtem Playwright: [Lauf 26](https://github.com/HowLuu/darts-app/actions/runs/52534140467) zu `124a225`, Chromium und WebKit bestanden (Nachtrag vom 2026-12-31).
Auf iPhone und iPad ist der Code dieses Schritts nicht geprüft, wohl aber das Schreiben großer Mengen mit der Testseite „Geräteprobe“ (E19, Nachtrag unten).

Neu geprüft
- Mit echter Datenbank in Chrome: 25 Zufallsspiele, nach jeder Aktion gespeichert, geladen und Feld für Feld verglichen. Dabei kommen Rückgängig,
  Korrekturen mit Nachrücken, Pausen, Abbruch, Leg- und Matchende vor. Geladene Spiele laufen mit denselben Aktionen gleich weiter.
- E11: Ohne aktiven Dart steht nichts von diesem Spiel in der Datenbank, andere Spiele bleiben. Mehrmals zurück und neu eingegeben, auch über mehrere
  Darts und ein Leg-Ende hinweg: Gespeichert ist nur der neue Verlauf, ohne den zurückgenommenen Dart und ohne Protokolleintrag dazu.
- Abgebrochene Transaktion: Der alte Stand bleibt vollständig, ein neuer Versuch gelingt.
- 35 Arten beschädigter Daten werden mit Grund erkannt, dazu beliebiger Unsinn in jedem Feld ohne Absturz. 200 Zufallsspiele gelten durchgehend als gültig.
- E16: Die Tests berechnen unabhängig, welche Darts ihre Stelle wechseln, und vergleichen Einträge, Zeitpunkt, Grund und Auslöser.
- 100 Zufallsspiele mit Pausen verlaufen wie dieselben Darts ohne Pause.

Geänderte bestehende Prüfungen
- `tests/state/correction.test.js` und `tests/ui/correction.test.js`: Bisher war genau ein Protokolleintrag je Korrektur verlangt. Jetzt ist es genau einer
  für die Korrektur und genau einer je nachgerücktem Dart (E16).
- `tests/core/structure.test.js` und `tests/data/schema.test.js`: Zwei Dateien der Datenschicht dürfen den Kern benutzen. Dass die App die Datenbank noch
  nicht benutzt, wird weiterhin geprüft.

Gegenproben: 35 absichtliche Fehler in einer Wegwerfkopie, alle werden erkannt. Ein weiterer blieb unbemerkt, weil die betroffene Sonderbehandlung
ergänzter Darts überflüssig war. Sie ist entfernt.

Große Datenmengen am PC (erfundene Darts, eine Transaktion, sagt nichts über iPhone und iPad aus)

| Menge | Schreiben | Alle lesen | Ein Spiel lesen | Datei |
|---|---|---|---|---|
| 30.000 Darts | 1,9 bis 2,8 s | 1,2 bis 2,2 s | unter 6 ms | 20,2 MB, Inhalt identisch |
| 90.000 Darts | 4,6 bis 4,7 s | 2,9 bis 3,2 s | unter 5 ms | 60,6 MB, Inhalt identisch |

Dieselben Mengen auf den Geräten (Nachtrag vom 2026-12-31, von Hand auf den echten Geräten durchgeführt)

| Menge | iPhone (iOS 27.2.1) | iPad (iPadOS 18.2.1) |
|---|---|---|
| 30.000 Darts | bestanden | bestanden |
| 90.000 Darts | bestanden, Datei mit 60,6 MB geteilt | gescheitert: Die Seite wurde während des Schreibens beendet, in der App und in Safari |

90.000 Darts in einer Transaktion sind auf dem iPad also zu viel. Die App schreibt im Spiel nur ein Match auf einmal. Für den Import (Schritt 9) bleibt das zu lösen.

Bekannte Einschränkungen
- Fehlt in der Datenbank genau der letzte Dart eines Spiels samt allen Verweisen darauf, ist das gespeicherte Spiel in sich stimmig. Auffallen kann es nur an
  abweichenden berechneten Werten.
- Ein Spiel ohne aktiven Dart steht nur im Arbeitsspeicher. Wird die App dann geschlossen, ist es weg (so entschieden in E11).

# Testbericht Phase 4, Schritt 2 (Datenbank und Schema, Version weiterhin 0.5.1)

Stand: 2026-12-28, Commit `38ccfd4` auf dem Zweig `phase-4`. Getestet am Windows-PC und bei GitHub. Die App benutzt die Datenbank noch nicht. Geändert ist an der App nur
die Dateiliste in `service-worker.js`. Spiellogik, Spielzustand, Oberfläche und Texte sind unverändert.

| Test | Umgebung | Ergebnis |
|---|---|---|
| Testseite (38 Prüfungen neu) | Google Chrome 159, Wegwerfkopie | 417 bestanden, 0 fehlgeschlagen |
| Ganzer `run-browser.mjs`, enthält die Testseite | Google Chrome 159, nachgebildete Playwright-Bedienung | 601 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` (12 neu) / `run-logic.mjs` / `run-static.mjs` | Node | 190 / 37 / 180 bestanden, 0 fehlgeschlagen |

Bei GitHub mit echtem Playwright: [Lauf 25](https://github.com/HowLuu/darts-app/actions/runs/52515279734) zu `38ccfd4`, Chromium und WebKit bestanden (Nachtrag vom 2026-12-29).
Auf iPhone und iPad ist dieser Schritt nicht geprüft.

Neu geprüft
- Mit echter Datenbank in Chrome: Aufbau gleich der Beschreibung, erneutes Öffnen, Suchindizes, strenges Schreiben, ganz oder gar nicht.
- Umwandlung mit einem künstlichen Schema 2 und 3: alle Datensätze, richtige Reihenfolge, jeder Schritt nur einmal, 2.000 Darts.
- Fünf Arten gescheiterter Umwandlung: Daten, Aufbau und Version bleiben jedes Mal auf dem alten Stand.
- Zweites Fenster (als zweite Verbindung auf derselben Seite): macht Platz oder führt zur Meldung `blocked`. Datenbank einer neueren App: bleibt unverändert.
- Nachgestellt, nicht mit echter Ursache: Verbindungsabbruch wie in WebKit, voller Speicher, gesperrter Speicher, keine Antwort beim Öffnen.
- Kein Teil der App benutzt die Datenbank, und nach allen Oberflächentests gibt es keine Datenbank `darts-app`. Diese zwei Prüfungen entfallen mit Schritt 4.

Bestehende Prüfungen sind weder geändert noch entfernt.

Gegenproben: 22 absichtliche Fehler in einer Wegwerfkopie, alle werden erkannt. Zwei blieben im ersten Lauf unbemerkt. Für den einen ist der Test jetzt
strenger. Der andere betraf eine doppelte Prüfung der Kennung, die der Browser selbst schon macht, sie ist entfernt.

Bekannte Einschränkungen
- Eine Transaktion hat keine eigene Zeitgrenze. Antwortet die Datenbank nach dem Öffnen nicht mehr, gehört das zur Warteschlange in Schritt 4.
- Das Einspielen großer Datenmengen ist auf den Geräten nicht gemessen (Frage E19).

# Testbericht Version 0.5.1 (Phase 3, Schritt 6: Abschluss)

Stand: 2026-12-28, Commit `f4ccb37`. Automatisch getestet bei GitHub und am Windows-PC, von Hand auf iPhone, iPad und PC. Geändert sind die Update-Suche in den
Einstellungen und die Versionsnummer. Spiellogik, Eingabe, Layout und Service Worker sind gegenüber `9ad8cd0` unverändert.

## Automatische Tests

Bei GitHub mit echtem Playwright: [Lauf 22](https://github.com/HowLuu/darts-app/actions/runs/52295546195) zu `f4ccb37`, Chromium und WebKit bestanden.

Am Windows-PC, simuliert in Wegwerfkopien und mit nachgebildeter Bedienung (kein echtes Gerät, kein Safari):

| Test | Umgebung | Ergebnis |
|---|---|---|
| Testseite, normale Schrift und Verdana (9 Prüfungen neu) | Google Chrome 159, Wegwerfkopie | je 379 bestanden, 0 fehlgeschlagen |
| Ganzer `run-browser.mjs` (13 Prüfungen neu, davon 4 im neuen Abschnitt D2) | Google Chrome 159, nachgebildete Playwright-Bedienung | 563 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` / `run-logic.mjs` / `run-static.mjs` | Node | 178 / 37 / 180 bestanden, 0 fehlgeschlagen |
| Update 0.4.0 → 0.5.1, 0.5.0 → 0.5.1 und 0.5.0 → 0.5.1 im laufenden Spiel | Google Chrome 159, Wegwerfkopie | bestanden, siehe unten |

Keine bestehende Prüfung ist abgeschwächt oder entfernt. Tasten-Feedback und Checkout-Wege sind in diesen Zahlen enthalten.

## Update-Suche

| Fall | Bis 0.5.0 | Ab 0.5.1 |
|---|---|---|
| Server nicht erreichbar oder kein Netz | „Du hast die neueste Version.“ | „Aktualisierung konnte gerade nicht geprüft werden. Bitte später noch einmal versuchen.“ |
| `version.js` auf dem Server leer | „Du hast die neueste Version.“ | derselbe Hinweis |
| Datei der neuen Version fehlt | „Du hast die neueste Version.“ | derselbe Hinweis, die alte Version läuft vollständig weiter |
| Neue Version lädt vier Sekunden | erst „Du hast die neueste Version.“, dann „Neue Version bereit.“ | „Suche …“, dann „Neue Version bereit.“ |
| Suche dauert länger als 20 Sekunden (nur mit nachgestellter Suche und verkürzter Frist geprüft) | „Du hast die neueste Version.“ | der Hinweis; kommt die neue Version doch noch, wird sie angeboten |
| Neue Version liegt schon bereit, eine spätere Suche scheitert | bleibt angeboten | bleibt angeboten, auch nach dem Neuladen, und lässt sich ohne Server übernehmen |

- Nach einer gescheiterten Suche lässt sich sofort neu suchen. Der Hinweis passt bei 320 x 568, 390 x 844, 844 x 390 und 1180 x 820.
- Gegenproben (Einbau absichtlicher Fehler, müssen rot sein):

| Absichtlicher Fehler | Testseite | Abschnitt D2 mit echtem Service Worker |
|---|---|---|
| Alte Meldung bei gescheiterter Suche | 7 rot | 4 rot |
| Wartet nicht auf das Laden der neuen Version | 3 rot | 3 rot |
| Gescheitertes Laden gilt als Erfolg | 1 rot | 1 rot |
| Gescheiterte Suche verwirft die bereitliegende Version | 1 rot | 1 rot |
| Keine Höchstdauer | 1 rot | nicht geprüft |
| Einstellungen zeigen den Hinweis nicht | 7 rot | nicht geprüft |

## Update, Cache und Offline-Betrieb (simuliert, Chrome am PC)

Alle drei Wege mit den echten Dateien aus `602487b` (0.4.0) und `9ad8cd0` (0.5.0), HTTP-Cache wie bei GitHub Pages:
- Die alte Version läuft weiter, bis „Aktualisieren“ getippt ist. Danach steht dort 0.5.1, der Cache heißt `darts-shell-0.5.1` und enthält 56 von 56 Dateien, der alte ist gelöscht, das Design „Blue“ bleibt.
- Im laufenden Spiel erscheint kein Hinweis, der Spielstand bleibt. Am Matchende kommt der Hinweis.
- Danach ohne Server: Neuladen, alle Seiten und ein ganzes Match bis zum Ergebnis funktionieren, die Update-Suche zeigt den neuen Hinweis.

## Gerätetests

Von Hand auf echten Geräten durchgeführt und am 2026-12-28 als bestanden gemeldet.

| Prüfung | Gerät | Stand | Ergebnis |
|---|---|---|---|
| Spielbildschirm und Aufleuchten der Tasten | iPhone | `9ad8cd0` | bestanden |
| Hochformat und Querformat, die Abstände in den Spielerkarten bleiben so | iPad | `9ad8cd0` | bestanden |
| Neue Checkout-Wege | ohne Angabe | `9ad8cd0` | bestanden |
| Die installierte App mit 0.5.0 bietet 0.5.1 an und zeigt es danach an | iPhone, iPad | 0.5.1 | bestanden |
| Im Flugmodus erscheint bei „Nach Update suchen“ der neue Hinweis | iPhone, iPad | 0.5.1 | bestanden |
| Im Flugmodus geschlossen, neu geöffnet und ein Leg gespielt | iPhone, iPad | 0.5.1 | bestanden |
| In eine andere App gewechselt und zurück, der Spielstand war noch da | iPhone, iPad | 0.5.1 | bestanden |
| Der Bildschirm blieb im Spiel an | iPhone, iPad | 0.5.1 | bestanden |
| Alle vier Designs, Korrektur mit Vorschau, Drehen während eines Spiels | iPhone, iPad | 0.5.1 | bestanden |
| Ein ganzes Match mit Korrektur, Verlassen und Rückkehr | PC | 0.5.1 | bestanden |
| Fenstergröße während eines Spiels geändert | PC | 0.5.1 | bestanden |

Nicht auf einem Gerät geprüft:
- Das Update einer installierten App von 0.4.0 auf 0.5.1. Es ist nur in Chrome am PC simuliert.
- Gerätemodelle, iOS-Versionen und der Browser am PC sind nicht festgehalten. Die Ergebnisse gelten für die benutzten Geräte.

## Phase 3 im Vergleich mit dem Konzept

| Konzept, Abschnitt 15 | Stand |
|---|---|
| Spielbildschirm an die getestete Spiellogik angebunden | umgesetzt, keine eigene Rechnung in der Oberfläche |
| Eingabe Dart für Dart mit Schnellwahl | umgesetzt, dazu das Aufleuchten der Tasten |
| Korrektur einzelner Darts | umgesetzt, mit Vorschau und Nachrücken |
| Checkout-Hilfe | umgesetzt, dazu Setup-Hinweise |
| Spielerwechsel, Legs und Match | umgesetzt |
| Querformat | umgesetzt für iPhone, iPad und PC |
| Optionales Zielfeld | entfällt nach Entscheidung vom 2026-12-22 |

Alle Punkte sind umgesetzt und geprüft. Abgeschlossen ist Phase 3 mit der ausdrücklichen Freigabe.

## Bekannte Einschränkungen

- **Netzwerkabbruch in WebKit („Load request cancelled“): weiter ungeklärt und nicht behoben.** Diagnose und strenge Prüfung bleiben, siehe den eigenen Abschnitt weiter unten.
- Offline-Betrieb und Update laufen bei GitHub nur in Chromium. In WebKit wird die Update-Meldung nur mit nachgestellter Suche geprüft. Für Safari zählen die Gerätetests oben.
- Beim Update von 0.5.0 auf 0.5.1 sucht noch der alte Code. Dort kann kurz „Du hast die neueste Version“ stehen, während 0.5.1 lädt.
- Beim Update von 0.4.0 läuft noch der Code ohne Spielschutz. Vorher das Spiel beenden und weitere Tabs schließen.
- Das Spiel liegt bis Phase 4 nur im Arbeitsspeicher. Beendet das System die App im Hintergrund, ist es verloren.
- Safari auf iPhone und iPad zeigt keine Rückfrage beim Neuladen oder Schließen. Dort warnt nur die Karte.
- Restfall ohne offenes Spiel: In einem angehaltenen Tab können nach einem Update einzelne Seiten aus der neuen Version stammen, siehe 0.5.0. Neuladen behebt es.
- „Dark“ widerspricht dem Konzept (Abschnitt 10) und bleibt nach Entscheidung vom 2026-12-25. Das Konzept ist noch zu ergänzen.
- Offen für später: Bust in Average und First 9 (Entscheidung steht aus), Prüfung der ganzen Checkout-Tabelle, Schnellstart ohne sichtbare Taste.

# Nach dem Praxistest: Aufleuchten der Treffertasten

Stand: 2026-12-28, Commit `9ad8cd0`. Getestet am Windows-PC, danach bei GitHub in Chromium und WebKit bestanden (Lauf 21). Auf dem Gerät geprüft: siehe 0.5.1.

Umsetzung
- Nach jedem angenommenen Dart leuchtet die Taste 150 ms grau: 75 ms voll, dann zurück zur eigenen Farbe (`Element.animate`, ab iOS 13.4). Der Dart wird vorher fertig verarbeitet. Klassen und Aufbau der Seite ändern sich nicht.
- Beim Drücken sorgt CSS (`:active`) für dasselbe Grau. Ein leerer Touch-Listener am Tastenfeld soll das auf iOS einschalten.
- In der Korrektur ersetzt die Vorschau die Tasten sofort. Dort ist deshalb nur das Grau beim Drücken zu sehen.

| Test | Umgebung | Ergebnis |
|---|---|---|
| Testseite, normale Schrift und Verdana | Google Chrome 159, Wegwerfkopie | je 370 bestanden, 0 fehlgeschlagen |
| Ganzer `run-browser.mjs` | Google Chrome 159, nachgebildete Playwright-Bedienung | 550 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` / `run-logic.mjs` / `run-static.mjs` | Node | 178 / 37 / 180 bestanden, 0 fehlgeschlagen |

Neu geprüft
- Alle 27 Treffertasten: Farbe, Dauer, danach wieder das alte Aussehen. Fünf schnelle Tipps auf dieselbe Taste und drei Tasten zugleich.
- Kein Aufleuchten bei Sperre, Ablehnung durch den Kern, Single, Double, Triple, Rückgängig und beim letzten Dart eines Legs.
- Green, Blue, Red und Dark in sechs Größen: sichtbar, keine Verschiebung, Schrift auf dem Grau mindestens 8,8:1.
- Echte Maus- und Touch-Ereignisse in Chrome: grau beim Drücken der Maus, je Tipp genau ein Dart und ein Aufleuchten.

Gegenproben (müssen rot sein)
| Absichtlicher Fehler | Ergebnis |
|---|---|
| Aufleuchten auch ohne angenommenen Dart | 2 rot |
| Kein Neustart bei schneller Wiederholung | 1 rot |
| Dark ohne eigenes Grau | 1 rot |
| Aufleuchten ändert die Höhe der Taste | 34 rot |

Bekannt
- Ob iOS das Grau schon beim Berühren zeigt, kann nur ein echtes Gerät bestätigen. Das Aufleuchten nach dem Dart hängt nicht davon ab.

# Nach dem Praxistest, Schritt 5, Nachtrag: Update-Test in Chromium

Stand: 2026-12-28, Commit `846f49f`, bei GitHub in Chromium und WebKit bestanden (Lauf 20). Geändert ist nur `tests/run-browser.mjs`, die App ist unverändert.

Anlass: Der GitHub-Lauf zu `74832a2` war in WebKit grün, in Chromium 161 waren 2 von 543 Prüfungen rot: „Update nicht angeboten“ (Zeitüberschreitung) im laufenden Spiel und als Folge die Konsolenwarnung `ServiceWorker script evaluation failed`.

Ursache
- Der Test spielte eine neue Version ein, indem er `version.js` überschrieb. Dabei ist die Datei einen Moment leer. Chromium sucht rund 2 Sekunden nach jedem Laden selbst nach Updates, der Test schrieb nach etwa 1,7 Sekunden. Liest der Service Worker die leere Datei, scheitert die Suche, und die gleichzeitige Suche des Tests bekommt dasselbe Ergebnis.
- Meldung und Zustand sind in einer Wegwerfkopie genau so nachgestellt. Dass es bei GitHub derselbe Ablauf war, ist sehr wahrscheinlich, aber mangels Zeitangaben im Protokoll nicht bewiesen.
- Beim Wiederholen fiel einmal „neuer Text fehlt“ auf: Nach dem Wechsel zur Startseite las der Test manchmal noch die Seite davor. Mit absichtlich langsamer Startseite ist das jedes Mal so.

Korrektur
- Neue Dateien entstehen vollständig daneben und werden dann umbenannt, `version.js` zuletzt.
- Vorher wartet der Test, bis die eigene Suche des Browsers begonnen hat (Protokoll des Testservers) und beendet ist (`registration.update()` schließt sich ihr an). Sucht der Browser 15 Sekunden lang nicht von selbst, steht ein Hinweis im Protokoll, und das Update muss trotzdem angeboten werden.
- Der Wechsel zur Startseite wartet auf die richtige Seite. Ein nicht angebotenes Update meldet jetzt Anzeige und letzte Konsolenmeldung.
- Zeitlimits, Prüfungen und die Kontrolle auf Konsolenwarnungen sind unverändert, keine Meldung wird ausgenommen.

| Test | Umgebung | Ergebnis |
|---|---|---|
| Update-Abschnitt wiederholt, davon 5-mal unter voller Rechnerlast | Google Chrome 159, nachgebildete Playwright-Bedienung, echter Testserver | 13 von 13 Durchläufen ohne Fehler |
| Ganzer `run-browser.mjs` | wie oben | 543 bestanden, 0 fehlgeschlagen |
| Testseite | Google Chrome 159, Wegwerfkopie | 364 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` / `run-logic.mjs` / `run-static.mjs` | Node | 178 / 37 / 176 bestanden, 0 fehlgeschlagen |

Gegenproben, jeweils beim Update im laufenden Spiel; alle müssen rot sein
| `version.js` | Ergebnis |
|---|---|
| leer | rot: Update nicht angeboten, dazu Konsolenwarnung |
| in der Mitte abgeschnitten | rot: Update nicht angeboten, dazu Konsolenwarnung |
| nur 1,2 Sekunden lang leer | rot: Update nicht angeboten, dazu Konsolenwarnung |
| gültig, aber ohne Versionsnummer | rot: neue Version erscheint nicht |
| gültig, aber mit der alten Versionsnummer | rot: Update nicht angeboten |

Bekannt
- Nebenbefund in der App, bewusst noch nicht geändert: Scheitert eine Update-Suche, steht in den Einstellungen trotzdem „Du hast die neueste Version.“ Alte Version, Spielstand und Offline-Speicher bleiben dabei erhalten, die nächste Suche findet das Update.
- Der frühere Netzwerkabbruch in WebKit ist davon unabhängig und weiter ungeklärt.

# Nach dem Praxistest, Schritt 5: Querformat für iPad und PC

Stand: 2026-12-27, Commit `74832a2`, bei GitHub laut Lukas in WebKit bestanden, in Chromium 2 rot (siehe Nachtrag oben). Eigene Tests am Windows-PC. **Kein Test auf iPhone oder iPad, keiner in Safari.**

| Test | Umgebung | Ergebnis |
|---|---|---|
| Testseite (15 Prüfungen neu) | Google Chrome 159, unsichtbar gestartet, Wegwerfkopie | 364 bestanden, 0 fehlgeschlagen |
| Dieselbe Testseite mit breiter Schrift (Verdana) | Google Chrome 159, Wegwerfkopie | 364 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` / `run-logic.mjs` / `run-static.mjs` | Node | 178 / 37 / 176 bestanden, 0 fehlgeschlagen |
| `run-browser.mjs` mit nachgebildeter Playwright-Bedienung | Google Chrome 159, Wegwerfkopie | 543 bestanden, 0 fehlgeschlagen |
| Offline-Speicher und ganzes Match bei gestopptem Server | Google Chrome 159 | 56 von 56 Dateien gespeichert, Match bis „Fertig“ gespielt |
| Gegenprobe: 5 absichtliche Fehler in Tastengröße, Abstand, Umschaltgrenze, Hochformat und Restzahl | Google Chrome 159, Wegwerfkopie | alle 5 erkannt |
| Bildvergleich mit Schritt 4: 10 Hochformate (iPhone und iPad) und 2 iPhone-Querformate, vier Erscheinungsbilder, Spiel und Leg-Ende | Google Chrome 159 | 96 Bildpaare: 48 gleich, 48 mit 36 bis 82 minimal anderen Pixeln in der Zeile „Leg-Ø · Darts“ |

Aufteilung nach Fenster
- Hochkant: eine Spalte wie nach Schritt 4.
- Quer bis 520 px Höhe (iPhone quer): wie bisher, zwei Spalten und „Rückgängig“ neben Bullseye.
- Quer ab 700 px Breite und 521 px Höhe (iPad, PC): neue Aufteilung. Die Tastenhöhe entsteht aus der Fensterhöhe, dadurch bleibt rechts keine Fläche frei.
- Sehr breite Fenster: Der Inhalt wird höchstens 1,75-mal so breit wie das Fenster hoch ist (mindestens 1180 px) und steht in der Mitte.

Gemessene Tasten in Pixeln (Breite x Höhe, Chrome, ohne Safe Areas)

| Fenster | Zahl | Rückgängig | Abstand zu Bull |
|---|---|---|---|
| 1024 x 768 | 86 x 85 | 460 x 68 | 22 |
| 1133 x 744 | 97 x 82 | 515 x 66 | 21 |
| 1180 x 720 | 102 x 80 | 538 x 64 | 20 |
| 1180 x 820 | 101 x 92 (vorher 100 x 62) | 538 x 73 | 23 |
| 1366 x 1024 | 118 x 116 | 631 x 93 | 29 |
| 1280 x 640 | 102 x 70 | 538 x 56 | 18 |
| 1440 x 900 | 126 x 101 | 668 x 81 | 25 |
| 1920 x 1080 | 171 x 123 | 893 x 99 | 30 |
| 800 x 600 | 65 x 65 | 348 x 52 | 17 |

Neu geprüft
- Zwölf Fenstergrößen von 700 x 521 bis 2560 x 1080 in allen vier Erscheinungsbildern, mit den längsten Texten, Checkout- und Setup-Hinweis: Eingabe über die volle Höhe, alles sichtbar, nichts abgeschnitten, „Rückgängig“ abgesetzt und in anderer Farbe.
- Spielerwechsel, Drehen des iPads mit Rückkehr an denselben Platz, dazu vier weitere Größen für Spiel, Leg- und Matchende, Korrektur, Menü und Abfragen.

Angepasst: Prüfungen, die „Rückgängig“ im Querformat in derselben Reihe wie Bullseye oder Ergebnistexte unter 60 px Höhe erwartet haben.

Bekannt
- Ohne Checkout- oder Setup-Hinweis bleibt dessen Zeile zwischen Karten und Aufnahme leer. Der Platz ist reserviert, damit beim Erscheinen nichts springt.
- Die Zeile „Leg-Ø · Darts“ besteht jetzt aus einzelnen Teilen, dadurch glättet der Browser im Hochformat einzelne Ziffern minimal anders.
- Die Versionsnummer ist unverändert 0.5.0 (siehe Schritt 1).

# Nach dem Praxistest, Schritt 4: Rückgängig und Miss

Stand: 2026-12-27, Commit `fe04299`, bei GitHub laut Lukas in Chromium und WebKit bestanden. Eigene Tests am Windows-PC. **Kein Test auf iPhone oder iPad, keiner in Safari.**

| Test | Umgebung | Ergebnis |
|---|---|---|
| Testseite (7 Prüfungen neu) | Google Chrome 159, unsichtbar gestartet | 349 bestanden, 0 fehlgeschlagen |
| Dieselbe Testseite mit breiter Schrift (Verdana) | Google Chrome 159, Wegwerfkopie | 349 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` / `run-logic.mjs` / `run-static.mjs` | Node | 178 / 37 / 176 bestanden, 0 fehlgeschlagen |
| `run-browser.mjs` mit nachgebildeter Playwright-Bedienung | Google Chrome 159, Wegwerfkopie | 520 bestanden, 0 fehlgeschlagen |
| Offline-Speicher und ganzes Match bei gestopptem Server | Google Chrome 159 | 56 von 56 Dateien gespeichert, Match bis „Fertig“ gespielt |
| Gegenprobe: 6 absichtliche Fehler in Tippfläche, Sperre, Drehen, Abstand, Miss und Rückgängig | Google Chrome 159 und Node, Wegwerfkopie | alle 6 erkannt |

Tippfläche von „Zurück“ (gemessen in Chrome, ohne Safe Areas; Apple empfiehlt mindestens 44 x 44)

| Größe | Sichtbar | Tippfläche | Abstand der sichtbaren Taste zur nächsten Eingabetaste |
|---|---|---|---|
| 320 x 568 | 46 x 38 | 62 x 54 | 43 |
| 375 x 547 | 46 x 38 | 62 x 54 | 32 |
| 360 x 780 | 46 x 54 | 62 x 70 | 52 |
| 375 x 667 | 46 x 42 | 62 x 58 | 43 |
| 393 x 659 | 46 x 42 | 62 x 58 | 38 |
| 390 x 844 | 46 x 54 | 62 x 70 | 64 |
| 430 x 932 | 48 x 54 | 64 x 70 | 78 |
| 820 x 1180 (iPad) | 72 x 54 | 88 x 70 | 201 |

Im Querformat ist „Rückgängig“ unverändert: 215 x 46 px bei 844 x 390, 260 x 62 px bei 1180 x 820, 260 x 64 px bei 1440 x 900, mit 5 bis 6 px Abstand.

Neu geprüft
- Miss als erster, zweiter und dritter Dart und auf einen Checkout-Rest, jeweils mit Rückgängig: Rest, Aufnahme, Spielerwechsel, Average, Darts und Statistik.
- 200 Zufallsspiele mit mehrfachem Rückgängig und anderen Darts danach enden gleich wie ein Spiel ohne die entfernten Darts. Beides bestand schon vor dem Umbau, `js/core` und `js/state` sind unverändert.
- Auch der unsichtbare Rand der Taste trifft „Zurück“, sie überdeckt weder Darts noch Summe.
- Bei offenem Menü und offener Abfrage ist „Zurück“ gesperrt, danach geht es wieder.
- Drehen im Spiel, mit offenem Menü und am Leg-Ende: immer genau eine Taste am richtigen Platz, der Spielstand bleibt.

Angepasst: Prüfungen mit der alten Beschriftung und dem alten Platz der Taste. Das Tastenfeld muss weiter auf den Pixel genau stehen bleiben. „Zurück“ darf in
der Höhe etwas wandern, solange ein Tipp auf die frühere Mitte sicher trifft.

Bekannt
- Bei Unentschieden rückt die Aufnahme samt „Zurück“ bei 390 x 844 um 6 px nach oben, weil keine Spielerkarte hervorgehoben ist. Die Aufnahme tat das schon vorher.
- In der Korrektur sehen Miss, Bull und Bullseye aus wie bisher, dort steht „Entfernen“ neben Bullseye.
- Die Versionsnummer ist unverändert 0.5.0 (siehe Schritt 1).

# Nach dem Praxistest, Schritt 3: Leg- und Match-Werte getrennt

Stand: 2026-12-27, Commit `6c4dbc5`, bei GitHub laut Lukas in Chromium und WebKit bestanden. Eigene Tests am Windows-PC. **Kein Test auf iPhone oder iPad, keiner in Safari.**

| Test | Umgebung | Ergebnis |
|---|---|---|
| Testseite (7 Prüfungen neu) | Google Chrome 159, unsichtbar gestartet | 342 bestanden, 0 fehlgeschlagen |
| Dieselbe Testseite mit breiter Schrift (Verdana) | Google Chrome 159, Wegwerfkopie | 342 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` / `run-logic.mjs` / `run-static.mjs` | Node | 175 / 37 / 172 bestanden, 0 fehlgeschlagen |
| `run-browser.mjs` mit nachgebildeter Playwright-Bedienung (ganzes Match um Karte und Zusammenfassung erweitert) | Google Chrome 159, Wegwerfkopie | 513 bestanden, 0 fehlgeschlagen |
| Offline-Speicher und ganzes Match bei gestopptem Server | Google Chrome 159 | 56 von 56 Dateien gespeichert, Match bis „Fertig“ gespielt |
| Gegenprobe: 6 absichtliche Fehler in Karte, Zusammenfassung und Zählung | Google Chrome 159, Wegwerfkopie | alle 6 erkannt |

Wo welche Werte stehen
- Spielerkarte: Rest, gewonnene Legs, Average, Darts und letzte Aufnahme des aktuellen Legs. Sie beginnt mit „Nächstes Leg“ neu.
- Ergebnis am Leg-Ende: Average und Darts dieses Legs.
- Ergebnis am Matchende: Ergebnis, Match-Average, Gesamtdarts und gespielte Legs.
- Average und Darts zählen wie bisher abgeschlossene Aufnahmen. Der Match-Average entsteht aus allen Punkten und Darts, nicht aus den Leg-Averages. `js/core` ist unverändert.

Neu geprüft
- Best of 3 mit 2 : 1, feste Leg-Anzahl und Solo: Leg-Werte beginnen neu, frühere Legs bleiben erhalten, jeder Dart zählt im Match genau einmal.
- Beispiel aus dem Praxistest: 52 und 48 Darts ergeben 100 Gesamtdarts und Match-Average 30,06, Leg 2 hat 31,31.
- Bust im zweiten Leg, Rückgängig über die Leg-Grenze und Korrektur rechnen Leg und Match richtig neu.
- Match-Zusammenfassung und `matchStats` nennen dieselben Darts, Legs und denselben Average. First 9 und Checkout-Quote mit festen Zahlen.
- 24 Zufallsmatches: Zusammenfassung unabhängig nachgezählt.

Bekannt
- Auf sehr niedrigen Bildschirmen (bis 610 px Höhe) und im iPhone-Querformat ist die Zeile mit Average und Darts auf der Karte wie bisher ausgeblendet. Die Werte stehen dort am Leg-Ende im Ergebnis.
- Eine Aufstellung aller einzelnen Legs gibt es am Matchende nicht: Bis zu zehn Legs passen auf kleinen iPhones nicht ohne Scrollen.
- Die Versionsnummer ist unverändert 0.5.0 (siehe Schritt 1).

# Nach dem Praxistest, Schritt 2: Checkout-Wege und Setup-Hinweise

Stand: 2026-12-27, Commit `474bf17`, bei GitHub laut Lukas in Chromium und WebKit bestanden. Eigene Tests am Windows-PC. **Kein Test auf iPhone oder iPad, keiner in Safari.**

| Test | Umgebung | Ergebnis |
|---|---|---|
| Testseite (10 Prüfungen neu) | Google Chrome 159, unsichtbar gestartet | 335 bestanden, 0 fehlgeschlagen |
| Dieselbe Testseite mit breiter Schrift (Verdana) | Google Chrome 159, Wegwerfkopie | 335 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` / `run-logic.mjs` / `run-static.mjs` | Node | 170 / 37 / 172 bestanden, 0 fehlgeschlagen |
| `run-browser.mjs` mit nachgebildeter Playwright-Bedienung (1 Prüfung neu, dazu die 10 der Testseite) | Google Chrome 159, Wegwerfkopie | 506 bestanden, 0 fehlgeschlagen |
| Offline-Speicher und ganzes Match bei gestopptem Server | Google Chrome 159 | 56 von 56 Dateien gespeichert, Match bis „Fertig“ gespielt |
| Gegenprobe: 5 absichtliche Fehler in Vorzug, Setup und Anzeige | Google Chrome 159, Wegwerfkopie | alle 5 erkannt |

Regel für das Setup
- Es gilt nur mit einem oder zwei verbleibenden Darts, bis Rest 170 und nur, wenn die Tabelle für diese Darts keinen Checkout hat.
- Jedes Feld ist der Beginn des Wegs aus der Tabelle: erst der Weg für zwei Darts, sonst der für drei, sonst T20. Einzige Ausnahme ist 125 (T20 statt Bull).
- Endet das Setup auf einem Rest, der mit einem Double zu beenden ist, steht dieses Double dabei, sonst nur der Rest.

Neu geprüft
- 119 und 74 benutzen den bevorzugten Weg, alle übrigen Einträge sind gleich der bisherigen Tabelle (weiter 285, jeder mit Double am Ende).
- Alle Reste bis 170 mit einem und zwei Darts (148 und 67 Setups): Setup genau dann, wenn kein Checkout möglich ist, nie Bust, nie Rest 1, der neue Rest ist immer mit drei Darts checkbar.
- Anzeige nach Rückgängig, Bust, Checkout und Spielerwechsel, 30 Zufallsspiele mit umgeschalteter Hilfe.
- Die Zeile passt mit zwei Feldern in allen elf Größen in eine Zeile, auch mit breiter Schrift.

Bekannt
- Bei einem Dart und Rest ab 99 sowie bei zwei Darts und Rest 159 oder 161 bis 170 bleibt kein Rest, den ein einzelnes Double beendet. Dort steht nur der neue Rest.
- Das Setup richtet sich nach der vorhandenen Tabelle. Wird sie später überarbeitet, ändert es sich mit.
- Die Versionsnummer ist unverändert 0.5.0 (siehe Schritt 1).

# Nach dem Praxistest, Schritt 1: Fehler und Bezeichnungen

Stand: 2026-12-27, lokal auf `phase-3`, Commit `487abc3`, bei GitHub laut Lukas in Chromium und WebKit bestanden. Eigene Tests am Windows-PC. **Kein Test auf iPhone oder iPad, keiner in Safari.**

| Test | Umgebung | Ergebnis |
|---|---|---|
| Testseite (3 Prüfungen neu) | Google Chrome 159, unsichtbar gestartet | 325 bestanden, 0 fehlgeschlagen |
| Dieselbe Testseite mit breiter Schrift (Verdana) | Google Chrome 159, Wegwerfkopie | 325 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` / `run-logic.mjs` / `run-static.mjs` | Node | 163 / 37 / 172 bestanden, 0 fehlgeschlagen |
| `run-browser.mjs` mit nachgebildeter Playwright-Bedienung | Google Chrome 159, Wegwerfkopie | 495 bestanden, 0 fehlgeschlagen |
| Offline-Speicher, Verlassen, Rückkehr, Korrektur und ganzes Match bei gestopptem Server | Google Chrome 159 | 56 von 56 Dateien gespeichert, Match bis „Fertig“ gespielt |
| Gegenprobe: alter Textplatz, leerer Streifen, alte Beschriftung | Google Chrome 159, Wegwerfkopie | alle 3 erkannt |

Neu geprüft
- Jede Meldung des Spielbildschirms ist in elf Größen ganz zu sehen, liegt über den Tasten und verschiebt keine Taste.
- Bei 1024 x 768, 1180 x 820, 1440 x 900 und 1920 x 1080 nutzt das Spiel die ganze Breite, danach steht die Seitenleiste wieder am alten Platz.
- Schnellwahl-Einstellung bei 320, 360, 390 und 1180 px: 25 und 50 in Vorschau und Zusammenfassung, nichts läuft über.

Angepasst: Prüfungen mit den alten Meldungstexten und Beschriftungen in `game.test.js`, `guard.test.js`, `pages.test.js` und `run-browser.mjs`.

**Tastenhöhe der installierten App**, Safe Areas mit festen Werten nachgestellt (Chrome, Wegwerfkopie):

| Größe | Vorher | Jetzt |
|---|---|---|
| 375 x 812 (iPhone mini) | 44,0 px | 44,0 px |
| 390 x 844 | 48,4 px | 46,7 px |
| 393 x 852 | 47,8 px | 46,1 px |
| 402 x 874 | 50,6 px | 48,8 px |
| 430 x 932 | 59,3 px | 57,6 px |

Bekannt
- Bis 830 px Höhe im Hochformat ist nur Platz für eine Zeile. Alle heutigen Meldungen passen, auch mit breiter Schrift. Mit frei wählbaren Spielernamen muss das neu geprüft werden.
- Die Tasten im Querformat sind nur breiter, nicht höher. Das neue Querformat folgt in Schritt 5.
- Die Versionsnummer ist unverändert 0.5.0. Eine installierte 0.5.0 erkennt diese Änderungen erst mit einer neuen Nummer (Schritt 6).

# Testbericht Version 0.5.0 (Phase 3, Schritt 9: Abschluss und Bereinigung)

Stand: 2026-12-26. Getestet am Windows-PC. **Kein Test auf iPhone oder iPad, keiner in Safari.** Lauf 13 bei GitHub zu `95980b8`: WebKit bestanden, in Chromium 491 bestanden
und 1 fehlgeschlagen („Eingefrorener Tab mit Spiel“). Das war ein Fehler des Tests, nicht der App (siehe „Prüfung mit eingefrorenem Tab“). Seither ist nur der Test
geändert, der App-Code nicht. Der Lauf bei GitHub mit dem korrigierten Test steht noch aus.

| Test | Umgebung | Ergebnis |
|---|---|---|
| Testseite: 102 Spiellogik und Aufbau, 61 Spielzustand, 122 Oberfläche, 37 Kürzel, Schnellwahl und feste Spielfälle | Google Chrome 159, unsichtbar gestartet | 322 bestanden, 0 fehlgeschlagen |
| Dieselbe Testseite mit breiter Schrift (Verdana) | Google Chrome 159, Wegwerfkopie | 322 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` / `run-logic.mjs` / `run-static.mjs` | Node | 163 / 37 / 172 bestanden, 0 fehlgeschlagen |
| `run-browser.mjs` mit nachgebildeter Playwright-Bedienung (2 Prüfungen neu, eine davon korrigiert) | Google Chrome 159, Wegwerfkopie | 492 bestanden, 0 fehlgeschlagen |
| Gegenprobe: 11 absichtliche Fehler in Anzeigewerten, Kern und Schutzprüfung | Node, Wegwerfkopie | alle 11 erkannt |
| Gegenprobe: Browsertest ohne das Vorladen beim Spielstart | Google Chrome 159, Wegwerfkopie | genau die 2 neuen Prüfungen schlagen an |
| Update von der echten Version 0.4.0 (aus `main`) auf 0.5.0 und Rückweg | Google Chrome 159, Wegwerfkopie | bestanden, siehe unten |
| Offline-Speicher, Verlassen, Rückkehr, Korrektur und ganzes Match bei gestopptem Server | Google Chrome 159 | 56 von 56 Dateien gespeichert, Match bis „Fertig“ gespielt |

**Eingefrorener Tab:** Mit 09614e7 kamen nach der Rückkehr noch nie geöffnete Seiten aus der neuen Version. Seit 0.5.0 lädt die App beim Spielstart alle neun
Seiten vor. Mit eingefrorenem und mit nicht eingefrorenem Tab zeigen danach alle Seiten die laufende Version, das Spiel bleibt, am Matchende erscheint der
Hinweis und nach „Fertig“ lädt die neue Version. Ohne Spiel lädt der Tab nach der Rückkehr gleich die neue Version.

**Prüfung mit eingefrorenem Tab (Korrektur vom 2026-12-26)**

- Ursache des Fehlers: Der Tab war bei GitHub nie eingefroren, die Meldung lautete „Tab war nicht eingefroren, Takte: erwartet 0, erhalten 97“. Die Takte stammen aus einem Zähler,
  den nur der Test in die Seite einsetzt (alle 50 ms).
- Warum Playwright den Tab nicht einfrieren konnte: Playwright hält jeden Tab dauerhaft als sichtbar fest, und Chromium friert sichtbare Tabs nicht ein. Der Test wollte das über eine
  zweite Verbindung abschalten, das gilt aber nur für diese Verbindung. Die Nachbildung am PC hatte nur eine Verbindung, deshalb war der Test dort grün. Mit zwei Verbindungen
  tritt derselbe Fehler auch am PC auf.
- Neue Methode: Nur diese Prüfung startet einen eigenen Chromium-Prozess ohne Playwright, gesteuert über das DevTools-Protokoll. Ablauf: zwei Tabs mit der echten Version 0.5.0, Spiel mit einem Dart,
  einfrieren, Nachweis, erst dann das Update im zweiten Tab, Rückkehr, alle Seiten öffnen, Spielstand vergleichen, Match beenden, „Fertig“, neue Version.
- Nachweis des Einfrierens: Der Tab meldet sich als verborgen, hat das Ereignis „freeze“ gemeldet, und sein Zähler steht eine Sekunde lang still. Nach dem Update steht er
  noch auf demselben Wert. Trifft eines davon nicht zu, schlägt die Prüfung fehl.

| Nachweis (Google Chrome 159, Wegwerfkopie) | Ergebnis |
|---|---|
| Aktuelle App, Tab nachweislich eingefroren | bestanden, 8 von 8 Wiederholungen |
| Tab bleibt wach, weil er wie bei Playwright als sichtbar gilt | fehlgeschlagen wie erwartet, noch vor dem Update |
| Befehl zum Einfrieren fehlt | fehlgeschlagen wie erwartet, noch vor dem Update |
| App ohne das Vorladen der neun Seiten | fehlgeschlagen wie erwartet, sechs Seiten aus der neuen Version |

WebKit führt diese Prüfung nicht aus, der ganze Update-Abschnitt läuft nur in Chromium. Über eingefrorene Tabs in Safari sagt sie nichts aus.

**Startzeit des Spiels**, vom Tippen auf „Spiel starten“ bis zum gezeichneten Spielbildschirm, Chrome am PC, Median (90 % der Durchläufe schneller als):

| Lage | Vorher (09614e7) | 0.5.0 | Durchläufe je Stand |
|---|---|---|---|
| Installiert, volle Leistung | 62 ms (75) | 66 ms (84) | 25 |
| Installiert, Prozessor sechsfach gebremst | 542 ms (756) | 573 ms (764) | 25 |
| Ohne Service Worker, Server antwortet nach 100 ms | 386 ms (403) | 392 ms (399) | 10 |

Der Unterschied ist kleiner als die Streuung zwischen den Durchläufen. Auf einem iPhone ist die Startzeit nicht gemessen.

**Update von 0.4.0:** Die App fand 0.5.0 bei einer nachgestellten Rückkehr aus dem Hintergrund und lief bis „Aktualisieren“ mit 0.4.0 weiter. Danach: Version 0.5.0,
„Phase 3 – Spielbildschirm“, Speicher `darts-shell-0.5.0` mit 56 Dateien, alter Speicher gelöscht, Design „Blue“ erhalten. Ohne Netz ließen sich danach alle
Seiten öffnen und ein Spiel beginnen. Der Rückweg (Inhalt von 0.4.0 als 0.5.1) wurde ebenso übernommen.

**300 Vergleichsspiele:** Best of 1/3/5/7 und Leg-Anzahl 1–5, zu zweit und solo, 301 und 501, beide ersten Spieler. Nach jeder der 17.554 Eingaben stimmen Spielphase,
Spieler am Zug, Rest, Legs, laufende und letzte Aufnahme, Darts und Average mit dem Kern überein, Darts, Average und Punkte zusätzlich mit einer Nachzählung im Test. Enthalten sind 875
Rückgängig, 394 Bust, 1.038 Checkouts und 695 Legwechsel. Der frühere Vergleich mit der Vorschau-Rechnung (300 Spiele mit einem Leg) ist damit ersetzt.

**Zuordnung der 24 umgestellten Prüfungen.** Alle stehen mit demselben Fall weiter in `tests/run-logic.mjs` und prüfen jetzt die App. Die letzte Spalte nennt eine Prüfung, die
den Fall zusätzlich abdeckt.

| Nr. | Fall | Prüft jetzt | Zusätzlich |
|---|---|---|---|
| 1 | Drei Darts: Rest sinkt, Spielerwechsel | Spielzustand | match.test: Laufende Aufnahme, Spielerwechsel |
| 2 | Laufende Aufnahme zieht Darts ab | Spielzustand | match.test: Laufende Aufnahme, Spielerwechsel |
| 3 | Checkout 13 über S1, D6: Anzeige 0 | Spielzustand | rules.test: Checkout mit Dart 1 bis 3 |
| 4 | Checkout 75 über Bull, Bullseye: Anzeige 0 | Spielzustand | rules.test: jeder Rest mit jedem Treffer |
| 5 | Checkout mit dem ersten Dart | Spielzustand | rules.test: Checkout mit Dart 1 bis 3 |
| 6 | Nach dem Checkout kein weiterer Dart | Spielzustand | rules.test: danach kein weiterer Dart |
| 7 | Bust bei Überwerfen: 0 Punkte, Gegner dran | Spielzustand | rules.test: Bust mit Dart 1 bis 3 |
| 8 | Bust bei Rest 1 | Spielzustand | rules.test: jeder Rest mit jedem Treffer |
| 9 | Bust bei Rest 0 ohne Double | Spielzustand | rules.test: jeder Rest mit jedem Treffer |
| 10 | Average mit Bust-Darts | Spielzustand | 300 Zufallsspiele |
| 11 | Solo: derselbe Spieler bleibt dran | Spielzustand | match.test: Solo |
| 12 | Erster Anwurf durch Spieler 2 | Spielzustand | match.test: Anwurf wechselt |
| 13 | Ungültiger Dart | Spielzustand | rules.test: ungültiger Treffer |
| 14 | Zustand wird nie verändert | Kern (`x01.js`) | match.test: Anzeigewerte ändern nichts |
| 15 | Rückgängig in der laufenden Aufnahme | Spielzustand | undo.test: von jeder Stelle |
| 16 | Rückgängig öffnet die vorige Aufnahme | Spielzustand | undo.test: von jeder Stelle |
| 17 | Neun Schritte zurück über drei Aufnahmen | Spielzustand | match.test: Schritt für Schritt bis zum ersten Dart |
| 18 | Bust rückgängig | Spielzustand | undo.test: nach einem Bust |
| 19 | Checkout rückgängig | Spielzustand | match.test: nach dem Checkout |
| 20 | Rückgängig und neuer Dart | Spielzustand | undo.test: gleicher Dart erneut |
| 21 | Bekannte Checkout-Wege (170, 40, 50, 61) | Kern (`checkout.js`) | checkout.test: 285 Einträge |
| 22 | Jeder Rest 2–170: Summe, Double, Reste ohne Weg | Kern (`checkout.js`) | checkout.test: vollständig (162 / 102 / 21) |
| 23 | Rest 100 mit einem und zwei Darts | Kern (`checkout.js`) | checkout.test: 285 Einträge |
| 24 | Kein Vorschlag außerhalb 2–170 | Kern (`checkout.js`) | checkout.test: vollständig (162 / 102 / 21) |

In den Fällen mit vorgegebenem Rest wird dieser Rest jetzt erspielt, weil er sich im echten Spiel nicht einfach setzen lässt. Beim Average ist es statt 180 Punkten
mit 4 Darts (135) nun 493 Punkte mit 10 Darts (147,9), weiter mit einem Bust aus einem Dart. Abgelehnte Darts und leeres Rückgängig meldet der Kern als „rejected“
statt „ignored“ und „none“. Die 13 Prüfungen zu Treffer-Kürzeln und Schnellwahl sind unverändert.

**Layout, Spielschutz und Wake Lock:** unverändert geprüft, elf Größen (320 x 568 bis 1440 x 900) in allen vier Erscheinungsbildern, gemessen ohne Safe Areas. Im echten Chrome wurde
die Bildschirmsperre im Spiel verhindert und nach „Verlassen“ und am Matchende wieder freigegeben.

Bekannt:
- Restfall ohne offenes Spiel: Kommt die Meldung über den Versionswechsel in einem angehaltenen Tab gar nicht an, können dort weiter Seiten aus der neuen Version erscheinen.
  Das ließ sich nur mit dem angehaltenen Debugger auslösen. Mit offenem Spiel mischt sich auch dann nichts, der Update-Hinweis fehlt aber bis zum nächsten Neuladen.
- Beim ersten Update läuft noch der Code von 0.4.0 ohne Spielschutz. Weitere Tabs vorher schließen.
- Safari auf iPhone und iPad zeigt keine Rückfrage beim Neuladen oder Schließen. Dort warnt nur die Karte.
- Beendet das System die App im Hintergrund, ist das Spiel verloren. Das ändert erst die Speicherung in Phase 4.
- Das Einfrieren lässt sich nur in Chromium nachstellen. In WebKit wird geprüft, dass nach dem Spielstart alle Seiten geladen sind.
- Das Konzept schließt eine dunkle Oberfläche aus. „Dark“ bleibt nach Entscheidung vom 2026-12-25, das Konzept ist noch zu ergänzen.

Nicht durchgeführt: der korrigierte `tests/run-browser.mjs` mit echtem Playwright (läuft bei GitHub nach dem Push) und alle Gerätetests auf iPhone und iPad
(Installation, Offline, Wake Lock, App-Wechsel, Update). Sie brauchen https und folgen nach der Veröffentlichung.

## Offen: Netzwerkabbruch in WebKit (ungeklärt, nicht behoben)

Im [GitHub-Lauf](https://github.com/HowLuu/darts-app/actions/runs/51776668915) zu `1adf716` ist in WebKit eine Prüfung gescheitert („keine fehlgeschlagenen
Anfragen“): Vier Anfragen nach App-Dateien wurden mit „Load request cancelled“ abgebrochen. Chromium war fehlerfrei. Im
[nächsten Lauf](https://github.com/HowLuu/darts-app/actions/runs/51780480748) zu `fba71d3` gab es in WebKit keine fehlgeschlagene Anfrage. Am App-Code war
dazwischen nichts geändert, nur die Diagnose im Test kam dazu. Der Abbruch tritt also nicht in jedem Lauf auf.

Die Ursache ist **ungeklärt, der Fehler gilt nicht als behoben**. Die Diagnose in `tests/run-browser.mjs` bleibt erhalten, ebenso die strenge Prüfung.
Tritt der Abbruch wieder auf, wird der Lauf rot und das Protokoll zeigt zusätzliche Angaben zur Auswertung.

Schritt 8 ändert, wann die App im Spiel neu lädt. Das betrifft eine der vermuteten Ursachen, ist aber keine gezielte Korrektur. Ein grüner Lauf beweist nichts.

Auch die Läufe zu den Schritten 6, 7, 8 und 9 waren in WebKit grün. An Diagnose und strenger Prüfung ändert Schritt 9 nichts.

---
# Testbericht Phase 3, Schritt 8 (Spielschutz und Bildschirm wach halten, Version weiterhin 0.4.0)

Stand: 2026-12-25. Getestet am Windows-PC. **Kein Test auf iPhone oder iPad, keiner in Safari oder WebKit.**

| Test | Umgebung | Ergebnis |
|---|---|---|
| Testseite: 102 Spiellogik und Aufbau (1 neu), 62 Spielzustand (1 neu), 122 Oberfläche (18 neu), 37 bestehende Prüfungen | Google Chrome 158, unsichtbar gestartet | 323 bestanden, 0 fehlgeschlagen |
| Dieselbe Testseite mit breiter Schrift (Verdana) | Google Chrome 158, Wegwerfkopie | 323 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` / `run-logic.mjs` / `run-static.mjs` | Node | 164 / 37 / 172 bestanden, 0 fehlgeschlagen |
| `run-browser.mjs` mit nachgebildeter Playwright-Bedienung (5 Prüfungen neu) | Google Chrome 158, Wegwerfkopie | 491 bestanden, 0 fehlgeschlagen |
| Gegenprobe: 27 absichtliche Fehler in Rückkehr, Rückfrage, Update, Wake Lock und Layout | Google Chrome 158, Wegwerfkopie | 26 erkannt, einer ohne Wirkung (siehe unten) |
| Offline-Speicher, Verlassen, Rückkehr, Korrektur und ganzes Match bei gestopptem Server | Google Chrome 158 | 56 von 56 Dateien gespeichert, Match bis „Fertig“ gespielt |

**Verlassen und Zurückkehren:** Elf Lagen, jede über alle fünf Hauptseiten: ohne Dart, in der Aufnahme, nach Bust, am Leg-Ende, im zweiten Leg, nach
dem Matchende, Solo, nach Menü und Checkout-Schalter, nach Rückgängig, nach übernommener Korrektur. Spielstand und Anzeige sind danach
gleich. Nur die Meldungszeile nennt bei der Rückkehr den Spieler am Zug. Ein offener Korrekturentwurf ist verworfen, das Spiel unverändert.

**Beendetes Match:** Es bleibt nach „Verlassen“ offen, Rückgängig geht weiter. „Fertig“ oder ein neues Spiel schließt es.

**Rückfrage des Browsers:** Sie kommt genau vom ersten Dart bis zum Matchende, nicht nach Rückgängig des einzigen Darts. In Chrome mit echtem
Neuladen geprüft: „Bleiben“ behält das Spiel, „Neu laden“ führt zu einem leeren „Neues Spiel“.

**Aktualisierung, in Chrome mit echtem Service Worker und zwei Tabs:** Im Spiel kommt kein Hinweis. Aktualisiert ein zweiter Tab, bleibt das Spiel stehen und
alle Seiten zeigen weiter die alte Version. Am Matchende erscheint der Hinweis, nach „Fertig“ lädt die neue Version. „Jetzt aktualisieren“ in den
Einstellungen fragt bei offenem Spiel nach. Ohne Spiel ist der Ablauf unverändert.

**Wake Lock, mit nachgebildeter Schnittstelle:** Spielbeginn, Menü, Korrektur, Leg-Ende, Matchende, „Nochmal“, Rückgängig nach dem Matchende, Verlassen und
Rückkehr, App-Wechsel, Freigabe durch das System, Ablehnung, späte Antwort und fehlende Schnittstelle. Es gibt nie zwei Sperren zugleich. Nach einer
Ablehnung folgt der nächste Versuch erst mit dem nächsten Dart oder der nächsten Rückkehr. Im echten Chrome wurde die Sperre im Spiel gewährt und beim
Verlassen und am Matchende freigegeben. Ob der Bildschirm eines Geräts wirklich an bleibt, ist nicht geprüft.

**Gegenprobe:** Beim nicht erkannten Fehler fehlte die Abfrage, ob es die Schnittstelle gibt. Das bleibt ohne Folgen, weil der Aufruf zusätzlich abgesichert ist.

**Layout:** Karte „Offenes Spiel“, Abfrage in den Einstellungen und Kopfzeile mit „Verlassen“ in 11 Größen (320 x 568 bis 1440 x 900) und allen vier
Erscheinungsbildern, gemessen ohne Safe Areas. Beim iPhone quer verdeckte die Starttaste zuerst „Zurück zum Spiel“. Dort steht die Taste jetzt oben rechts.

**Geänderte bestehende Tests:** Nur die Beschriftung „Verlassen“ statt „Beenden“. In `tests/run-browser.mjs` rollt eine Prüfung zusätzlich zum ersten
Anwurf, weil er mit der Karte tiefer steht.

Bekannt:
- Safari auf iPhone und iPad zeigt keine Rückfrage beim Neuladen oder Schließen. Dort warnt nur die Karte.
- Beendet das System die App im Hintergrund, ist das Spiel verloren. Das ändert erst die Speicherung in Phase 4.
- Wake Lock braucht https. In der App vom Home-Bildschirm geht er ab iOS 18.4.
- Die Seiten werden geladen, sobald der Tab die neue Version bemerkt. Ist er dabei vom Browser eingefroren, kann eine noch nie geöffnete Seite
  aus der neuen Version kommen. Dieser Fall ist nicht geprüft.
- Das Ziehen nach unten ist auf dem Spielbildschirm per CSS abgeschaltet, auf einem Gerät aber nicht geprüft.

Nicht durchgeführt: `tests/run-browser.mjs` mit echtem Playwright in Chromium und WebKit (läuft bei GitHub nach dem Push), Update einer installierten App.

---
# Testbericht Phase 3, Schritt 7 (Aufnahmen korrigieren, Version weiterhin 0.4.0)

Stand: 2026-12-25. Getestet am Windows-PC. **Kein Test auf iPhone oder iPad, keiner in Safari oder WebKit.**

| Test | Umgebung | Ergebnis |
|---|---|---|
| Testseite: 101 Spiellogik und Aufbau (2 neu), 61 Spielzustand (22 neu), 104 Oberfläche (22 neu), 37 bestehende Prüfungen | Google Chrome 158, unsichtbar gestartet | 303 bestanden, 0 fehlgeschlagen |
| Dieselbe Testseite mit breiter Schrift (Verdana) | Google Chrome 158, Wegwerfkopie | 303 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` / `run-logic.mjs` / `run-static.mjs` | Node | 162 / 37 / 172 bestanden, 0 fehlgeschlagen |
| `run-browser.mjs` mit nachgebildeter Playwright-Bedienung | Google Chrome 158 | 466 bestanden, 0 fehlgeschlagen |
| Gegenprobe: 20 absichtliche Fehler in Nachrücken, Protokoll, Vorschau, Sperren und Layout | Google Chrome 158, Wegwerfkopie | alle 20 erkannt |
| Offline-Speicher, Korrektur mit Nachrücken und ganzes Match bei gestopptem Server | Google Chrome 158 | 54 von 54 Dateien gespeichert, Korrektur übernommen, Match bis „Fertig“ gespielt |

**Die drei Korrekturarten mit Nachrücken:** Je Art 250 Zufallsspiele (allein und zu zweit, bis zu zwei Legs davor) mit genau einem Erfassungsfehler.
Nach der Korrektur ist das Spiel gleich dem richtig erfassten, auch nach einem Rückgängig. Spiele, in denen der Fehler schon beim Erfassen
nicht möglich war oder nichts änderte, zählen nicht mit.

| Korrektur | verglichen, alle gleich | davon mit Nachrücken |
|---|---|---|
| Vergessenen Dart ergänzen | 193 | 159 |
| Dart zu viel entfernen | 192 | 181 |
| Falschen Treffer ändern | 202 | 8 |

Ein falscher Treffer verschiebt nur dann etwas, wenn dadurch ein Bust oder Checkout entsteht oder wegfällt. Dafür gibt es zusätzlich feste Beispiele.
Fest geprüft sind außerdem: Nachrücken über mehrere Aufnahmen und Spielerwechsel, Bust und Checkout durch Nachrücken, das letzte Leg eines
Matches, Nachrücken nach dem Leg-Ende, die Sperre nach Start des nächsten Legs und das beendete Match.

**IDs und Zeitstempel:** Nach jeder Übernahme, auch in den Zufallsspielen, behält jeder vorhandene Dart ID und Zeitstempel. Kein Dart fehlt oder
ist doppelt, die Reihenfolge stimmt. Ein ergänzter Dart hat eine neue ID. Im Protokoll steht nur der korrigierte Dart, kein nachgerückter.

**Ohne „Übernehmen“ bleibt alles gleich:** Vorschau, Abbrechen, Escape und Verlassen ändern nichts, in der Aufnahme, nach Bust, am Leg- und
Matchende und im Solo. Bei einem Widerspruch ist „Übernehmen“ gesperrt und der Grund steht darüber.

**Vorschau:** Sie nennt genau die Aufnahmen, die sich ändern, und ihre Werte stimmen mit dem Spiel nach der Übernahme überein.

**Doppeltipp-Schutz:** Nach jedem Wechsel der Ansicht zählt eine halbe Sekunde lang kein Tipp, auch nicht auf „Übernehmen“ und „Abbrechen“.

**Layout:** Liste, Aufnahme, Vorschau und Widerspruch in 11 Größen (320 x 568 bis 1440 x 900), gemessen ohne Safe Areas. Liste, Aufnahme und
Vorschau zusätzlich in allen vier Erscheinungsbildern. Die Tasten stehen in der Korrektur genau an derselben Stelle wie im Spiel.

**Geänderte bestehende Tests:** Nur der Menüpunkt „Aufnahmen korrigieren“. Er ist jetzt vor dem ersten Dart gesperrt und danach offen.

Bekannt:
- Ist das nächste Leg gestartet, rückt im Leg davor nichts mehr nach. Vorher muss „Rückgängig“ bis in dieses Leg zurückgehen.
- Wäre ein beendetes Match nach der Korrektur wieder offen, ist „Übernehmen“ gesperrt. Zuerst „Rückgängig“, dann korrigieren.
- Mit sehr breiter Schrift (Verdana) steht „Bullseye“ bei 360 px Breite je Seite etwa 1 px über die Taste, im Spiel wie in der Korrektur. Nichts ist
  abgeschnitten. Die neue Layoutprüfung lässt diese 2 px zu.

Nicht durchgeführt: `tests/run-browser.mjs` mit echtem Playwright in Chromium und WebKit (läuft bei GitHub nach dem Push), Update einer installierten App.

---
# Testbericht Phase 3, Schritt 6 (Menü und Checkout-Hilfe, Version weiterhin 0.4.0)

Stand: 2026-12-25. Getestet am Windows-PC. **Kein Test auf iPhone oder iPad, keiner in Safari oder WebKit.**

| Test | Umgebung | Ergebnis |
|---|---|---|
| Testseite: 99 Spiellogik und Aufbau (1 neu), 39 Spielzustand (2 neu), 82 Oberfläche (9 neu), 37 bestehende Prüfungen | Google Chrome 158, unsichtbar gestartet | 257 bestanden, 0 fehlgeschlagen |
| Dieselbe Testseite mit breiter Schrift (Verdana) | Google Chrome 158, Wegwerfkopie | 257 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` / `run-logic.mjs` / `run-static.mjs` | Node | 138 / 37 / 172 bestanden, 0 fehlgeschlagen |
| `run-browser.mjs` mit nachgebildeter Playwright-Bedienung | Google Chrome 158, Wegwerfkopie | 418 bestanden, 0 fehlgeschlagen |
| Gegenprobe: 14 absichtliche Fehler in Menü, Abfrage, Schalter und Doppeltipp-Schutz | Google Chrome 158, Wegwerfkopie | alle 14 erkannt |
| Offline-Speicher, Menü, Schalter, Neustart und ganzes Match bei gestopptem Server | Google Chrome 158 | 51 von 51 Dateien gespeichert, Match bis „Fertig“ gespielt |

**Menü:** Öffnen und Schließen (Schließen, erneut „Menü“, Escape) lassen Spielstand, Anzeige und Meldung gleich: vor dem ersten Dart, in der
Aufnahme, nach Bust, am Leg- und Matchende und im Solo. „Aufnahmen korrigieren“ ist gesperrt und wirkungslos, die Funktion folgt in Schritt 7.

**Sicherheitsabfrage bei „Neues Spiel starten“:** Ohne Dart startet das Spiel direkt neu, auch wenn alle Darts zurückgenommen sind. Ab einem Dart
kommt die Abfrage immer: nach einem Miss, am Leg-Ende, zu Beginn von Leg 2 und am Matchende. Abbrechen ändert nichts. Der Neustart behält
Einstellungen und ersten Spieler und lost nicht neu aus. „Nochmal“ und die Abfrage bei „Spiel starten“ sind unverändert.

**Checkout-Hilfe:** Aus und an wirkt sofort, mit drei, zwei und einem Dart und ohne möglichen Weg. In 30 Zufallsspielen mit ständigem Umschalten
stimmen Spielstand und berechneter Weg immer mit dem Kern überein. Menü und Einstellungen zeigen denselben Wert, nach dem Neuladen ist die Hilfe an.

**Doppeltipp-Schutz:** Nach dem Öffnen und Schließen von Menü und Abfrage zählt eine halbe Sekunde lang keine Taste, auch nicht Rückgängig.

**Layout:** Menü und Abfrage in 11 Größen (320 x 568 bis 1440 x 900) und allen vier Erscheinungsbildern, im Spiel und am Leg- und Matchende,
gemessen ohne Safe Areas. Beim Ausschalten der Checkout-Hilfe verschiebt sich nichts.

Nicht durchgeführt: `tests/run-browser.mjs` mit echtem Playwright in Chromium und WebKit (läuft bei GitHub nach dem Push), Update einer installierten App.

---
# Testbericht Phase 3, Schritt 5 (Leg- und Matchende, Version weiterhin 0.4.0)

## Nachtrag, 2026-12-25: Eingabesperre nach Rückgängig

**Anlass:** Der [GitHub-Lauf](https://github.com/HowLuu/darts-app/actions/runs/51622836159) zu `a71cd15` ist in Chromium (399 bestanden, 2 fehlgeschlagen) und
WebKit (391 bestanden, 2 fehlgeschlagen) an denselben zwei Prüfungen gescheitert: „Checkout mit zwei Darts“ und „Neu“ fragt nach.

**Ursache:** Nach einem Checkout ist die Eingabe eine halbe Sekunde gesperrt (Schutz vor Doppeltipps). Rückgängig öffnete das Leg wieder, hob die Sperre
aber nicht auf. Sofort danach getippte Darts gingen verloren, der Rest blieb bei 141. Die Prüfung von „Neu“ spielt dasselbe Spiel weiter und war
nur eine Folge. Die Spiellogik war nicht betroffen. Die Tests unten hatten den Fehler verdeckt: Sie stellten die Uhr vor oder warteten.

**Korrektur:** Ein angenommenes Rückgängig hebt die Sperre auf (`undo()` in `js/ui/pages/spiel.js`). Dauer und Auslöser der Sperre sind unverändert. Hat
Rückgängig nichts zurückzunehmen, bleibt sie bestehen. In `tests/run-browser.mjs` ist die verdeckende Wartezeit entfernt und der Name der Prüfung
berichtigt (Rest 60 mit S20, D20). Die Prüfungen selbst sind unverändert.

| Test (Windows-PC) | Umgebung | Ergebnis |
|---|---|---|
| Neuer Test „Rückgängig hebt die Sperre auf“ ohne Korrektur | Google Chrome 158, drei Läufe | jedes Mal fehlgeschlagen, alle anderen 244 bestanden |
| Testseite mit Korrektur: 98 Spiellogik und Aufbau, 37 Spielzustand, 73 Oberfläche (1 neu), 37 bestehende Prüfungen | Google Chrome 158, zwei Läufe | je 245 bestanden, 0 fehlgeschlagen |
| Dieselbe Testseite mit breiter Schrift (Verdana) | Google Chrome 158, Wegwerfkopie | 245 bestanden, 0 fehlgeschlagen |
| `run-core.mjs` / `run-logic.mjs` / `run-static.mjs` | Node | 135 / 37 / 172 bestanden, 0 fehlgeschlagen |
| Prüfcode aus `run-browser.mjs`, Abschnitt G2, mit nachgebildeter Playwright-Bedienung und echten Mausklicks, drei Geschwindigkeiten | Google Chrome 158, Wegwerfkopie | mit Korrektur je 17 von 17, ohne je 14 von 17 |
| Beide gescheiterten Prüfungen einzeln | wie oben | mit Korrektur beide bestanden; ohne scheitert nur der Checkout |
| Gegenprobe: 6 absichtliche Fehler an Korrektur und Doppeltipp-Schutz | Google Chrome 158, Wegwerfkopie | alle 6 erkannt |
| Offline: ganzes Match bei gestopptem Server | Google Chrome 158 | bis „Fertig“ gespielt |

Noch offen: Der Nachweis in Playwright mit Chromium und WebKit folgt erst mit dem GitHub-Lauf nach dem nächsten Push.
Der folgende Bericht beschreibt den Stand vor dem ersten GitHub-Lauf.

## Bericht vom 2026-12-24

Stand: 2026-12-24. Getestet am Windows-PC. **Kein Test auf iPhone oder iPad, keiner in Safari oder WebKit.**

| Test | Umgebung | Ergebnis |
|---|---|---|
| Testseite: 98 Spiellogik und Aufbau (1 neu), 37 Spielzustand (1 neu), 72 Oberfläche (26 neu), 37 bestehende Prüfungen | Google Chrome 158, unsichtbar gestartet | 244 bestanden, 0 fehlgeschlagen |
| Dieselbe Testseite mit breiter Schrift (Verdana) | Google Chrome 158, Wegwerfkopie | 244 bestanden, 0 fehlgeschlagen |
| `tests/run-core.mjs` | Node | 135 bestanden, 0 fehlgeschlagen |
| `tests/run-logic.mjs` | Node | 37 bestanden, 0 fehlgeschlagen |
| `tests/run-static.mjs` | Node | 172 bestanden, 0 fehlgeschlagen |
| Gegenprobe: 22 absichtliche Fehler in Ergebnis, Tasten, Sicherheitsabfrage und Layout | Google Chrome 158, Wegwerfkopie | alle 22 erkannt |
| Offline-Speicher und ganzes Match bei gestopptem Server | Google Chrome 158 | 49 von 49 Dateien gespeichert, Match bis „Fertig“ gespielt |

**Alle 76 gültigen Formate** sind über die Tasten vom ersten Dart bis zum Matchende gespielt (382 Legs: 46 Siege, 10 Unentschieden, 20 Solo).
Nach jedem Leg sind Sieger, Stand, angekündigter Werfer und Tasten geprüft, und dass dieser Werfer das nächste Leg wirklich beginnt.
Ohne Oberfläche kommt jedes Format mit zwei Spielern in vier Gewinnfolgen dazu (244 Matches), jeweils mit Neustart.

**Zufall:** 24 Zufallsmatches mit mehreren Legs über die Tasten stimmen nach jeder Eingabe mit dem Kern überein, auch mit Rückgängig bis zum
ersten Dart. „Zufall“ beim Anwurf wird über drei Matches mit „Nochmal“ genau einmal ausgelost. Die 300 Vergleichsspiele bestehen weiter.

**Rückgängig und Sicherheitsabfrage:** Rückgängig nach Leg-Ende, nach „Nächstes Leg“ und nach Matchende stellt genau den früheren Stand her.
„Spiel starten“ ist mit offenem Spiel in fünf Lagen geprüft: ohne Dart, in der Aufnahme, am Leg-Ende, im zweiten Leg, nach dem Matchende.

**Keine Spiellogik in der Ergebnisanzeige:** Sie zeigt auch unmögliche Werte unverändert, z. B. einen Sieger mit weniger Legs.

**Layout:** Leg-Ende, Matchsieg, Unentschieden und Solo in 11 Größen (320 x 568 bis 1440 x 900) und allen vier Erscheinungsbildern, mit den
längsten Werten und mit Sicherheitsabfrage, gemessen ohne Safe Areas. Tastenfeld und Rückgängig bleiben am Leg- und Matchende genau stehen.

**Eingabesperre:** Beim Wechsel zwischen Tastenfeld und Ergebnis und nach dem Öffnen der Abfrage „Vorhandenes Spiel ersetzen?“ zählt eine
halbe Sekunde lang kein weiterer Tipp (bei der Abfrage nur „Ersetzen“). Die Tests stellen dafür die Uhr der App vor.

Bekannt: Bei Unentschieden ist keine Karte hervorgehoben, dadurch rückt die Mitte hochkant um wenige Pixel nach oben. Bei 375 x 547, 320 x 568 und
844 x 390 ist die kleine Zeile „Aufnahme“ unten knapp, wie schon vorher.

Nicht durchgeführt: `tests/run-browser.mjs` (angepasst und um ein ganzes Match ergänzt, braucht Playwright, läuft bei GitHub nach dem Push),
WebKit, Update einer installierten App.

---
# Testbericht Phase 3, Schritt 4 (Spielbildschirm am Spielzustand, Version weiterhin 0.4.0)

Stand: 2026-12-23. Getestet am Windows-PC. **Kein Test auf iPhone oder iPad, keiner in Safari oder WebKit.**

| Test | Umgebung | Ergebnis |
|---|---|---|
| Testseite: 97 Spiellogik und Aufbau (2 neu), 36 Spielzustand (2 neu), 46 Oberfläche (14 neu), 37 bestehende Prüfungen | Google Chrome 158, unsichtbar gestartet | 216 bestanden, 0 fehlgeschlagen |
| Dieselbe Testseite mit breiter Schrift (Verdana) | Google Chrome 158, Wegwerfkopie | 216 bestanden, 0 fehlgeschlagen |
| `tests/run-core.mjs` | Node | 133 bestanden, 0 fehlgeschlagen |
| `tests/run-logic.mjs` | Node | 37 bestanden, 0 fehlgeschlagen |
| `tests/run-static.mjs` | Node | 172 bestanden, 0 fehlgeschlagen |
| Gegenprobe: 17 absichtliche Fehler in Bildschirm, Spielzustand und Layout | Google Chrome 158, Wegwerfkopie | alle 17 erkannt |
| Offline-Speicher und Start bei gestopptem Server | Google Chrome 158 | 48 von 48 Dateien gespeichert, Spiel startet und zählt |

**300 Vergleichsspiele:** Spielzustand und alte Vorschau stimmen nach jeder Eingabe überein, auch bei Bust, Checkout und Rückgängig.
Dazu kommen 40 Zufallsspiele über die Tasten: Die Anzeige stimmt nach jedem Tipp mit dem Kern überein, und Rückgängig stellt jeden früheren Stand her.

**Keine Spiellogik im Bildschirm:** Er zeigt auch unmögliche Werte unverändert an. Rest 0 allein ist kein Leg-Gewinn, ihn meldet nur der Kern.

**Layout:** 11 Größen des Spielbildschirms einschließlich 320 x 568, längste Werte und Sicherheitsabfrage in allen vier Erscheinungsbildern,
gemessen ohne Safe Areas. Dafür geändert in `css/pages.css`: Kopfzeile (Tasten nie schmaler als ihr Text), Average-Zeile bleibt einzeilig,
„Bullseye“ in der Aufnahme bis 380 px Breite etwas kleiner, bis 340 px Breite Titel, Aufnahme und Bullseye-Taste etwas kleiner, Sicherheitsabfrage.

**Bewusst geändert:** Die Checkout-Hilfe benutzt die geprüfte Tabelle aus Phase 2. Bei drei Darts sind 113 Wege anders als bisher,
z. B. 141 mit T17 T18 D18 statt T20 T19 D12. Die vier Prüfungen der alten Adresse (`#/spiel/501/2/0`) entfallen; stattdessen ist geprüft,
dass solche Adressen „Neues Spiel“ öffnen.

Bekannt: Bei 375 x 547 (iPhone SE in Safari) ist die kleine Zeile „Dart 1“ und „Aufnahme“ unten knapp, wie schon in 0.4.0.

Nicht durchgeführt: `tests/run-browser.mjs` (angepasst, braucht Playwright, läuft bei GitHub nach dem Push), WebKit, Update einer installierten App.

---
# Testbericht Phase 3, Schritt 3 (Neues Spiel und Spielformate, Version weiterhin 0.4.0)

Stand: 2026-12-23. Getestet am Windows-PC. **Kein Test auf iPhone oder iPad, keiner in Safari oder WebKit.**

| Test | Umgebung | Ergebnis |
|---|---|---|
| Testseite: 95 Spiellogik, 34 Spielzustand (10 neu), 32 Oberfläche (6 neu), 41 bestehende Prüfungen | Google Chrome 158, unsichtbar gestartet | 202 bestanden, 0 fehlgeschlagen |
| Dieselbe Testseite mit breiter Schrift (Verdana) | Google Chrome 158, Wegwerfkopie | 202 bestanden, 0 fehlgeschlagen |
| `tests/run-core.mjs` | Node | 129 bestanden, 0 fehlgeschlagen |
| `tests/run-logic.mjs` | Node | 41 bestanden, 0 fehlgeschlagen |
| `tests/run-static.mjs` | Node | 172 bestanden, 0 fehlgeschlagen |
| Gegenprobe: 16 absichtliche Fehler in Auswahl, Übergabe und Seite | Node und Google Chrome 158, Wegwerfkopie | alle 16 erkannt |
| Offline-Speicher und Start bei gestopptem Server | Google Chrome 158 | 48 von 48 Dateien gespeichert, Seiten und neue Datei laden |

**Spielformate:** 120 Kombinationen geprüft. Die 76 gültigen kommen richtig im Spielzustand an, geprüft ohne Oberfläche und durch Antippen
auf der Seite. Die 44 übrigen sind nicht wählbar und werden vom Kern abgelehnt. „Zufall“ wird genau einmal ausgelost.

**Layout von „Neues Spiel“:** 11 Größen (320 x 568 bis 1440 x 900), vier Erscheinungsbilder, je Best of, Leg-Anzahl und Solo. „Spiel starten“
bleibt immer sichtbar, nichts läuft seitlich über. Gescrollt wird auf kleinen Geräten, höchstens: 100 px bei 375 x 667, 220 px bei 375 x 547,
210 px bei 320 x 568, 336 px bei 844 x 390 (quer). Ab 390 x 844 hochkant, auf iPad und PC gar nicht. Gemessen ohne Safe Areas.

**Angepasst, weil sich die Seite bewusst ändert:** Der Test des Schnellstarts prüft jetzt, dass die Startseite nur „Neues Spiel“ anbietet; der
technische Schnellstart wird ohne Oberfläche geprüft. `tests/run-browser.mjs` erwartet bei Solo „3 Legs“ statt „Best of 3“.

Nicht durchgeführt: `tests/run-browser.mjs` (braucht Playwright, läuft bei GitHub nach dem Push), WebKit, Update einer installierten App.

---
# Testbericht Phase 3, Schritt 2 (Spielzustand, sichtbare App unverändert 0.4.0)

Stand: 2026-12-23. Getestet am Windows-PC. **Kein Test auf iPhone oder iPad, keiner in Safari oder WebKit.**

| Test | Umgebung | Ergebnis |
|---|---|---|
| Testseite: 95 Spiellogik, 24 Spielzustand (neu), 26 Oberfläche, 41 bestehende Prüfungen | Google Chrome 158, unsichtbar gestartet | 186 bestanden, 0 fehlgeschlagen |
| `tests/run-core.mjs` | Node | 119 bestanden, 0 fehlgeschlagen |
| `tests/run-logic.mjs` | Node | 41 bestanden, 0 fehlgeschlagen |
| `tests/run-static.mjs` | Node | 172 bestanden, 0 fehlgeschlagen |
| Gegenprobe: 19 absichtliche Fehler in Spielzustand, Anzeigewerten und Auswertung | Node, Wegwerfkopie | alle 19 erkannt |
| Offline-Speicher und Start bei gestopptem Server | Google Chrome 158 | 47 von 47 Dateien gespeichert, Spielbildschirm und neue Dateien laden |

In den 119 und 186 enthalten: 300 Zufallsspiele gegen die Vorschau und 60 Zufallsspiele mit mehreren Legs gegen den Kern, beide mit Rückgängig.

Nicht durchgeführt: `tests/run-browser.mjs` (braucht Playwright, läuft bei GitHub nach dem Push), WebKit, Update einer installierten App.

---
# Testbericht Phase 3, Schritt 1 (Testgrundlage, App unverändert 0.4.0)

**Nachtrag, 2026-12-22:** Der [GitHub-Lauf](https://github.com/HowLuu/darts-app/actions/runs/51112052988) zu `ea77818` ist in Chromium und WebKit bestanden:
Spiellogik, bestehende Prüfungen, statische Prüfungen und Oberfläche, in Chromium auch Offline-Betrieb und Update. Zwei frühere Läufe
schlugen fehl (Start des Testservers, danach Layout mit breiter Schrift); beides ist behoben. WebKit ersetzt keinen Test auf dem iPhone.
Der folgende Bericht beschreibt den Stand vor diesen Läufen.

Stand: 2026-12-22. Getestet am Windows-PC im eingebetteten Browser (Chromium). **Kein Test auf iPhone oder iPad, keiner in Safari oder WebKit.**

| Test | Ergebnis |
|---|---|
| Testseite: 94 Spiellogik, 26 Oberfläche (neu), 41 bestehende Prüfungen | 161 bestanden, 0 fehlgeschlagen |
| Gegenprobe: vier absichtliche Layout- und Farbfehler, nur im Testrahmen eingespielt | alle vier erkannt |
| `tests/run-static.mjs` mit nachgebildeten Node-Modulen | 172 bestanden; die Syntaxprüfung braucht Node und war wirkungslos |
| `tests/run-browser.mjs` mit nachgebildeter Playwright-Bedienung, ohne Abschnitte T (Testseite), C (PWA, Offline) und D (Update) | 136 bestanden, 8 ohne Aussage (siehe unten) |

Die 8: Zwei Prüfungen brauchen eine echte Tastatur. Bei sechs stand die Animation still, weil der eingebettete Browser keine Bilder zeichnete.
Mit beendeter Animation stimmten der seitliche Überlauf (nachgeprüft bei 390 px) und die kleine Titelleiste.

Nicht durchgeführt: der GitHub-Ablauf (`.github/workflows/tests.yml`), alle Skripte in echtem Node, Playwright, WebKit, Offline-Betrieb und Update-Ablauf.

---
# Testbericht Version 0.4.0 (Phase 2, Spiellogik und Datenkern)

Stand: 2026-12-22. Getestet am Windows-PC. **Kein Test auf einem iPhone oder iPad und keiner in Safari.** Nichts ist veröffentlicht.

## Durchgeführt

| Test | Umgebung | Ergebnis |
|---|---|---|
| Kern (`tests/core/`) | eingebetteter Browser (Chromium) | 94 bestanden, 0 fehlgeschlagen |
| Bestehende Prüfungen der Vorschau (`tests/run-logic.mjs`) | auf der Testseite, Node-Teile ersetzt | 41 bestanden |
| `tests/run-static.mjs` | eingebetteter Browser, Node-Module nachgebildet | 171 bestanden; die Syntaxprüfung braucht Node und war wirkungslos |
| Gegenprobe: 32 absichtlich eingebaute Fehler im Kern | eingebetteter Browser | 31 sofort erkannt. Für den 32. fehlte eine Prüfung; sie ist ergänzt und erkennt ihn |
| Spielbildschirm (Vorschau) bei 390 x 844 | eingebetteter Browser, Eingaben per Skript | 180, Rückgängig über Spielerwechsel, Checkout-Hilfe, Triple und Double, 141 mit T20 T19 D12: wie bisher |
| Offline-Speicher mit den neuen Dateien | Google Chrome 158 (unsichtbar gestartet) | Status „Bereit“ |
| Start bei gestopptem Server | Google Chrome 158 | Einstellungen und Spielbildschirm laden, Version 0.4.0 |
| `start-tests.bat` | Windows, öffnete Opera | Server startet, Testseite öffnet sich |

## Was die Kern-Tests abdecken

| Regel | Prüfung |
|---|---|
| Treffer | alle 63 Felder mit Punkten und Double; ungültige Kürzel abgelehnt |
| Bust und Checkout | jeder Rest 2–180 mit jedem Treffer (11.277 Fälle); Rest 50, 25, 2, 170; Bust und Checkout mit Dart 1, 2 und 3; danach kein weiterer Dart |
| Best of 1/3/5/7 | jede mögliche Reihenfolge der Legsieger; klarstes und knappstes Ergebnis ganz durchgespielt; solo abgelehnt |
| Feste Legs | 3 Legs mit allen acht Reihenfolgen (kein Ende bei 2:0); jede Anzahl 1–10; 0 und 11 abgelehnt; Unentschieden bei 2, 4, 6, 8, 10 |
| Solo | 1, 2, 3 und 10 Legs, beendet ohne Sieg oder Niederlage |
| Anwurf und Legwechsel | Wechsel nach jedem Leg bei beiden ersten Spielern; kein Dart vor dem Start des nächsten Legs |
| Gesamtablauf | 300 Zufallsspiele, nach jedem Dart gegen eine zweite, einfache Rechnung verglichen; Neuberechnung ändert nichts |
| Rückgängig | vier ganze Spiele und 60 Zufallsspiele Schritt für Schritt bis zum ersten Dart; nach Bust, Checkout, Legwechsel und Matchende; gesperrt nach dem Schließen |
| Korrektur | Treffer und Ziel ändern, entfernen, einfügen; Bust und Checkout entstehen und verschwinden; Legsieger wechselt in beiden Formaten; Widersprüche blockieren; Abbrechen ändert nichts; IDs, Zeiten und Protokoll; 200 zufällige Korrekturen |
| Checkout-Tabelle | alle 285 Einträge rechnerisch; genau die 162/102/21 möglichen Reste haben einen Weg; geänderte Wege einzeln |
| Checkout-Hilfe | exakter Treffer behält den Weg; jeder andere Treffer führt zur Neuberechnung (alle Reste 2–230, alle Treffer) |
| Statistik | vier Rechenbeispiele aus Konzept 8.8; Grenzen aller Kategorien; Doppelchancen für jeden Rest; Siege, Niederlagen, Unentschieden, Solo; leere Daten |
| Kontrollsummen | laufende, pausierte, beendete und abgebrochene Spiele, Training, Rückgängig, Papierkorb, Computergegner; eingebaute Fehler werden erkannt |
| Trennung | Kern ohne Oberfläche und Speicher; App benutzt daraus nur die Trefferfelder |

Zur Regel „gleiche Punktzahl, anderes Feld“: Mit der jetzigen Tabelle führt die Neuberechnung dabei zu demselben sichtbaren Weg.
Geprüft wurde sie deshalb zusätzlich mit einer eigenen kleinen Tabelle, in der man den Unterschied sieht.

## Nicht durchgeführt

- iPhone, iPad, Safari.
- Update einer installierten App von 0.3.1 auf 0.4.0.
- `tests/run-core.mjs` in Node (Node fehlt auf diesem PC). Das Skript lief nur im Browser mit nachgebildetem Dateizugriff.
- `tests/run-browser.mjs` (Node und Playwright fehlen). Dort wurde nur der erwartete Entwicklungsstand angepasst.
- Im eingebetteten Browser lässt sich der Service Worker nicht registrieren; dafür wurde Google Chrome benutzt.

## Einschränkungen

- Der Spielbildschirm benutzt den neuen Kern noch nicht (Phase 3). Seine Checkout-Hilfe zeigt daher noch die vereinfachten Wege.
- Die Korrektur kann keine ganze fehlende Aufnahme einfügen, nur einzelne Darts in vorhandene Aufnahmen. Braucht eine Korrektur zusätzliche Aufnahmen, bleibt sie blockiert.
- Pausieren und Abbrechen sind im Datenmodell vorgesehen, die Bedienung dafür folgt in Phase 4.

---
# Testbericht Version 0.3.1 (Streifen gegen die iOS-Unschärfe)

Stand: 2026-12-22. **Auf dem echten iPhone von Lukas erfolgreich getestet**, dazu automatisierte Messungen am PC.

## Test auf dem iPhone (durchgeführt von Lukas)

iOS 27.2.1, veröffentlichte Version 0.3.1, App vom Home-Bildschirm gestartet.

| Test | Ergebnis |
|---|---|
| Schrift im oberen Bereich | scharf, nicht mehr verschwommen |
| Scrollen | verhält sich weiterhin normal |
| Kleine Titelleiste | erscheint wie vorgesehen, sobald der große Seitentitel nach oben verschwunden ist |
| Untere Menüleiste | unverändert, funktioniert einwandfrei |

## Messungen am PC

Chromium unter Windows (eingebetteter Browser). Die iOS-Bedingung wurde dafür künstlich erfüllt.

| Test | Umfang | Ergebnis |
|---|---|---|
| PC-Browser unverändert | 12 Fenstergrößen mit den echten Regeln: Streifen ist nicht vorhanden (`display: none`) | bestanden |
| Hochformat, iOS nachgestellt | 8 Größen, 10 Ansichten, obere Safe Area 0 und 59 px (160 Fälle): Streifen 11 px hoch, volle Breite, leer, `background-clip: text` | bestanden |
| Querformat, iOS nachgestellt | 4 Größen, 10 Ansichten, Safe Area 0 und 59 px (80 Fälle): kein Streifen | bestanden |
| Layout unverändert | alle 240 Fälle mit und ohne Streifen, wo möglich auch um 24 und 120 px gescrollt (458 Vergleiche): Position und Größe aller Elemente gleich, auch der unteren Menüleiste | bestanden |
| Nichts verdeckt, auch beim Scrollen | Startseite 402 x 812, um 24 px gescrollt, Streifen zur Kontrolle grell eingefärbt: nichts von ihm zu sehen | bestanden |
| Tippflächen | Tasten, die in den Streifen ragen, bleiben auch dort antippbar (geprüft, bevor der Streifen durchsichtig wurde; die Regel dafür ist unverändert) | bestanden |
| `tests/run-static.mjs` | im Browser mit nachgebildeten Node-Modulen | 172 bestanden, Syntaxprüfung ausgenommen |
| `tests/run-logic.mjs` | ebenso | 41 bestanden |

Nicht durchgeführt: iPad, `tests/run-browser.mjs` (Node.js und Playwright fehlen), Service Worker und Offline-Betrieb am PC (im
eingebetteten Browser ließ sich der Service Worker nicht registrieren). Nicht eigens festgehalten: Offline-Betrieb und Ablauf des Updates auf dem iPhone.

---
# Testbericht Version 0.3.0 (Phase 1b, Optik und mobile Bedienung)

Stand: 2026-12-22. Getestet unter Windows 10 in Chromium (eingebetteter Browser) und Google Chrome.
**Es gab keinen Test auf einem iPhone oder iPad und keinen Test in Safari.** Bildschirmgrößen und Safe Areas wurden nachgestellt.

## Durchgeführt

| Test | Umfang | Ergebnis |
|---|---|---|
| Spielbildschirm ohne Überlappung | 20 Größen (iPhone SE bis Pro Max als App und in Safari-Höhe, hoch und quer, iPad, PC) mit nachgestellten Safe Areas, je 1 und 2 Spieler und 6 Spielzustände: 240 Messungen | bestanden |
| Seiten ohne seitlichen Überlauf | 8 Seiten in 20 Größen; Unterseiten in den schmalen Größen nochmals mit abgeschalteter Animation | bestanden |
| Tab-Leiste | alle Beschriftungen vollständig, Spalten gleich breit, ab 320 px Breite | bestanden |
| Erscheinungsbild | vier Designs, sofortiger Wechsel, erneutes Laden, ungültiger Wert führt zu Green | bestanden |
| Ablauf im Spiel | Trefferart, Spielerwechsel mit Hervorhebung, Rückgängig über Spielerwechsel, Checkout-Hilfe | bestanden |
| `tests/run-logic.mjs` | im Browser mit nachgebildeten Node-Modulen ausgeführt | 41 bestanden |
| `tests/run-static.mjs` | ebenso (inkl. Kontrast ≥ 4,5:1 in allen vier Designs) | 172 bestanden, Syntaxprüfung ausgenommen |
| Service Worker | Google Chrome: Dateien im Cache, Offline-Betrieb „Bereit“ | bestanden |
| Offline-Start | Google Chrome bei gestopptem Server | bestanden |

## Nicht durchgeführt

- `tests/run-browser.mjs` wurde erweitert, aber **nicht ausgeführt** (Node.js und Playwright sind auf diesem PC nicht installiert).
- Safari/iOS, echte Safe Areas, Dynamic Island, Touch-Bedienung, Start vom Home-Bildschirm.
- Update von 0.2.0 auf 0.3.0 auf einem Gerät mit bereits installierter App.

## Einschränkungen

- Sehr niedrige Bildschirme (iPhone SE in Safari): Tasten 36 px hoch, Average und die Beschriftung „Letzte Aufnahme“ sind dort ausgeblendet. iPhone mini in Safari und SE als App: Tasten 40 px. Sonst im Hochformat mindestens 44 px.
- Der Startbildschirm der installierten App (kurz vor dem Laden) bleibt in jedem Design hell.
- Schnellwahl gilt weiterhin nur, solange die App geöffnet ist.

---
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
