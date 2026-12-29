// Text that stays on one line for every reader, so a name cannot start a line of its own in a reply: every control
// character but tab, and the line and paragraph separators, escaped, in JSON or in plain text. Pure.

const TAB = 0x09;
const C0_END = 0x1f;
const DELETE = 0x7f;
const C1_END = 0x9f;
const LINE_SEPARATOR = 0x2028;
const PARAGRAPH_SEPARATOR = 0x2029;
const HEX = 16;
const ESCAPE_DIGITS = 4;

/** Whatever some reader may end a line at: a control character other than tab, or a line or paragraph separator. */
const breaksLine = (code: number): boolean =>
  (code <= C0_END && code !== TAB) || (code >= DELETE && code <= C1_END) || code === LINE_SEPARATOR || code === PARAGRAPH_SEPARATOR;

const escaped = (character: string): string => {
  const code = character.charCodeAt(0);
  return breaksLine(code) ? `\\u${code.toString(HEX).padStart(ESCAPE_DIGITS, "0")}` : character;
};

/** `text` with every character a reader may end a line at written as its \u escape. */
export const oneLineText = (text: string): string => Array.from(text, escaped).join("");

/** `value` as one line of JSON, parsing back to the same value. */
export const oneLineJson = (value: unknown): string => oneLineText(JSON.stringify(value));
