import type { Messages } from "./messages";

const ko: Messages = {
  untitled: "스프레드시트",
  sheetCount: (count) => `${count}개 시트`,
  excel: "Excel",
  valuePlaceholder: "값",
  valueOrFormulaPlaceholder: "값 또는 수식 (예: 100 또는 SUM(B2:B11))",
  formatPlaceholder: "형식 (예: $#,##0.00)",
  loading: "스프레드시트를 불러오는 중...",
  noData: "사용 가능한 스프레드시트 데이터가 없습니다",
  editData: "스프레드시트 데이터 편집",
  applyChanges: "변경 사항 적용",
  dataMustBeArray: "데이터는 시트 배열이어야 합니다",
  loadFailed: (error) => `스프레드시트 불러오기 실패: ${error}`,
  saveFailed: (error) => `스프레드시트 저장 실패: ${error}`,
  fileChangedElsewhere:
    "이 스프레드시트가 다른 곳에서 변경되었습니다. Edit Spreadsheet Data의 편집은 아직 적용되지 않았으며, 적용하면 그 변경을 유지할지 덮어쓸지 묻습니다.",
  saveConflict: "편집이 저장되지 않았습니다. 연 뒤에 이 스프레드시트가 다른 곳에서 변경되었습니다.",
  useFileVersion: "저장된 내용 사용",
  overwriteWithMine: "내 편집으로 덮어쓰기",
  cellEditorClosedByChange: "이 스프레드시트가 다른 곳에서 변경되어 셀 편집기를 닫았습니다. 다시 셀을 클릭하여 편집하세요.",
  invalidJsonAlert: (error) => `잘못된 JSON 형식: ${error}`,
  unknownError: "알 수 없는 오류",
  update: "업데이트",
  stringType: "문자열",
  formulaType: "수식",
  errorMeanings: {
    "#DIV/0!": "숫자를 0이나 빈 셀로 나누고 있습니다",
    "#N/A": "값을 사용할 수 없습니다. 찾기에서 일치하는 항목이 없을 때 자주 생깁니다",
    "#VALUE!": "값의 종류가 맞지 않습니다. 숫자가 필요한 곳에 텍스트가 있는 경우 등",
    "#REF!": "존재하지 않는 셀을 참조하거나, 셀끼리 순환하며 서로 참조합니다",
    "#NAME?": "수식의 이름을 알 수 없습니다. 함수 이름의 철자 오류이거나 정의되지 않은 이름입니다",
    "#NUM!": "숫자가 범위를 벗어났거나, 계산에서 답을 찾지 못했습니다",
    "#NULL!": "서로 겹치지 않는 두 범위입니다",
    "#SPILL!": "결과를 쓸 빈 셀이 부족합니다. 무언가가 막고 있습니다",
    "#CALC!": "계산 결과가 없습니다. 빈 배열 등",
    "#ERROR!": "수식을 읽을 수 없습니다",
  },
  errorFrom: (cell) => `${cell}에서 오류를 받아 옵니다.`,
  selectionLabels: { count: "개수", sum: "합계", average: "평균", min: "최소", max: "최대", errors: "오류" },
};

export default ko;
