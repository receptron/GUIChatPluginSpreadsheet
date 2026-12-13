// How every pass over the rendered table reads a data cell's tag. SheetJS escapes `<`, `>` and `"` in a cell's value but writes a
// line break in its `data-v` as a raw `<br/>`, and a number format in `data-z` as it is, quotes included; so a tag ends at its
// first `>` that does not close such a `<br/>`. Pure.

const LINE_BREAK = "<br/>";
const ATTRIBUTES = String.raw`(?=[\s>])((?:${LINE_BREAK}|[^>])*)`;

/** A data cell of a rendered table: its attributes and its content. */
export const CELL = new RegExp(String.raw`<td${ATTRIBUTES}>([\s\S]*?)</td>`, "g");

/** A data cell's opening tag, its attributes captured. */
export const CELL_OPENING = new RegExp(String.raw`<td${ATTRIBUTES}>`, "g");

const ATTRIBUTE = /\s([^\s"'>/=]+)(?:="([^"]*)")?/g;

/** A tag's attributes by name, each value read to its closing quote so no cell text can pass for one. */
export const tagAttributes = (attributes: string): ReadonlyMap<string, string> =>
  new Map([...attributes.matchAll(ATTRIBUTE)].map(([, name = "", value = ""]) => [name, value]));
