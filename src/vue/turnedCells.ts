// A cell's text rotation (`rotate`, ECMA-376's `textRotation`) as the card draws it. Stacked text and a quarter turn
// either way are a writing mode on the cell, so the row grows to fit them; any other angle turns the cell's text
// inside an inline block, which leaves the row as tall as unturned text. Pure.

import { readCellStyle } from "../core/cellStyle";
import { LARGEST_ROTATION, STACKED_TEXT } from "../core/styleTextParts";
import { byCellId, withCellSpans } from "./cellSpans";

// ECMA-376: up to a quarter turn counter-clockwise; past it, the degrees beyond a quarter turn clockwise.
const QUARTER_TURN = 90;

const WRITING_MODES: ReadonlyMap<number, string[]> = new Map([
  [STACKED_TEXT, ["writing-mode:vertical-rl", "text-orientation:upright"]],
  [QUARTER_TURN, ["writing-mode:sideways-lr"]],
  // Sideways, so a clockwise quarter turn turns upright scripts (CJK) as well.
  [LARGEST_ROTATION, ["writing-mode:vertical-rl", "text-orientation:sideways"]],
]);

/** Which way a writing mode runs a cell's text: down the cell (vertical-rl), or up it for a counter-clockwise quarter turn
 *  (sideways-lr); undefined for text no writing mode draws. */
export function textRun(rotate: number | undefined): "down" | "up" | undefined {
  if (rotate === undefined || !WRITING_MODES.has(rotate)) return undefined;
  return rotate === QUARTER_TURN ? "up" : "down";
}

/** The declarations a cell takes for its rotation: a writing mode for stacked text and quarter turns, else none. */
export const rotationDeclarations = (rotate: number | undefined): string[] => (rotate === undefined ? [] : (WRITING_MODES.get(rotate) ?? []));

/** The CSS angle (degrees clockwise) that turns a cell's text, for a rotation no writing mode draws; null for none. */
export function turnedDegrees(rotate: number | undefined): number | null {
  if (rotate === undefined || rotate === 0 || WRITING_MODES.has(rotate)) return null;
  return rotate <= QUARTER_TURN ? -rotate : rotate - QUARTER_TURN;
}

/** Each stored cell whose text is turned inside an inline block, by its id in the rendered table, with the angle. */
export const cellTurns = (stored: readonly (readonly unknown[])[]): ReadonlyMap<string, number> =>
  byCellId(stored, (cell) => turnedDegrees(readCellStyle(cell["s"]).style?.rotate));

// An inline block takes no text decoration from its cell, so the turned text takes the cell's lines itself. Turned
// text can reach over other cells, so it takes no clicks: a click lands on the cell under it.
const turnedOpening = (degrees: number): string =>
  `<span class="ss-turned" style="display:inline-block;text-decoration:inherit;pointer-events:none;transform:rotate(${degrees}deg)">`;

/** `html`, a table rendered with sheetHeadings' ids, with each turned cell's text inside a turned inline block. */
export const withTurnedText = (html: string, turns: ReadonlyMap<string, number>): string =>
  withCellSpans(html, new Map([...turns].map(([id, degrees]) => [id, turnedOpening(degrees)])));

/** The class around the text of a cell a writing mode draws with a vertical alignment, which viewClasses.ts lays along the
 *  text so a row at a stored height cuts it at the end the alignment does not keep (rowBound.ts). */
export const CUT_ALONG_CLASS = "ss-cut-along";

/** Each stored cell a writing mode draws with a vertical alignment of its own, by its id in the rendered table, with its wrapper. */
export const cellCutsAlong = (stored: readonly (readonly unknown[])[]): ReadonlyMap<string, string> =>
  byCellId(stored, (cell) => {
    const style = readCellStyle(cell["s"]).style;
    return style?.valign !== undefined && textRun(style.rotate) !== undefined ? `<span class="${CUT_ALONG_CLASS}">` : null;
  });

/** `html`, a table rendered with sheetHeadings' ids, with the text of each cell in `cuts` inside its wrapper. */
export const withCutsAlong = (html: string, cuts: ReadonlyMap<string, string>): string => withCellSpans(html, cuts);
