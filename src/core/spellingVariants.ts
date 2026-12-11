// Texts that are one value written several ways: equal once the spaces around them are stripped and
// their case is folded, as pandas' `series.str.strip().str.casefold()` makes them. Pure.

import { stripped } from "./pythonSpace";

// Python's casefold leaves the dotless i alone, where JavaScript's case mappings turn it into "i".
const DOTLESS_I = "\u0131";
// Lower, upper, lower: "ẞ" and "ß" reach "ss" as casefold takes them, and no two texts casefold keeps apart meet.
const foldedCase = (text: string): string => text.toLowerCase().toUpperCase().toLowerCase();

/** The text as it compares: stripped, and its case folded as Python's str.casefold folds it. */
export const foldedSpelling = (text: string): string => stripped(text).split(DOTLESS_I).map(foldedCase).join(DOTLESS_I);

/** Each group of two or more distinct texts sharing `keyOf`'s key, its texts in the order they first appear. */
export function textsSharingKey(texts: readonly string[], keyOf: (text: string) => string): string[][] {
  const groups = new Map<string, string[]>();
  texts.forEach((text) => {
    const key = keyOf(text);
    const group = groups.get(key) ?? [];
    if (!group.includes(text)) group.push(text);
    groups.set(key, group);
  });
  return [...groups.values()].filter((group) => group.length > 1);
}

/** Each group of two or more distinct texts sharing a folded spelling, its texts in the order they first appear. */
export const spellingVariants = (texts: readonly string[]): string[][] => textsSharingKey(texts, foldedSpelling);
