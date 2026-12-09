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

/** The cells drawn: how many rows and columns (editableCell.ts's GridSize). */
interface DrawnGrid {
  rows: number;
  cols: number;
}

const STEPS: Readonly<Record<string, CellPosition>> = {
  ArrowUp: { row: -1, col: 0 },
  ArrowDown: { row: 1, col: 0 },
  ArrowLeft: { row: 0, col: -1 },
  ArrowRight: { row: 0, col: 1 },
};

const isOnGrid = ({ row, col }: CellPosition, grid: DrawnGrid): boolean =>
  Number.isInteger(row) && Number.isInteger(col) && row >= 0 && row < grid.rows && col >= 0 && col < grid.cols;

/** How many steps of `step` from `from` stay on the grid. */
function stepsLeft(from: CellPosition, step: CellPosition, grid: DrawnGrid): number {
  if (step.row !== 0) return step.row < 0 ? from.row : grid.rows - 1 - from.row;
  return step.col < 0 ? from.col : grid.cols - 1 - from.col;
}

/** Where an arrow key takes the cell editor from `from`: the next cell that way the table shows, skipping the rows and columns
 *  `isHidden` names, as Excel and Google Sheets do. Up or left with none shown stays on `from`; down or right with none, nowhere. */
export function nextShownCell(key: string, from: CellPosition, grid: DrawnGrid, isHidden: (cell: CellPosition) => boolean): CellPosition | null {
  const step = STEPS[key];
  if (step === undefined) return null;
  if (!isOnGrid(from, grid)) {
    const next = getArrowKeyOffset(key, from.row, from.col);
    return next !== null && isOnGrid(next, grid) ? next : null;
  }
  const ahead = Array.from({ length: stepsLeft(from, step, grid) }, (_, index) => ({
    row: from.row + step.row * (index + 1),
    col: from.col + step.col * (index + 1),
  }));
  const shown = ahead.find((cell) => !isHidden(cell));
  if (shown !== undefined) return shown;
  return step.row < 0 || step.col < 0 ? from : null;
}
