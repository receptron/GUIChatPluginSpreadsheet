// Whether the person may edit a cell in the View, by Excel's rule: on a protected sheet every cell is
// locked unless an unlocked range holds it; on an unprotected sheet every cell may be edited. Pure.

import type { RuleArea } from "./conditionalFormat";
import type { SheetProtection } from "./sheetProtection";

const holds = (area: RuleArea, row: number, col: number): boolean => row >= area.top && row <= area.bottom && col >= area.left && col <= area.right;

/** Whether the cell at 0-based `row`, `col` may be edited under `protection` (null: the sheet is not protected). */
export const mayEditCell = (protection: SheetProtection | null, row: number, col: number): boolean =>
  protection === null || protection.unlocked.some((area) => holds(area, row, col));
