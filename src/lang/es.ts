import type { Messages } from "./messages";

const es: Messages = {
  untitled: "Hoja de cálculo",
  sheetCount: (count) => (count === 1 ? "1 hoja" : `${count} hojas`),
  excel: "Excel",
  valuePlaceholder: "Valor",
  valueOrFormulaPlaceholder: "Valor o Fórmula (ej. 100 o SUM(B2:B11))",
  formatPlaceholder: "Formato (ej. $#,##0.00)",
  loading: "Cargando la hoja de cálculo...",
  noData: "No hay datos de hoja de cálculo disponibles",
  editData: "Editar datos de la hoja de cálculo",
  applyChanges: "Aplicar cambios",
  dataMustBeArray: "Los datos deben ser una matriz de hojas",
  loadFailed: (error) => `Error al cargar la hoja de cálculo: ${error}`,
  saveFailed: (error) => `Error al guardar la hoja de cálculo: ${error}`,
  fileChangedElsewhere:
    "Esta hoja de cálculo se modificó en otro lugar. Sus cambios en Edit Spreadsheet Data aún no se han aplicado; al aplicarlos se le preguntará si conservar esa modificación o reemplazarla.",
  saveConflict: "Su cambio no se guardó: esta hoja de cálculo se modificó en otro lugar después de abrirla.",
  useFileVersion: "Usar la versión guardada",
  overwriteWithMine: "Sobrescribir con mi cambio",
  cellEditorClosedByChange:
    "Esta hoja de cálculo se modificó en otro lugar, así que se cerró el editor de celdas. Haga clic de nuevo en la celda para editarla.",
  invalidJsonAlert: (error) => `Formato JSON no válido: ${error}`,
  unknownError: "Error desconocido",
  update: "Actualizar",
  stringType: "Texto",
  formulaType: "Fórmula",
  errorMeanings: {
    "#DIV/0!": "un número se divide entre cero o entre una celda vacía",
    "#N/A": "un valor no está disponible, a menudo una búsqueda sin coincidencia",
    "#VALUE!": "un valor tiene el tipo equivocado, como texto donde se necesita un número",
    "#REF!": "una referencia apunta a una celda que no existe, o hay celdas que se leen entre sí en bucle",
    "#NAME?": "un nombre de la fórmula no se reconoce: una función mal escrita o un nombre sin definir",
    "#NUM!": "un número está fuera de rango, o un cálculo no encontró respuesta",
    "#NULL!": "dos rangos que no se cruzan",
    "#SPILL!": "el resultado necesita más celdas libres: algo estorba",
    "#CALC!": "el cálculo no tiene resultado, como una matriz vacía",
    "#ERROR!": "no se pudo leer la fórmula",
  },
  errorFrom: (cell) => `Toma su error de ${cell}.`,
  selectionLabels: { count: "Recuento", sum: "Suma", average: "Promedio", min: "Mín.", max: "Máx.", errors: "Errores" },
  find: "Buscar en la hoja",
  findPosition: (current, total) => `${current} de ${total}`,
  findNoMatch: "Sin coincidencias",
  sortedNotice: (column, direction) =>
    `Ordenado por la columna ${column}, ${direction === "ascending" ? "ascendente" : "descendente"}. Solo la vista: los datos no cambian.`,
  showStoredOrder: "Orden guardado",
};

export default es;
