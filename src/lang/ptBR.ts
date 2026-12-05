import type { Messages } from "./messages";

const ptBR: Messages = {
  untitled: "Planilha",
  sheetCount: (count) => (count === 1 ? "1 aba" : `${count} abas`),
  excel: "Excel",
  valuePlaceholder: "Valor",
  valueOrFormulaPlaceholder: "Valor ou Fórmula (ex.: 100 ou SUM(B2:B11))",
  formatPlaceholder: "Formato (ex.: $#,##0.00)",
  loading: "Carregando planilha...",
  noData: "Nenhum dado de planilha disponível",
  editData: "Editar dados da planilha",
  applyChanges: "Aplicar alterações",
  dataMustBeArray: "Os dados devem ser uma matriz de planilhas",
  loadFailed: (error) => `Falha ao carregar a planilha: ${error}`,
  saveFailed: (error) => `Falha ao salvar a planilha: ${error}`,
  fileChangedElsewhere:
    "Esta planilha foi alterada em outro lugar. Suas edições em Edit Spreadsheet Data ainda não foram aplicadas; ao aplicá-las, você escolherá manter essa alteração ou substituí-la.",
  saveConflict: "Sua edição não foi salva: esta planilha foi alterada em outro lugar depois de aberta.",
  useFileVersion: "Usar a versão salva",
  overwriteWithMine: "Substituir pela minha edição",
  cellEditorClosedByChange: "Esta planilha foi alterada em outro lugar, então o editor de células foi fechado. Clique na célula novamente para editá-la.",
  invalidJsonAlert: (error) => `Formato JSON inválido: ${error}`,
  unknownError: "Erro desconhecido",
  update: "Atualizar",
  stringType: "Texto",
  formulaType: "Fórmula",
  errorMeanings: {
    "#DIV/0!": "um número é dividido por zero ou por uma célula vazia",
    "#N/A": "um valor não está disponível, muitas vezes uma busca sem correspondência",
    "#VALUE!": "um valor tem o tipo errado, como texto onde é preciso um número",
    "#REF!": "uma referência aponta para uma célula que não existe, ou células leem umas às outras em ciclo",
    "#NAME?": "um nome na fórmula não é reconhecido: uma função escrita errado ou um nome não definido",
    "#NUM!": "um número está fora do intervalo, ou um cálculo não encontrou resposta",
    "#NULL!": "dois intervalos que não se cruzam",
    "#SPILL!": "o resultado precisa de mais células livres: algo está no caminho",
    "#CALC!": "o cálculo não tem resultado, como uma matriz vazia",
    "#ERROR!": "não foi possível ler a fórmula",
  },
  errorFrom: (cell) => `Recebe o erro de ${cell}.`,
  selectionLabels: { count: "Contagem", sum: "Soma", average: "Média", min: "Mín.", max: "Máx.", errors: "Erros" },
};

export default ptBR;
