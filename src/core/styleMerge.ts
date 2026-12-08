// A cell's own style with what its conditional formats draw over it. A rule's fill, text colour, bold
// and italic win over the cell's; the rest of the cell's style (alignment, borders, wrap) stays. A rule's
// text colour also wins over the colour the number format draws, so a rule that says red shows red. Pure.

import type { CellStyle } from "./cellStyle";
import type { RuleStyle } from "./conditionalFormat";
import type { StyleColour } from "./styleColour";

export interface MergedLook {
  style: CellStyle | null;
  formatColour: StyleColour | null;
}

/** The cell's style under a rule's, and the format colour still drawn. */
export function mergedLook(cellStyle: CellStyle | null, ruleStyle: RuleStyle | undefined, formatColour: StyleColour | null): MergedLook {
  if (ruleStyle === undefined || Object.keys(ruleStyle).length === 0) return { style: cellStyle, formatColour };
  return { style: { ...cellStyle, ...ruleStyle }, formatColour: ruleStyle.color === undefined ? formatColour : null };
}
