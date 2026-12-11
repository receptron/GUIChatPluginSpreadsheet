// How a note lists what it found: the first few, and how many more, so the reply stays short
// however many there are. Pure.

/** How many erroring cells a reply names; the rest are counted. */
export const ERROR_SAMPLES = 5;

const andMore = (count: number): string => `, and ${count} more`;

/** `shown`, then what `more` says of the items past `limit` of `count`, when there are more. */
const withRest = (shown: string, count: number, limit: number, more: (count: number) => string): string =>
  count > limit ? `${shown}${more(count - limit)}` : shown;

/** The first `limit` of `items` joined by `separator`, then what `more` says of the rest, when there are more. */
export function listedFew(items: readonly string[], separator: string, limit: number = ERROR_SAMPLES, more: (count: number) => string = andMore): string {
  return withRest(items.slice(0, limit).join(separator), items.length, limit, more);
}

/** As `listedFew`, showing each listed item as `show` makes it; `show` is never called on an item left out. */
export function listedFewShown<Item>(
  items: readonly Item[],
  show: (item: Item) => string,
  separator: string,
  limit: number,
  more: (count: number) => string,
): string {
  return withRest(items.slice(0, limit).map(show).join(separator), items.length, limit, more);
}

/** One sentence per sheet, the first few of them, then `more` of the rest; sheets with nothing to say are skipped. */
export const sheetSentences = (sentences: readonly string[], more: (count: number) => string): string =>
  listedFew(
    sentences.filter((sentence) => sentence !== ""),
    "",
    ERROR_SAMPLES,
    more,
  );
