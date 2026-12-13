// How every pass over the rendered table reads a data cell's tag. SheetJS writes a line break in a cell's `data-v` as a raw
// `<br/>`, so a tag read up to its first `>` ends inside that value; here a quoted value is read to its closing quote. SheetJS
// writes a `"` inside a value as `&quot;`, so the next quote ends it. Pure.

const ATTRIBUTE_NAME = String.raw`[^\s"'>/=]+`;
const ATTRIBUTES = String.raw`((?:\s+${ATTRIBUTE_NAME}(?:="[^"]*")?)*)\s*`;

/** A data cell of a rendered table: its attributes and its content. */
export const CELL = new RegExp(String.raw`<td${ATTRIBUTES}>([\s\S]*?)</td>`, "g");

/** A data cell's opening tag, its attributes captured. */
export const CELL_OPENING = new RegExp(String.raw`<td${ATTRIBUTES}>`, "g");

const ATTRIBUTE = new RegExp(String.raw`\s(${ATTRIBUTE_NAME})(?:="([^"]*)")?`, "g");

/** A tag's attributes by name, each read whole so no cell text can pass for one. */
export const tagAttributes = (attributes: string): ReadonlyMap<string, string> =>
  new Map([...attributes.matchAll(ATTRIBUTE)].map(([, name = "", value = ""]) => [name, value]));
