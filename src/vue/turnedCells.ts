// A cell's text rotation (`rotate`, ECMA-376's `textRotation`) as the card draws it. Stacked text and a quarter turn
// either way are a writing mode on the cell, so the row grows to fit them; any other angle turns the cell's text
// inside an inline block, which leaves the row as tall as unturned text. Pure.

import { readCellStyle } from "../core/cellStyle";
import { LARGEST_ROTATION, STACKED_TEXT } from "../core/styleTextParts";
import { isRecord } from "agentcalc/internal/guards";
import { cellIdOf } from "./sheetHeadings";

// ECMA-376: up to a quarter turn counter-clockwise; past it, the degrees beyond a quarter turn clockwise.
const QUARTER_TURN = 90;

const WRITING_MODES: ReadonlyMap<number, string[]> = new Map([
  [STACKED_TEXT, ["writing-mode:vertical-rl", "text-orientation:upright"]],
  [QUARTER_TURN, ["writing-mode:sideways-lr"]],
  [LARGEST_ROTATION, ["writing-mode:vertical-rl"]],
]);

const CELL = /<td([^>]*)>([\s\S]*?)<\/td>/g;
const ID_ATTRIBUTE = /(?:^|\s)id="([^"]*)"/;

/** The declarations a cell takes for its rotation: a writing mode for stacked text and quarter turns, else none. */
export const rotationDeclarations = (rotate: number | undefined): string[] => (rotate === undefined ? [] : (WRITING_MODES.get(rotate) ?? []));

/** The CSS angle (degrees clockwise) that turns a cell's text, for a rotation no writing mode draws; null for none. */
export function turnedDegrees(rotate: number | undefined): number | null {
  if (rotate === undefined || rotate === 0 || WRITING_MODES.has(rotate)) return null;
  return rotate <= QUARTER_TURN ? -rotate : rotate - QUARTER_TURN;
}

/** Each stored cell whose text is turned inside an inline block, by its id in the rendered table, with the angle. */
export function cellTurns(stored: readonly (readonly unknown[])[]): ReadonlyMap<string, number> {
  const turns = stored.flatMap((row, rowIndex) =>
    row.flatMap((cell, col): [string, number][] => {
      const degrees = isRecord(cell) ? turnedDegrees(readCellStyle(cell["s"]).style?.rotate) : null;
      return degrees === null ? [] : [[cellIdOf({ row: rowIndex, col }), degrees]];
    }),
  );
  return new Map(turns);
}

/** `html`, a table rendered with sheetHeadings' ids, with each turned cell's text inside a turned inline block. */
export function withTurnedText(html: string, turns: ReadonlyMap<string, number>): string {
  if (turns.size === 0) return html;
  return html.replace(CELL, (whole, attributes: string, content: string) => {
    const id = ID_ATTRIBUTE.exec(attributes)?.[1];
    const degrees = id === undefined ? undefined : turns.get(id);
    if (degrees === undefined || content === "") return whole;
    return `<td${attributes}><span class="ss-turned" style="display:inline-block;transform:rotate(${degrees}deg)">${content}</span></td>`;
  });
}
