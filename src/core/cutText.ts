// How a reply quotes back what was written: cut short so the reply stays short whatever was written,
// between characters, and saying how much was cut. Pure.

/** A quoted text keeps at most this many characters (code points); the rest are counted. */
export const QUOTE_CHARACTER_LIMIT = 60;

const SURROGATE_PAIR = /[\uD800-\uDBFF][\uDC00-\uDFFF]/g;
/** The most UTF-16 units one character takes. */
const UNITS_PER_CHARACTER = 2;
/** A character taking UTF-16 units, as many as any does. */
const WIDEST_CHARACTER = "\u{1F600}";

/** How many characters `text` has, a surrogate pair counting once. */
const characterCount = (text: string): number => text.length - (text.match(SURROGATE_PAIR)?.length ?? 0);

/** What follows a cut text: `… [3 more characters]`. */
const cutMark = (more: number): string => `… [${more} more character${more === 1 ? "" : "s"}]`;

/** `text` up to `limit` characters, never splitting a surrogate pair, ending `… [N more characters]` when cut. */
export function cutText(text: string, limit: number = QUOTE_CHARACTER_LIMIT): string {
  if (text.length <= limit) return text;
  const count = characterCount(text);
  if (count <= limit) return text;
  const kept = Array.from(text.slice(0, limit * UNITS_PER_CHARACTER))
    .slice(0, limit)
    .join("");
  return `${kept}${cutMark(count - limit)}`;
}

/** A text as long, in UTF-16 units, as any `cutText(_, limit)` can give, for a reply's length budget. */
export const longestCutText = (limit: number = QUOTE_CHARACTER_LIMIT): string => `${WIDEST_CHARACTER.repeat(limit)}${cutMark(Number.MAX_SAFE_INTEGER)}`;

/** A written value shown as JSON: a text is cut inside its quotes, anything else as its JSON text. */
export const cutJson = (raw: unknown): string => (typeof raw === "string" ? JSON.stringify(cutText(raw)) : cutText(JSON.stringify(raw) ?? String(raw)));
