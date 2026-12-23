/*
 * Alle sichtbaren Texte der App (Deutsch) an einer Stelle.
 * Etablierte englische Darts-Begriffe (Average, Checkout, Leg, Bust, First 9 Average) bleiben bewusst erhalten.
 * Ab Phase 5 kommen hier auch die Info-Texte zu Fachbegriffen hinzu.
 */
export const T = {
  app: {
    name: 'Darts',
    tagline: 'Dein Dartszähler und Trainingstagebuch.',
  },

  nav: {
    label: 'Hauptnavigation',
    skip: 'Zum Inhalt springen',
    start: 'Start',
    spielen: 'Spielen',
    training: 'Training',
    statistik: 'Statistik',
    einstellungen: 'Einstellungen',
  },

  phase: {
    // Zuordnung entspricht dem Phasenplan im Konzept (Abschnitt 15)
    spiellogik: 'Ab Phase 2',
    spielbildschirm: 'Ab Phase 3',
    speicherung: 'Ab Phase 4',
    statistik: 'Ab Phase 5',
    backup: 'Ab Phase 6',
    spaeter: 'Nach Version 1.0',
  },

  start: {
    title: 'Start',
    heroTitle: 'Bereit für ein Spiel?',
    heroText: '301 oder 501 · Double Out',
    newGame: 'Neues Spiel',
    pausedTitle: 'Fortsetzen',
    pausedEmpty: 'Keine pausierten Spiele',
    pausedText: 'Pausierte Spiele erscheinen hier und lassen sich genau dort fortsetzen, wo du aufgehört hast.',
    recentTitle: 'Letzte Spiele',
    recentEmpty: 'Noch keine Spiele',
    recentText: 'Sobald Spiele gespeichert werden, siehst du hier deine letzten Ergebnisse.',
  },

  spielen: {
    title: 'Neues Spiel',
    navTitle: 'Spielen',
    startValue: 'Startwert',
    rules: 'Immer Straight In und Double Out',
    format: 'Format',
    bestOf: 'Best of',
    bestOfHint: 'Das Match endet, sobald ein Spieler die Mehrheit der Legs hat.',
    legCount: 'Leg-Anzahl',
    legCountHint: 'Alle Legs werden gespielt. Gleichstand ist ein Unentschieden.',
    legCountHintSolo: 'Alle Legs werden gespielt.',
    oneLeg: '{n} Leg',
    manyLegs: '{n} Legs',
    players: 'Spieler',
    solo: 'Solo',
    two: '2 Spieler',
    first: 'Erster Anwurf',
    random: 'Zufall',
    startButton: 'Spiel starten',
    previewNote: 'Der Spielbildschirm ist noch eine Vorschau und zählt nur ein Leg. Es wird noch nichts gespeichert.',
  },

  game: {
    title: 'Spielbildschirm',
    quit: 'Beenden',
    restart: 'Neu',
    preview: 'Vorschau',
    legsShort: 'Legs',
    dartsShort: 'Darts',
    lastTurn: 'Letzte Aufnahme',
    lastNone: 'noch keine',
    bust: 'Bust',
    checkout: 'Checkout',
    checkoutNone: 'mit den restlichen Darts nicht möglich',
    dart: 'Dart',
    turnSum: 'Aufnahme',
    single: 'Single',
    double: 'Double',
    triple: 'Triple',
    multLabel: 'Trefferart für den nächsten Dart',
    bull: 'Bull',
    bullseye: 'Bullseye',
    miss: 'Miss',
    undo: 'Rückgängig',
    undoLabel: 'Rückgängig: letzten Dart entfernen',
    hello: 'Vorschau bis Phase 3. {name} beginnt.',
    next: '{name} ist dran.',
    bustMsg: 'Bust! Die Aufnahme zählt 0 Punkte. {name} ist dran.',
    winMsg: 'Leg gewonnen mit {dart}!',
    undoDart: 'Letzter Dart entfernt.',
    undoReopen: 'Aufnahme von {name} wieder geöffnet – letzter Dart entfernt.',
    undoNone: 'Noch nichts zum Rückgängigmachen.',
  },

  training: {
    title: 'Training',
    emptyTitle: 'Kommt nach Version 1.0',
    emptyText: 'Übungen mit klarem Zweck und steigender Schwierigkeit. Jeder Dart wird schon jetzt mit Zielfeld vorbereitet.',
  },

  statistik: {
    title: 'Statistik',
    emptyTitle: 'Noch keine Daten',
    emptyText: 'Sobald Spiele gespeichert sind, siehst du hier deine Kennzahlen und die Verteilung aller geworfenen Darts.',
    willShowTitle: 'Das erwartet dich',
    willShow: [
      'Average und First 9 Average',
      'Checkout-Quote',
      'Trefferverteilung nach Segment, Single, Double und Triple',
      'Score-Kategorien von 40–59 bis 180',
      'Höchster Score, bestes Checkout und Spielhistorie',
    ],
  },

  einstellungen: {
    title: 'Einstellungen',
    gameTitle: 'Spiel',
    quickPicks: 'Schnellwahl-Tasten',
    lookTitle: 'Darstellung',
    theme: 'Erscheinungsbild',
    appTitle: 'App',
    version: 'Version',
    stage: 'Entwicklungsstand',
    concept: 'Konzept',
    deviceTitle: 'Dieses Gerät',
    online: 'Verbindung',
    online_yes: 'Online',
    online_no: 'Offline',
    installed: 'Als App installiert',
    installed_yes: 'Ja',
    installed_no: 'Nein, im Browser',
    offline: 'Offline-Betrieb',
    offline_ready: 'Bereit',
    offline_unsupported: 'Nicht unterstützt',
    offline_insecure: 'Nur über HTTPS oder localhost',
    offline_pending: 'Wird vorbereitet …',
    offline_error: 'Fehler beim Einrichten',
    updateTitle: 'Aktualisierung',
    updateCheck: 'Nach Update suchen',
    updateChecking: 'Suche …',
    updateNone: 'Du hast die neueste Version.',
    updateFound: 'Neue Version bereit.',
    updateApply: 'Jetzt aktualisieren',
    soonTitle: 'Folgt in späteren Phasen',
    soon: [
      ['Spielerprofile', 'speicherung'],
      ['Backup exportieren', 'speicherung'],
      ['Backup importieren und Erinnerung', 'backup'],
      ['Info-Texte zu Fachbegriffen', 'statistik'],
    ],
    devTitle: 'Entwicklung',
    designPreview: 'Design-Vorschau',
    designPreviewHint: 'Farben, Schrift und Bausteine der App',
  },

  schnellwahl: {
    title: 'Schnellwahl',
    back: 'Einstellungen',
    intro: 'Lege fest, welche vier Treffer im Spiel als Schnelltasten erscheinen. „Miss“ bleibt immer an fünfter Stelle.',
    keysTitle: 'Deine Tasten',
    key: 'Taste',
    fixed: 'fest',
    pickFor: 'Neuer Treffer für Taste {n}:',
    bull: 'Bull (25)',
    bullseye: 'Bullseye (50)',
    reset: 'Standard wiederherstellen',
    note: 'Gilt für alle Spieler. Dauerhaft gespeichert wird die Auswahl ab Phase 4; bis dahin gilt sie, solange die App geöffnet ist.',
  },

  erscheinungsbild: {
    title: 'Erscheinungsbild',
    back: 'Einstellungen',
    intro: 'Tippe auf ein Design. Es gilt sofort in der ganzen App.',
    choose: 'Design',
    names: { green: 'Green', dark: 'Dark', blue: 'Blue', red: 'Red' },
    hints: { green: 'Standard', dark: 'Dunkel', blue: 'Hell, Blau', red: 'Hell, Rot' },
    note: 'Die Auswahl bleibt auf diesem Gerät gespeichert. Orange steht in jedem Design für die Checkout-Hilfe.',
    reset: 'Standard (Green) wiederherstellen',
  },

  design: {
    title: 'Design-Vorschau',
    subtitle: 'Das Design-System im iOS-Stil, in den Farben des gewählten Erscheinungsbilds.',
    back: 'Einstellungen',
    colors: 'Farben',
    typography: 'Schrift',
    buttons: 'Buttons',
    controls: 'Umschalter und Badges',
    cards: 'Karten und Leerzustand',
    sampleCard: 'Beispielkarte',
    sampleText: 'So sehen Inhalte in einer Karte aus. Text bleibt gut lesbar, Flächen bleiben ruhig.',
  },

  notFound: {
    title: 'Seite nicht gefunden',
    text: 'Diese Seite gibt es nicht.',
    home: 'Zur Startseite',
  },

  error: {
    title: 'Etwas ist schiefgelaufen',
    text: 'Die Seite konnte nicht geladen werden. Lade die App neu. Deine Daten sind davon nicht betroffen.',
    reload: 'Neu laden',
  },

  update: {
    available: 'Eine neue Version der App ist bereit.',
    apply: 'Aktualisieren',
  },
};

/** Ersetzt Platzhalter wie {name} in einem Text. */
export function fill(text, values) {
  return String(text).replace(/\{(\w+)\}/g, (m, key) => (key in values ? String(values[key]) : m));
}
