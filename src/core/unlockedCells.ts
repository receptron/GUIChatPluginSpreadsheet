// The cells a protected sheet's unlocked ranges hold, one by one, for the Excel download, which marks
// each such cell unlocked in its own cell format. Overlapping ranges give a cell once. At most `cap`
// cells are listed, so a range as large as a whole sheet cannot stall the download. Pure.

import type { RuleArea } from "./conditionalFormat";
import type { SheetProtection } from "./sheetProtection";

/** The unlocked cells the Excel download writes per sheet at most. */
export const MAX_UNLOCKED_CELLS = 100_000;

interface CellPlace {
  row: number;
  col: number;
}

export interface UnlockedCells {
  cells: CellPlace[];
  /** Whether some unlocked cell was past the cap and is left out. */
  cut: boolean;
}

function* cellsIn(area: RuleArea): Generator<CellPlace> {
  for (let row = area.top; row <= area.bottom; row++) for (let col = area.left; col <= area.right; col++) yield { row, col };
}

function* everyCell(areas: readonly RuleArea[]): Generator<CellPlace> {
  for (const area of areas) yield* cellsIn(area);
}

/** Each cell `protection` unlocks, in the order its ranges give them, up to `cap`. */
export function unlockedCells(protection: SheetProtection, cap = MAX_UNLOCKED_CELLS): UnlockedCells {
  const listed = new Map<string, CellPlace>();
  for (const cell of everyCell(protection.unlocked)) {
    const key = `${cell.row},${cell.col}`;
    if (listed.has(key)) continue;
    if (listed.size >= cap) return { cells: [...listed.values()], cut: true };
    listed.set(key, cell);
  }
  return { cells: [...listed.values()], cut: false };
}
