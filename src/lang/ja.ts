import type { Messages } from "./messages";

const ja: Messages = {
  untitled: "スプレッドシート",
  sheetCount: (count) => `${count} シート`,
  excel: "Excel",
  valuePlaceholder: "値",
  valueOrFormulaPlaceholder: "値または数式（例: 100, SUM(B2:B11)）",
  formatPlaceholder: "書式（例: $#,##0.00）",
  loading: "スプレッドシート読み込み中...",
  noData: "スプレッドシートのデータがありません",
  editData: "スプレッドシートデータを編集",
  applyChanges: "変更を適用",
  dataMustBeArray: "データはシートの配列である必要があります",
  loadFailed: (error) => `スプレッドシートの読み込みに失敗: ${error}`,
  saveFailed: (error) => `スプレッドシートの保存に失敗: ${error}`,
  fileChangedElsewhere:
    "この表はほかの場所で書き換えられました。Edit Spreadsheet Data の編集はまだ適用されていません。適用すると、その書き換えを残すか上書きするかを確かめます。",
  saveConflict: "編集は保存されていません。開いたあとに、この表がほかの場所で書き換えられました。",
  useFileVersion: "保存されている内容を使う",
  overwriteWithMine: "自分の編集で上書きする",
  cellEditorClosedByChange: "この表はほかの場所で書き換えられたので、セルの編集欄を閉じました。もう一度セルをクリックして編集してください。",
  invalidJsonAlert: (error) => `不正な JSON 形式です: ${error}`,
  unknownError: "不明なエラー",
  update: "更新",
  stringType: "文字列",
  formulaType: "数式",
  errorMeanings: {
    "#DIV/0!": "数をゼロか空のセルで割っています",
    "#N/A": "値がありません。検索で一致するものが見つからなかったときによく起きます",
    "#VALUE!": "値の種類が違います。数が必要なところに文字列があるなど",
    "#REF!": "存在しないセルを参照しているか、セル同士が循環して参照し合っています",
    "#NAME?": "数式の中の名前が分かりません。関数名の綴り違いか、定義されていない名前です",
    "#NUM!": "数が範囲外か、計算で答えが見つかりませんでした",
    "#NULL!": "交わらない二つの範囲です",
    "#SPILL!": "結果を書くセルが足りません。何かが邪魔をしています",
    "#CALC!": "計算の結果がありません。空の配列など",
    "#ERROR!": "数式を読み取れませんでした",
  },
  errorFrom: (cell) => `${cell} からエラーを受け取っています。`,
  selectionLabels: { count: "データの個数", sum: "合計", average: "平均", min: "最小", max: "最大", errors: "エラー" },
};

export default ja;
