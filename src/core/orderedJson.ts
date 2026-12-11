// JSON parsed with each object's keys in the order the text writes them, as Python's json keeps them: a JavaScript
// object puts keys such as "1" or "2024" first, which would move pandas' columns. An object is a Map. Pure.

export type JsonValue = null | boolean | number | string | JsonValue[] | JsonObject;
export type JsonObject = Map<string, JsonValue>;

// A JSON string, and the colon after it when it is a key; outside strings JSON has no quotes, so this stays in step.
const STRING_OR_KEY = /"(?:[^"\\]|\\.)*"(\s*:)?/g;
// Put before every key so that none reads as an array index, and taken off after parsing; written escaped, since
// JSON allows no control character in a string.
const KEY_MARK = "\u0001";
const KEY_MARK_ESCAPED = "\\u0001";

const marked = (text: string): string =>
  text.replace(STRING_OR_KEY, (match: string, colon: string | undefined) => (colon === undefined ? match : `"${KEY_MARK_ESCAPED}${match.slice(1)}`));

/** A parsed value with each object made a Map of its keys, unmarked, in written order. */
function revived(_key: string, value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value) || value instanceof Map) return value;
  return new Map(Object.entries(value).map(([key, entry]) => [key.slice(KEY_MARK.length), entry]));
}

const isJsonValue = (value: unknown): value is JsonValue => value === null || ["boolean", "number", "string", "object"].includes(typeof value);

/** `text` parsed, objects as Maps in written order; throws JSON.parse's own error, about `text` as written. */
export function orderedJson(text: string): JsonValue {
  const plain: unknown = JSON.parse(text);
  if (typeof plain !== "object" || plain === null) return isJsonValue(plain) ? plain : null;
  const value: unknown = JSON.parse(marked(text), revived);
  return isJsonValue(value) ? value : null;
}

/** A parsed value as JSON text, keys in their order. */
export function jsonText(value: JsonValue): string {
  if (value instanceof Map) return `{${[...value].map(([key, entry]) => `${JSON.stringify(key)}:${jsonText(entry)}`).join(",")}}`;
  if (Array.isArray(value)) return `[${value.map(jsonText).join(",")}]`;
  return JSON.stringify(value);
}
