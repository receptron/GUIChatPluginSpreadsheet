// Where a query occurs in a text, as the find box matches it (findCells.ts `textHolds`), mapped back to the
// text's own positions. Ignoring case, the text is lowered whole, as the find box lowers it; a character
// whose lowered form is longer (`İ` lowers to `i` and a combining dot) maps each of its lowered units back
// to the whole character, so a match touching any part of it covers all of it.

/** A run of the text, from `start` up to `end`. */
export interface TextRange {
  start: number;
  end: number;
}

interface FoldedText {
  text: string;
  /** For each unit of the folded text, the run of the original character it came from. */
  origins: TextRange[];
}

function originsOf(text: string, lengthOf: (character: string) => number): TextRange[] {
  const origins: TextRange[] = [];
  Array.from(text).reduce((at, character) => {
    const end = at + character.length;
    Array.from({ length: lengthOf(character) }).forEach(() => origins.push({ start: at, end }));
    return end;
  }, 0);
  return origins;
}

function folded(text: string, matchCase: boolean): FoldedText {
  // Both halves of a character outside the BMP map to the whole character, so a replace never splits one.
  if (matchCase) return { text, origins: originsOf(text, (character) => character.length) };
  const lower = text.toLowerCase();
  const origins = originsOf(text, (character) => character.toLowerCase().length);
  // Lowering the whole text changes only which sigma a Σ becomes, never a length, so the units line up.
  return origins.length === lower.length ? { text: lower, origins } : { text: Array.from(text, (character) => character.toLowerCase()).join(""), origins };
}

/** The first unit at or after `from` that begins a character past `end`: where the next find starts. */
function nextCharacterAt(origins: readonly TextRange[], from: number, end: number): number {
  const cursor = { at: from };
  while (cursor.at < origins.length && (origins[cursor.at]?.start ?? end) < end) cursor.at += 1;
  return cursor.at;
}

/** Each occurrence of `query` in `text`, left to right and not overlapping, as runs of `text`. An empty query has none. */
export function occurrences(text: string, query: string, matchCase: boolean): TextRange[] {
  const needle = matchCase ? query : query.toLowerCase();
  if (needle === "") return [];
  const { text: haystack, origins } = folded(text, matchCase);
  const found: TextRange[] = [];
  const cursor = { from: haystack.indexOf(needle) };
  while (cursor.from >= 0) {
    const start = origins[cursor.from]?.start ?? text.length;
    const end = origins[cursor.from + needle.length - 1]?.end ?? text.length;
    found.push({ start, end });
    cursor.from = haystack.indexOf(needle, nextCharacterAt(origins, cursor.from + needle.length, end));
  }
  return found;
}
