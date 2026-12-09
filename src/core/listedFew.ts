// How a note lists what it found: the first few, and how many more, so the reply stays short
// however many there are. Pure.

import { ERROR_SAMPLES } from "./calculationErrors";

const andMore = (count: number): string => `, and ${count} more`;

/** The first `limit` of `items` joined by `separator`, then what `more` says of the rest, when there are more. */
export function listedFew(
  items: readonly string[],
  separator: string,
  limit: number = ERROR_SAMPLES,
  more: (count: number) => string = andMore,
): string {
  const shown = items.slice(0, limit).join(separator);
  return items.length > limit ? `${shown}${more(items.length - limit)}` : shown;
}

/** One sentence per sheet, the first few of them, then `more` of the rest; sheets with nothing to say are skipped. */
export const sheetSentences = (sentences: readonly string[], more: (count: number) => string): string =>
  listedFew(
    sentences.filter((sentence) => sentence !== ""),
    "",
    ERROR_SAMPLES,
    more,
  );
