import type { Messages } from "./messages";

const fr: Messages = {
  untitled: "Tableur",
  sheetCount: (count) => (count === 1 ? "1 feuille" : `${count} feuilles`),
  excel: "Excel",
  valuePlaceholder: "Valeur",
  valueOrFormulaPlaceholder: "Valeur ou formule (ex. 100 ou SUM(B2:B11))",
  formatPlaceholder: "Format (ex. $#,##0.00)",
  loading: "Chargement du tableur...",
  noData: "Aucune donnée de tableur disponible",
  editData: "Modifier les données du tableur",
  applyChanges: "Appliquer les modifications",
  dataMustBeArray: "Les données doivent être un tableau de feuilles",
  loadFailed: (error) => `Échec du chargement du tableur : ${error}`,
  saveFailed: (error) => `Échec de l'enregistrement du tableur : ${error}`,
  fileChangedElsewhere:
    "Ce tableur a été modifié ailleurs. Vos modifications dans Edit Spreadsheet Data ne sont pas encore appliquées ; en les appliquant, vous choisirez de garder cette modification ou de la remplacer.",
  saveConflict: "Votre modification n’a pas été enregistrée : ce tableur a été modifié ailleurs après son ouverture.",
  useFileVersion: "Utiliser la version enregistrée",
  overwriteWithMine: "Remplacer par ma modification",
  cellEditorClosedByChange: "Ce tableur a été modifié ailleurs, l’éditeur de cellule a donc été fermé. Cliquez à nouveau sur la cellule pour la modifier.",
  invalidJsonAlert: (error) => `Format JSON non valide : ${error}`,
  unknownError: "Erreur inconnue",
  update: "Mettre à jour",
  stringType: "Texte",
  formulaType: "Formule",
  errorMeanings: {
    "#DIV/0!": "un nombre est divisé par zéro ou par une cellule vide",
    "#N/A": "une valeur n'est pas disponible, souvent une recherche sans correspondance",
    "#VALUE!": "une valeur n'a pas le bon type, par exemple du texte là où un nombre est attendu",
    "#REF!": "une référence désigne une cellule qui n'existe pas, ou des cellules se lisent mutuellement en boucle",
    "#NAME?": "un nom de la formule n'est pas reconnu : une fonction mal orthographiée ou un nom non défini",
    "#NUM!": "un nombre est hors limites, ou un calcul n'a pas trouvé de réponse",
    "#NULL!": "deux plages qui ne se croisent pas",
    "#SPILL!": "le résultat a besoin de plus de cellules libres : quelque chose gêne",
    "#CALC!": "le calcul n'a pas de résultat, par exemple un tableau vide",
    "#ERROR!": "la formule n'a pas pu être lue",
  },
  errorFrom: (cell) => `Reprend l'erreur de ${cell}.`,
  selectionLabels: { count: "Nombre", sum: "Somme", average: "Moyenne", min: "Min", max: "Max", errors: "Erreurs" },
};

export default fr;
