// Text trimmed as Google Sheets' TrimWhitespaceRequest trims a cell: no whitespace at either end, and each inner run
// of whitespace (spaces, tabs, line breaks) made one space. A trim never changes what a cell is read as: text that
// would then read as a number, a date or a formula is left as it is. Pure.

import { writtenEntry } from "agentcalc/internal/writtenEntry";

const WHITESPACE_RUN = /\s+/gu;

const DATE_ORDERS: readonly boolean[] = [false, true];

/** `text` with whitespace gone from both ends and each inner run of it one space. */
export const trimmedText = (text: string): string => text.replace(WHITESPACE_RUN, " ").trim();

/** Whether `before` and `after`, in a cell of `format`, are read alike in either date order: text as text, a number or date as the same one. */
const readAlike = (before: string, after: string, format: unknown): boolean =>
  !after.startsWith("=") &&
  DATE_ORDERS.every((dayFirst) => JSON.stringify(writtenEntry(before, format, dayFirst)) === JSON.stringify(writtenEntry(after, format, dayFirst)));

/** What a trim does to a cell's text: nothing, a new text, or nothing because the new text would be read as something else. */
export type TrimOutcome = { kind: "unchanged" } | { kind: "trimmed"; text: string } | { kind: "kept" };

/** The trim of a text constant `text` in a cell of `format`; a formula is the caller's to leave alone. */
export function trimOutcome(text: string, format: unknown): TrimOutcome {
  const after = trimmedText(text);
  if (after === text) return { kind: "unchanged" };
  return readAlike(text, after, format) ? { kind: "trimmed", text: after } : { kind: "kept" };
}
