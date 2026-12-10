// Texts that are one value written several ways: equal once the spaces around them are stripped and
// their case is folded, as pandas' `series.str.strip().str.casefold()` makes them. Pure.

// Python's casefold leaves the dotless i alone, where JavaScript's case mappings turn it into "i".
const DOTLESS_I = "\u0131";
// Lower, upper, lower: "ẞ" and "ß" reach "ss" as casefold takes them, and no two texts casefold keeps apart meet.
const foldedCase = (text: string): string => text.toLowerCase().toUpperCase().toLowerCase();

// Python's whitespace (str.isspace), which str.strip removes: JavaScript's trim adds U+FEFF and leaves out U+001C to U+001F and U+0085.
const PYTHON_SPACE = "\\t\\n\\v\\f\\r\\u001C-\\u001F \\u0085\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000";
const AROUND = new RegExp(`^[${PYTHON_SPACE}]+|[${PYTHON_SPACE}]+$`, "gu");

/** The text with the spaces around it removed, as Python's str.strip removes them. */
export const stripped = (text: string): string => text.replace(AROUND, "");

/** The text as it compares: stripped, and its case folded as Python's str.casefold folds it. */
export const foldedSpelling = (text: string): string => stripped(text).split(DOTLESS_I).map(foldedCase).join(DOTLESS_I);

/** Each group of two or more distinct texts sharing a folded spelling, its texts in the order they first appear. */
export function spellingVariants(texts: readonly string[]): string[][] {
  const groups = new Map<string, string[]>();
  texts.forEach((text) => {
    const key = foldedSpelling(text);
    const group = groups.get(key) ?? [];
    if (!group.includes(text)) group.push(text);
    groups.set(key, group);
  });
  return [...groups.values()].filter((group) => group.length > 1);
}
