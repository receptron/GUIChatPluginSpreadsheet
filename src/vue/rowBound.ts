// What keeps a row at its stored height whatever its cells hold. A table cell grows to its content and `overflow:hidden`
// on it does not cap that, so wrapped text, a line break, vertical text or a thick border would draw the row taller than
// Excel does. Each cell's content goes into a block no taller than the room the row leaves it: what the row leaves
// inside its padding (rowInnerPx in rowFit.ts) less what the cell's top and bottom lines take. Pure.

import type { BorderLine, BorderSide, CellBorder, CellStyle } from "../core/cellStyle";
import { CELL, tagAttributes } from "./cellTags";
import { textRun } from "./turnedCells";
import { CELL_BORDER_PX, rowInnerPx } from "./rowFit";

/** The width each border line is drawn at (cellStyleCss.ts). */
export const BORDER_WIDTH_PX: Readonly<Record<BorderLine, number>> = { thin: 1, medium: 2, thick: 3, double: 3 };

/** The class of the block holding a cell's content in a row at a stored height; viewClasses.ts bounds it. */
export const ROW_BOUND_CLASS = "ss-row-bound";

/** What a cell's top and bottom borders take: its own lines, the grid's bottom line (`gridBottomPx`, none in the last row) where it sets none. */
export function cellBorderYPx(border: CellBorder = {}, gridBottomPx = CELL_BORDER_PX): number {
  const top = border.top === undefined ? 0 : BORDER_WIDTH_PX[border.top];
  const bottom = border.bottom === undefined ? gridBottomPx : BORDER_WIDTH_PX[border.bottom];
  return top + bottom;
}

const HEIGHT_SIDES: readonly BorderSide[] = ["top", "bottom"];

/** The declarations telling a cell's bounded block what its own top and bottom lines take (viewClasses.ts reads the grid's in their place). */
export const borderEdgeDeclarations = (border: CellBorder = {}): string[] =>
  HEIGHT_SIDES.flatMap((side) => {
    const line = border[side];
    return line === undefined ? [] : [`--ss-cell-border-${side}:${BORDER_WIDTH_PX[line]}px`];
  });

/** The height a cell's content keeps to in a row of `heightPx`, given its borders take `borderYPx`; never below nothing. */
export function cellRoomPx(heightPx: number, borderYPx: number): number {
  return Math.max(0, rowInnerPx(heightPx) - borderYPx);
}

type VerticalAlignment = NonNullable<CellStyle["valign"]>;

/** Which end of a cell's cut content stays in view for each vertical alignment, along an axis that runs down the cell:
 *  bottom-aligned text keeps its last lines, as in Excel. */
const KEPT_EDGE: Readonly<Record<VerticalAlignment, string>> = { top: "start", middle: "center", bottom: "end" };

/** The same along text that runs up the cell, whose start is at the bottom. */
const KEPT_EDGE_UP: Readonly<Record<VerticalAlignment, string>> = { top: "end", middle: "center", bottom: "start" };

/** The declaration telling a cell's bounded block which end to keep (viewClasses.ts); none without an alignment of its own.
 *  Vertical text (`rotate`) is cut along its lines, which a writing mode runs down or up the cell, so its end is kept there. */
export function keptEdgeDeclarations(valign: CellStyle["valign"], rotate?: number): string[] {
  if (valign === undefined) return [];
  const run = textRun(rotate);
  if (run === undefined) return [`--ss-cell-cut:${KEPT_EDGE[valign]}`];
  return [`--ss-cell-cut-along:${(run === "up" ? KEPT_EDGE_UP : KEPT_EDGE)[valign]}`];
}

/** Whether a cell's content is bounded by its row: not a SPARKLINE chart, which fits its row itself (viewClasses.ts),
 *  nor a cell merged down over rows, whose room is theirs together; and only when it holds something. */
function isBounded(attributes: string, content: string): boolean {
  const read = tagAttributes(attributes);
  return content !== "" && !read.has("data-sparkline") && Number(read.get("rowspan") ?? 1) <= 1;
}

/** `rowHtml`, one row of a rendered table, with each bounded cell's content inside a block of the row's room. */
export function withBoundedCells(rowHtml: string): string {
  return rowHtml.replace(CELL, (whole, attributes: string, content: string) =>
    isBounded(attributes, content) ? `<td${attributes}><div class="${ROW_BOUND_CLASS}">${content}</div></td>` : whole,
  );
}
