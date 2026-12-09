// The case a word was written in, so a name written again for a fill keeps it (`MON` → `TUE`, `jan` → `feb`). Pure.

/** All capitals, all small letters, or as the name is listed (`Mon`). */
export type LetterCase = "upper" | "lower" | "asListed";

const HAS_SMALL = /[a-z]/;
const HAS_CAPITAL = /[A-Z]/;

/** The case `word` is written in; a single capital (`Q`) reads as listed. */
export function letterCaseOf(word: string): LetterCase {
  if (HAS_SMALL.test(word)) return word === word.toLowerCase() ? "lower" : "asListed";
  return HAS_CAPITAL.test(word) && word.length > 1 ? "upper" : "asListed";
}

/** `word` written in `letterCase`. */
export function inLetterCase(word: string, letterCase: LetterCase): string {
  if (letterCase === "upper") return word.toUpperCase();
  return letterCase === "lower" ? word.toLowerCase() : word;
}
