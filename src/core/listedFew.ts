// How a note lists what it found: the first few, and how many more, so the reply stays short
// however many there are. Pure.

import { ERROR_SAMPLES } from "./calculationErrors";

/** The first `limit` of `items` joined by `separator`, then `, and N more` when there are more. */
export function listedFew(items: readonly string[], separator: string, limit: number = ERROR_SAMPLES): string {
  const shown = items.slice(0, limit).join(separator);
  return items.length > limit ? `${shown}, and ${items.length - limit} more` : shown;
}
