// Text split into columns as Excel's Text to Columns (Delimited) and Google Sheets' TextToColumnsRequest split a
// cell: at every occurrence of the delimiter, two in a row giving an empty part. The parts are written as typed, so
// a number or a date is read as one (Excel's General). A part starting with "=" would be entered as a formula, so a
// cell holding one is left whole. Pure.

/** The delimiter a split takes when none is given, as Sheets' COMMA. */
export const DEFAULT_SPLIT_DELIMITER = ",";

/** What a split does to a cell's text: nothing (no delimiter in it), its parts, or nothing because a part would be a formula. */
export type SplitOutcome = { kind: "unsplit" } | { kind: "split"; parts: string[] } | { kind: "formulaPart" };

/** The split of a text constant `text` at `delimiter`, which is not empty. */
export function splitOutcome(text: string, delimiter: string): SplitOutcome {
  if (!text.includes(delimiter)) return { kind: "unsplit" };
  const parts = text.split(delimiter);
  return parts.some((part) => part.startsWith("=")) ? { kind: "formulaPart" } : { kind: "split", parts };
}
