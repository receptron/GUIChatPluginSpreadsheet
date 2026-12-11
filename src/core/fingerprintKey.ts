// OpenRefine's fingerprint keyer, ported from its FingerprintKeyer.java: texts that share a key are
// likely one value spelled several ways ("Acme Inc.", "ACME, Inc", "Inc Acme"). Pure.

// Combining diacritical marks (the block U+0300–U+036F), modifier letters and modifier symbols.
const DIACRITICS_AND_FRIENDS = /[\u0300-\u036F\p{Lm}\p{Sk}]+/gu;
const PUNCTUATION = /\p{P}/gu;
// The C0 and C1 controls OpenRefine removes: all but tab to carriage return, and NEL, which it keeps to split on.
const REMOVED_CONTROLS: readonly (readonly [number, number])[] = [
  [0x00, 0x08],
  [0x0e, 0x1f],
  [0x7f, 0x84],
  [0x86, 0x9f],
];
const WHITESPACE = /\p{White_Space}+/u;

// Letters that are not a base letter and a mark, as OpenRefine maps them (only lower case: the text is lower-cased first).
const NONDIACRITICS: ReadonlyMap<string, string> = new Map([
  ["ß", "ss"],
  ["æ", "ae"],
  ["ø", "oe"],
  ["å", "aa"],
  ["©", "c"],
  ["ð", "d"],
  ["đ", "d"],
  ["ɖ", "d"],
  ["þ", "th"],
  ["ƿ", "w"],
  ["ħ", "h"],
  ["ı", "i"],
  ["ĸ", "k"],
  ["ł", "l"],
  ["ŋ", "n"],
  ["ſ", "s"],
  ["ŧ", "t"],
  ["œ", "oe"],
  ["ẜ", "s"],
  ["ẝ", "s"],
]);

/** Each UTF-16 unit mapped as OpenRefine maps it, one unit at a time as its loop does. */
const withoutNondiacritics = (text: string): string =>
  Array.from({ length: text.length }, (_, index) => {
    const unit = text.charAt(index);
    return NONDIACRITICS.get(unit) ?? unit;
  }).join("");

const isRemovedControl = (character: string): boolean => {
  const code = character.codePointAt(0) ?? 0;
  return REMOVED_CONTROLS.some(([first, last]) => code >= first && code <= last);
};

/** Punctuation and the controls removed, as OpenRefine's punctctrl pattern removes them. */
const withoutPunctuation = (text: string): string =>
  Array.from(text.replace(PUNCTUATION, ""))
    .filter((character) => !isRemovedControl(character))
    .join("");

/** Java's String.compareTo: UTF-16 code units, which JavaScript's < also compares. */
function byCodeUnits(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/**
 * The fingerprint key of a text: lower-cased, its accents stripped and its other letters mapped to ASCII,
 * its punctuation removed, then its whitespace-separated tokens sorted, each once, joined by a space.
 * Unlike OpenRefine, an empty token (a text starting with whitespace, or with what punctuation removal leaves as whitespace) is
 * dropped, which also does the work of its first step, trimming.
 */
export function fingerprintKey(text: string): string {
  const lowered = text.toLowerCase();
  const stripped = withoutNondiacritics(lowered.normalize("NFKD").replace(DIACRITICS_AND_FRIENDS, ""));
  const tokens = withoutPunctuation(stripped)
    .split(WHITESPACE)
    .filter((token) => token !== "");
  return [...new Set(tokens)].toSorted(byCodeUnits).join(" ");
}
