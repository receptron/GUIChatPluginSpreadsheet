// Texts that are one value written several ways: equal once the spaces around them are stripped and
// their case is folded, as pandas' `series.str.strip().str.casefold()` makes them. Pure.

/** The text as it compares: stripped, and its case folded (upper then lower, so "ß" folds to "ss" as casefold does). */
export const foldedSpelling = (text: string): string => text.trim().toUpperCase().toLowerCase();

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
