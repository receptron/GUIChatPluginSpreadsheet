import type { Messages } from "./messages";

const de: Messages = {
  untitled: "Tabelle",
  sheetCount: (count) => (count === 1 ? "1 Blatt" : `${count} Blätter`),
  excel: "Excel",
  valuePlaceholder: "Wert",
  valueOrFormulaPlaceholder: "Wert oder Formel (z. B. 100 oder SUM(B2:B11))",
  formatPlaceholder: "Format (z. B. $#,##0.00)",
  loading: "Tabelle wird geladen...",
  noData: "Keine Tabellendaten verfügbar",
  editData: "Tabellendaten bearbeiten",
  applyChanges: "Änderungen übernehmen",
  dataMustBeArray: "Daten müssen ein Array von Blättern sein",
  loadFailed: (error) => `Laden der Tabelle fehlgeschlagen: ${error}`,
  saveFailed: (error) => `Speichern der Tabelle fehlgeschlagen: ${error}`,
  fileChangedElsewhere:
    "Diese Tabelle wurde an anderer Stelle geändert. Ihre Änderungen unter Edit Spreadsheet Data sind noch nicht übernommen; beim Übernehmen werden Sie gefragt, ob diese Änderung bleiben oder ersetzt werden soll.",
  saveConflict: "Ihre Änderung wurde nicht gespeichert: Diese Tabelle wurde nach dem Öffnen an anderer Stelle geändert.",
  useFileVersion: "Gespeicherte Fassung verwenden",
  overwriteWithMine: "Mit meiner Änderung überschreiben",
  cellEditorClosedByChange:
    "Diese Tabelle wurde an anderer Stelle geändert, daher wurde der Zelleditor geschlossen. Klicken Sie erneut auf die Zelle, um sie zu bearbeiten.",
  invalidJsonAlert: (error) => `Ungültiges JSON-Format: ${error}`,
  unknownError: "Unbekannter Fehler",
  update: "Aktualisieren",
  stringType: "Zeichenkette",
  formulaType: "Formel",
  errorMeanings: {
    "#DIV/0!": "eine Zahl wird durch null oder eine leere Zelle geteilt",
    "#N/A": "ein Wert ist nicht verfügbar, oft eine Suche ohne Treffer",
    "#VALUE!": "ein Wert hat den falschen Typ, etwa Text, wo eine Zahl nötig ist",
    "#REF!": "ein Bezug zeigt auf eine Zelle, die es nicht gibt, oder Zellen lesen einander im Kreis",
    "#NAME?": "ein Name in der Formel ist unbekannt: eine falsch geschriebene Funktion oder ein nicht definierter Name",
    "#NUM!": "eine Zahl liegt außerhalb des Bereichs, oder eine Berechnung fand kein Ergebnis",
    "#NULL!": "zwei Bereiche, die sich nicht überschneiden",
    "#SPILL!": "das Ergebnis braucht mehr freie Zellen: etwas ist im Weg",
    "#CALC!": "die Berechnung hat kein Ergebnis, etwa ein leeres Array",
    "#ERROR!": "die Formel konnte nicht gelesen werden",
  },
  errorFrom: (cell) => `Übernimmt den Fehler von ${cell}.`,
  selectionLabels: { count: "Anzahl", sum: "Summe", average: "Mittelwert", min: "Min", max: "Max", errors: "Fehler" },
  find: "In Tabelle suchen",
  findPosition: (current, total) => `${current} von ${total}`,
  findNoMatch: "Keine Treffer",
  sortedNotice: (column, direction) =>
    `Nach Spalte ${column} ${direction === "ascending" ? "aufsteigend" : "absteigend"} sortiert. Nur die Ansicht: Die Daten bleiben unverändert.`,
  showStoredOrder: "Gespeicherte Reihenfolge",
};

export default de;
