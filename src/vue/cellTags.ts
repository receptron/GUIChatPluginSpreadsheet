// How every pass over the drawn table reads a data cell's tag. SheetJS escapes `<`, `>` and `"` in a cell's value but writes a
// line break in `data-v` as a raw `<br/>`, so a tag ends at the first `>` outside a quoted value. The table carries no
// `data-z`, the one attribute SheetJS writes unescaped (see sheetTable.ts). Pure.

const NAME = String.raw`[^\s"'>/=]+`;
const ATTRIBUTES = String.raw`((?:\s+${NAME}(?:="[^"]*")?)*)\s*`;

/** A data cell of the drawn table: its attributes and its content. */
export const CELL = new RegExp(String.raw`<td${ATTRIBUTES}>([\s\S]*?)</td>`, "g");

/** A data cell's opening tag, its attributes captured. */
export const CELL_OPENING = new RegExp(String.raw`<td${ATTRIBUTES}>`, "g");

const ATTRIBUTE = new RegExp(String.raw`\s+(${NAME})(?:="([^"]*)")?`, "g");

/** A tag's attributes by name, each value read whole so no cell text can pass for one. */
export const tagAttributes = (attributes: string): ReadonlyMap<string, string> =>
  new Map([...attributes.matchAll(ATTRIBUTE)].map(([, name = "", value = ""]) => [name, value]));

/** A data cell's opening tag written from its attributes by name, in their order. */
export const openingTag = (attributes: ReadonlyMap<string, string>): string => `<td${[...attributes].map(([name, value]) => ` ${name}="${value}"`).join("")}>`;

const SPAN = /^[1-9]\d*$/;

/** How many columns a cell spans: its `colspan`, or 1 without a valid one. */
export const columnSpan = (attributes: ReadonlyMap<string, string>): number => {
  const span = attributes.get("colspan") ?? "";
  return SPAN.test(span) ? Number(span) : 1;
};
