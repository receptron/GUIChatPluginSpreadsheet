// How the card draws a row at a stored height below what its cells need (the padding, line height and bottom border
// viewClasses.ts gives each cell). A table row grows to its cells, so the height alone draws taller; Excel draws the row at
// its height and cuts the text. The padding gives way first, then the line, and the cells clip. Pure.

// Mirror the padding, line-height and bottom-border classes viewClasses.ts gives a cell.
export const CELL_PADDING_PX = 6;
export const CELL_LINE_PX = 20;
const CELL_BORDER_PX = 1;

/** The padding above and below and the line height that fit a row of `heightPx`; null when the cells as drawn already fit. */
export function rowFit(heightPx: number): { paddingPx: number; linePx: number } | null {
  const inside = Math.max(0, heightPx - CELL_BORDER_PX);
  if (inside >= CELL_LINE_PX + 2 * CELL_PADDING_PX) return null;
  const paddingPx = Math.max(0, Math.floor((inside - CELL_LINE_PX) / 2));
  return { paddingPx, linePx: Math.min(CELL_LINE_PX, inside - 2 * paddingPx) };
}

/** The `<tr>` attributes drawing a row at `heightPx`: its height, and the fit of rowFit as variables the cells' classes read. */
export function rowAttributes(heightPx: number): string {
  const fit = rowFit(heightPx);
  if (fit === null) return `style="height:${heightPx}px"`;
  return `class="ss-short-row" style="height:${heightPx}px;--ss-row-pad:${fit.paddingPx}px;--ss-row-line:${fit.linePx}px"`;
}
