// Pure helpers behind the spreadsheet mini-editor's arrow-key
// navigation. Lifted out of View.vue so each rule can be unit-tested
// without spinning up Vue or a DOM.

export interface CellPosition {
  row: number;
  col: number;
}

export function getArrowKeyOffset(key: string, row: number, col: number): CellPosition | null {
  switch (key) {
    case "ArrowUp":
      return { row: Math.max(0, row - 1), col };
    case "ArrowDown":
      return { row: row + 1, col };
    case "ArrowLeft":
      return { row, col: Math.max(0, col - 1) };
    case "ArrowRight":
      return { row, col: col + 1 };
    default:
      return null;
  }
}
