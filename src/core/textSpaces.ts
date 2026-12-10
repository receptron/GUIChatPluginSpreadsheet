// The spaces in a text that break a lookup or a grouping: before or after it, two or more in a row
// inside it, or a non-breaking space, which TRIM and Sheets' Trim whitespace leave in place. Pure.

export type StraySpace = "leading" | "trailing" | "doubled" | "non-breaking";

const NON_BREAKING_SPACE = " ";
// Two spaces in a row, line breaks aside: a text written over lines is not dirty.
const SPACES_IN_A_ROW = /[^\S\r\n]{2}/;

/** The kinds of stray space in `text`, in a fixed order; none for a clean text. */
export function straySpaces(text: string): StraySpace[] {
  const found: [StraySpace, boolean][] = [
    ["leading", /^\s/.test(text)],
    ["trailing", /\s$/.test(text)],
    ["doubled", SPACES_IN_A_ROW.test(text.trim())],
    ["non-breaking", text.includes(NON_BREAKING_SPACE)],
  ];
  return found.filter(([, isFound]) => isFound).map(([kind]) => kind);
}
