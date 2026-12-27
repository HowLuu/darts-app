/*
 * Checkout-Tabelle: Standardwege für Double Out. Reine Daten, von Lukas am 2026-12-22 geprüft.
 *
 * Reste 170 bis 60: Finish-Liste von https://www.dartn.de/finish-liste/ (abgerufen 2026-12-22),
 * abweichend 101, 104 und 107 mit drei Darts. Reste 59 bis 2 sind ergänzt.
 * BULL = 25, BULLSEYE = 50. Nicht checkbar mit drei Darts: 169, 168, 166, 165, 163, 162, 159.
 *
 * Aufbau eines Eintrags: [Rest, Weg]. Ein Weg gilt für drei Darts und auch für weniger, wenn die
 * verbleibenden Darts reichen. Weitere Wege kommen später als neue Listen mit eigenem Rang dazu.
 */

export const STANDARD_ROUTES = [
  [170, 'T20 T20 BULLSEYE'], [167, 'T20 T19 BULLSEYE'], [164, 'T20 T18 BULLSEYE'], [161, 'T20 T17 BULLSEYE'],
  [160, 'T20 T20 D20'], [158, 'T20 T20 D19'], [157, 'T20 T19 D20'], [156, 'T20 T20 D18'], [155, 'T20 T19 D19'],
  [154, 'T20 T18 D20'], [153, 'T20 T19 D18'], [152, 'T20 T20 D16'], [151, 'T20 T17 D20'], [150, 'T20 T18 D18'],
  [149, 'T20 T19 D16'], [148, 'T20 T16 D20'], [147, 'T19 T18 D18'], [146, 'T20 T18 D16'], [145, 'T20 T15 D20'],
  [144, 'T18 T18 D18'], [143, 'T20 T17 D16'], [142, 'T20 T14 D20'], [141, 'T17 T18 D18'], [140, 'T20 T20 D10'],
  [139, 'T19 T14 D20'], [138, 'T20 T18 D12'], [137, 'T19 T20 D10'], [136, 'T20 T20 D8'], [135, 'T17 T20 D12'],
  [134, 'T20 T14 D16'], [133, 'T20 T11 D20'], [132, 'T20 T12 D18'], [131, 'T20 T17 D10'], [130, 'T20 S20 BULLSEYE'],
  [129, 'T19 T12 D18'], [128, 'T18 T14 D16'], [127, 'T20 T17 D8'], [126, 'T19 S19 BULLSEYE'], [125, 'BULL T20 D20'],
  [124, 'T20 S14 BULLSEYE'], [123, 'T19 T10 D18'], [122, 'T18 T12 D16'], [121, 'T20 T7 D20'], [120, 'T20 S20 D20'],
  [119, 'T20 S19 D20'], [118, 'T20 S18 D20'], [117, 'T20 S17 D20'], [116, 'T20 S16 D20'], [115, 'T20 S15 D20'],
  [114, 'T20 S14 D20'], [113, 'T20 S13 D20'], [112, 'T20 S20 D16'], [111, 'T20 S19 D16'], [110, 'T20 S18 D16'],
  [109, 'T20 S17 D16'], [108, 'T20 S16 D16'], [107, 'T19 S18 D16'], [106, 'T20 S10 D18'], [105, 'T20 S13 D16'],
  [104, 'T18 S18 D16'], [103, 'T20 S3 D20'], [102, 'T20 S10 D16'], [101, 'T17 S10 D20'], [100, 'T20 D20'],
  [99, 'T20 S7 D16'], [98, 'T20 D19'], [97, 'T19 D20'], [96, 'T20 D18'], [95, 'T19 D19'],
  [94, 'T18 D20'], [93, 'T19 D18'], [92, 'T20 D16'], [91, 'T17 D20'], [90, 'T18 D18'],
  [89, 'T19 D16'], [88, 'T16 D20'], [87, 'T17 D18'], [86, 'T18 D16'], [85, 'T15 D20'],
  [84, 'T20 D12'], [83, 'T17 D16'], [82, 'T14 D20'], [81, 'T15 D18'], [80, 'T20 D10'],
  [79, 'T13 D20'], [78, 'T18 D12'], [77, 'T19 D10'], [76, 'T20 D8'], [75, 'T17 D12'],
  [74, 'T18 D10'], [73, 'T19 D8'], [72, 'T12 D18'], [71, 'T17 D10'], [70, 'T10 D20'],
  [69, 'T13 D15'], [68, 'T20 D4'], [67, 'T17 D8'], [66, 'T10 D18'], [65, 'BULL D20'],
  [64, 'T16 D8'], [63, 'T13 D12'], [62, 'T10 D16'], [61, 'BULL D18'], [60, 'S20 D20'],
  // ergänzt
  [59, 'S19 D20'], [58, 'S18 D20'], [57, 'S17 D20'], [56, 'S16 D20'], [55, 'S15 D20'],
  [54, 'S14 D20'], [53, 'S13 D20'], [52, 'S20 D16'], [51, 'S19 D16'], [50, 'S10 D20'],
  [49, 'S17 D16'], [48, 'S16 D16'], [47, 'S7 D20'], [46, 'S6 D20'], [45, 'S13 D16'],
  [44, 'S12 D16'], [43, 'S3 D20'], [42, 'S10 D16'], [41, 'S9 D16'], [40, 'D20'],
  [39, 'S7 D16'], [38, 'D19'], [37, 'S5 D16'], [36, 'D18'], [35, 'S3 D16'],
  [34, 'D17'], [33, 'S1 D16'], [32, 'D16'], [31, 'S15 D8'], [30, 'D15'],
  [29, 'S13 D8'], [28, 'D14'], [27, 'S11 D8'], [26, 'D13'], [25, 'S9 D8'],
  [24, 'D12'], [23, 'S7 D8'], [22, 'D11'], [21, 'S5 D8'], [20, 'D10'],
  [19, 'S3 D8'], [18, 'D9'], [17, 'S9 D4'], [16, 'D8'], [15, 'S7 D4'],
  [14, 'D7'], [13, 'S5 D4'], [12, 'D6'], [11, 'S3 D4'], [10, 'D5'],
  [9, 'S1 D4'], [8, 'D4'], [7, 'S3 D2'], [6, 'D3'], [5, 'S1 D2'],
  [4, 'D2'], [3, 'S1 D1'], [2, 'D1'],
];

/**
 * Bevorzugte Wege: haben Vorrang vor dem Standardweg desselben Rests, sobald die Darts reichen (Lukas, 2026-12-27).
 * 119: T19 lässt 62, auch S19 lässt mit 100 noch ein Finish. 74: T14 lässt 32, also D16.
 */
export const PREFERRED_ROUTES = [[119, 'T19 T10 D16'], [74, 'T14 D16']];

/** Setup statt des ersten Felds aus der Tabelle. 125: Bull ist nur mit drei Darts sinnvoll. */
export const SETUP_FIELDS = [[125, 'T20']];

/** Eigene Wege, wenn genau so viele Darts übrig sind: { Darts übrig: [[Rest, Weg], …] }. */
export const SPECIAL_ROUTES = {
  2: [[110, 'T20 BULLSEYE'], [107, 'T19 BULLSEYE'], [104, 'T18 BULLSEYE'], [101, 'T17 BULLSEYE']],
  1: [[50, 'BULLSEYE']],
};
