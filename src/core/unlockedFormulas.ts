// Excel's "unlocked cells containing formulas": on a protected sheet, a formula cell inside a range left
// unlocked, which the person can type over though the sheet is meant to keep its formulas. A sheet that
// is not protected locks nothing, so there is nothing to flag. Pure.

import type { RuleArea } from "./conditionalFormat";
import type { GridCell } from "./formulaPattern";

const inArea = (area: RuleArea, { row, col }: GridCell): boolean => row >= area.top && row <= area.bottom && col >= area.left && col <= area.right;

/** The formula cells inside an unlocked area; none when `unlocked` is null (the sheet is not protected). */
export const unlockedFormulaCells = (formulaCells: readonly GridCell[], unlocked: readonly RuleArea[] | null): GridCell[] =>
  unlocked === null ? [] : formulaCells.filter((cell) => unlocked.some((area) => inArea(area, cell)));
