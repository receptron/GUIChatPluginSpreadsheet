// How every pass over the rendered table reads a data cell's tag. SheetJS escapes a cell value's `"` but writes a line break in
// `data-v` as a raw `<br/>`, and a number format in `data-z` as it is, quotes and `>` included (`0 "kg"`, `[>10]0;0`); so a
// value ends at the quote the next attribute, or the tag's end, follows. SheetJS writes no attribute without a value; one is read
// only last, so a format's quoted words (`0" per unit"`) cannot pass for such attributes. Pure.

const NAME = String.raw`[^\s"'>/=]+`;
const VALUE_END = String.raw`(?=\s*(?:>|$)|\s+${NAME}(?:="|\s*(?:>|$)))`;
const ATTRIBUTES = String.raw`((?:\s+${NAME}(?:="[\s\S]*?"${VALUE_END})?)*)\s*`;

/** A data cell of a rendered table: its attributes and its content. */
export const CELL = new RegExp(String.raw`<td${ATTRIBUTES}>([\s\S]*?)</td>`, "g");

/** A data cell's opening tag, its attributes captured. */
export const CELL_OPENING = new RegExp(String.raw`<td${ATTRIBUTES}>`, "g");

const ATTRIBUTE = new RegExp(String.raw`\s+(${NAME})(?:="([\s\S]*?)"${VALUE_END})?`, "g");

/** A tag's attributes by name, each value read whole so no cell text can pass for one. */
export const tagAttributes = (attributes: string): ReadonlyMap<string, string> =>
  new Map([...attributes.matchAll(ATTRIBUTE)].map(([, name = "", value = ""]) => [name, value]));
