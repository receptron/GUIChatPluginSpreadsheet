// The cells a protected sheet's unlocked ranges hold, one by one, for the Excel download, which marks
// each such cell unlocked in its own cell format. Overlapping ranges give a cell once. At most `cap`
// cells are listed, and at most `SCANS_PER_LISTED` times as many are looked at, so neither a range as
// large as a whole sheet nor ranges repeating one another can stall the download. Pure.

import type { RuleArea } from "./conditionalFormat";
import type { SheetProtection } from "./sheetProtection";

/** The unlocked cells the Excel download writes per sheet at most. */
export const MAX_UNLOCKED_CELLS = 100_000;
/** How many cells are looked at, repeats included, per cell that may be listed. */
const SCANS_PER_LISTED = 10;

interface CellPlace {
  row: number;
  col: number;
}

export interface UnlockedCells {
  cells: CellPlace[];
  /** Whether some unlocked cell was past the cap and is left out, or the look ran out before every range was read. */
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
  const looks = { left: cap * SCANS_PER_LISTED };
  for (const cell of everyCell(protection.unlocked)) {
    if (looks.left <= 0) return { cells: [...listed.values()], cut: true };
    looks.left -= 1;
    const key = `${cell.row},${cell.col}`;
    if (listed.has(key)) continue;
    if (listed.size >= cap) return { cells: [...listed.values()], cut: true };
    listed.set(key, cell);
  }
  return { cells: [...listed.values()], cut: false };
}
