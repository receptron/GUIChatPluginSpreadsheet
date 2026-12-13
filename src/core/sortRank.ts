// How a sort level other than a plain one ranks a row: by where its key cell stands in a custom order (Excel's
// custom lists), or by whether the cell's own style carries a colour (Sort by Cell Colour / Font Colour). A lower
// rank sorts first. Pure.

import { cellIdentity } from "agentcalc/internal/functions/array-functions-math";
import type { CellValue } from "agentcalc/internal/types";
import type { CellStyle } from "./cellStyle";
import { colourHex, type StyleColour } from "./styleColour";

/** A level's form: a custom order of values, or a fill or text colour put on top. */
export type SortRank = { order: readonly CellValue[] } | { fill: StyleColour } | { color: StyleColour };

/** Each listed value's first position in `order`, keyed by the identity SORTBY's equality gives it. */
function firstPositions(order: readonly CellValue[]): Map<string, number> {
  return order.reduce((positions, value, index) => {
    const identity = cellIdentity(value);
    return positions.has(identity) ? positions : positions.set(identity, index);
  }, new Map<string, number>());
}

/** The rank of a key value under `order`: its position in the list (from the end when `descending`), and the
 *  list's length for a value matching no entry, so those follow every listed one either way. */
export function orderRank(order: readonly CellValue[], descending: boolean): (value: CellValue) => number {
  const positions = firstPositions(order);
  return (value) => {
    const position = positions.get(cellIdentity(value));
    if (position === undefined) return order.length;
    return descending ? order.length - 1 - position : position;
  };
}

/** The rank of a cell's style under a colour level: 0 for the cells it puts first, 1 for the rest. A style
 *  naming no colour matches none. */
export function colourRank(rank: { fill: StyleColour } | { color: StyleColour }, descending: boolean): (style: CellStyle | null) => number {
  const wanted = colourHex("fill" in rank ? rank.fill : rank.color);
  return (style) => {
    const own = "fill" in rank ? style?.fill : style?.color;
    const matches = own !== undefined && colourHex(own) === wanted;
    return matches === descending ? 1 : 0;
  };
}
