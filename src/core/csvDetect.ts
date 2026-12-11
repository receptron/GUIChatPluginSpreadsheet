// The delimiter a CSV import reads when none is given: the one that splits the first row the sheet takes into the
// most fields. That row is found by records, as the import takes rows: `skipRows` records, then the comment lines
// and the rows above the header, so a quoted field over several lines is one row. Pure.

import { CSV_DELIMITERS, csvLines, type CsvDelimiter, type CsvLine } from "./csvParse";
import type { CsvOptions } from "./csvOptions";

export type DetectOptions = Pick<CsvOptions, "skipRows" | "header"> & Partial<Pick<CsvOptions, "comment">>;

interface StillToSkip {
  records: number;
  aboveHeader: number;
}

/** Whether `line` is the first row taken, counting it off `toSkip` when it is not. */
function isFirstTaken(line: CsvLine, toSkip: StillToSkip): boolean {
  if (toSkip.records > 0) {
    toSkip.records -= 1;
    return false;
  }
  if (line.comment) return false;
  if (toSkip.aboveHeader === 0) return true;
  toSkip.aboveHeader -= 1;
  return false;
}

/** How many fields the first row a sheet takes has when split by `delimiter`; 0 when the text ends before it. */
export function firstTakenWidth(text: string, delimiter: CsvDelimiter, { skipRows, header, comment = null }: DetectOptions): number {
  const toSkip: StillToSkip = { records: skipRows, aboveHeader: (header ?? 1) - 1 };
  for (const line of csvLines(text, delimiter, comment)) {
    if (isFirstTaken(line, toSkip)) return line.fields.length;
  }
  return 0;
}

/** The delimiter that splits the first row taken into the most fields, the earlier of `CSV_DELIMITERS` on a tie. */
export function detectTakenDelimiter(text: string, options: DetectOptions): CsvDelimiter {
  const widths = CSV_DELIMITERS.map((delimiter) => firstTakenWidth(text, delimiter, options));
  return CSV_DELIMITERS[widths.indexOf(Math.max(...widths))] ?? CSV_DELIMITERS[0];
}
