// How the card draws a row at a stored height below what its cells need (the padding, line height and bottom border
// viewClasses.ts gives each cell). A table row grows to its cells, so the height alone draws taller; Excel draws the row at
// its height and cuts the text. The padding gives way first, then the line, and the cells clip. Pure.

// Mirror the padding, line-height and bottom-border classes viewClasses.ts gives a cell.
export const CELL_PADDING_PX = 6;
export const CELL_LINE_PX = 20;
export const CELL_BORDER_PX = 1;

/** The padding above and below and the line height that fit a row of `heightPx`; null when the cells as drawn already fit. */
export function rowFit(heightPx: number): { paddingPx: number; linePx: number } | null {
  const inside = Math.max(0, heightPx - CELL_BORDER_PX);
  if (inside >= CELL_LINE_PX + 2 * CELL_PADDING_PX) return null;
  const paddingPx = Math.max(0, Math.floor((inside - CELL_LINE_PX) / 2));
  return { paddingPx, linePx: Math.min(CELL_LINE_PX, inside - 2 * paddingPx) };
}

/** The line room a row of `heightPx` leaves inside its cells' padding, which text of a larger size keeps to. */
export function rowRoomPx(heightPx: number): number {
  const fit = rowFit(heightPx);
  return fit === null ? heightPx - CELL_BORDER_PX - 2 * CELL_PADDING_PX : fit.linePx;
}

/** What a row of `heightPx` leaves its cells inside their padding, borders included: the line room can be less, as it caps at a line. */
export function rowInnerPx(heightPx: number): number {
  return heightPx - 2 * (rowFit(heightPx)?.paddingPx ?? CELL_PADDING_PX);
}

/** The `<tr>` attributes drawing a row at `heightPx`: its height, its line room and inner height, and the fit of rowFit as variables the cells' classes read. */
export function rowAttributes(heightPx: number): string {
  const fit = rowFit(heightPx);
  const room = `--ss-row-room:${rowRoomPx(heightPx)}px;--ss-row-inner:${rowInnerPx(heightPx)}px`;
  if (fit === null) return `class="ss-set-row" style="height:${heightPx}px;${room}"`;
  return `class="ss-set-row ss-short-row" style="height:${heightPx}px;--ss-row-pad:${fit.paddingPx}px;--ss-row-line:${fit.linePx}px;${room}"`;
}
