// The spaces in a text that break a lookup or a grouping: before or after it, two or more in a row
// inside it, or a non-breaking space, which TRIM and Sheets' Trim whitespace leave in place. A space
// is what Python's str.strip removes, so this names what pandas would strip. Pure.

import { PYTHON_INLINE_SPACE, PYTHON_SPACE, stripped } from "./pythonSpace";

export type StraySpace = "leading" | "trailing" | "doubled" | "non-breaking";

const NON_BREAKING_SPACE = " ";
const STARTS_WITH_SPACE = new RegExp(`^[${PYTHON_SPACE}]`, "u");
const ENDS_WITH_SPACE = new RegExp(`[${PYTHON_SPACE}]$`, "u");
// Two spaces in a row, line breaks aside: a text written over lines is not dirty.
const SPACES_IN_A_ROW = new RegExp(`[${PYTHON_INLINE_SPACE}]{2}`, "u");

/** The kinds of stray space in `text`, in a fixed order; none for a clean text. */
export function straySpaces(text: string): StraySpace[] {
  const found: [StraySpace, boolean][] = [
    ["leading", STARTS_WITH_SPACE.test(text)],
    ["trailing", ENDS_WITH_SPACE.test(text)],
    ["doubled", SPACES_IN_A_ROW.test(stripped(text))],
    ["non-breaking", text.includes(NON_BREAKING_SPACE)],
  ];
  return found.filter(([, isFound]) => isFound).map(([kind]) => kind);
}
