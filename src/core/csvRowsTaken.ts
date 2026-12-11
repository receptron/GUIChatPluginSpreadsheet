// The rows of a parsed CSV a sheet takes, each with its row number in the file: `skipRows` rows left out,
// then the comment lines, then the rows above the header, then the footer, in the order pandas read_csv
// applies skiprows, comment, header and skipfooter. Pure.

import type { CommentedCsv } from "./csvParse";
import type { CsvOptions } from "./csvOptions";

export interface TakenRows {
  rows: string[][];
  /** Each taken row's number in the file, counting its records from 1 (a quoted field over several lines is one). */
  fileRows: number[];
  /** The comment lines left out (those within skipRows aside). */
  commentLines: number;
  /** The rows with fields the footer left out (empty rows aside). */
  footerRows: number;
}

interface NumberedRow {
  fields: string[];
  fileRow: number;
}

/** `rows` without their last `count` rows, after the empty rows that end them, the first `kept` rows always kept. */
function withoutFooter(rows: readonly NumberedRow[], count: number, kept: number): NumberedRow[] {
  if (count === 0) return [...rows];
  const filled = rows.findLastIndex((row) => row.fields.length > 0) + 1;
  return rows.slice(0, Math.max(kept, filled - count));
}

/** The rows `options` takes from `parsed`, in the file's order. */
export function csvRowsTaken(parsed: Pick<CommentedCsv, "rows" | "commentRows">, options: Pick<CsvOptions, "skipRows" | "header" | "skipFooter">): TakenRows {
  const comments = new Set(parsed.commentRows);
  const afterSkipped = parsed.rows.map((fields, index) => ({ fields, fileRow: index + 1 })).slice(options.skipRows);
  const uncommented = afterSkipped.filter((row) => !comments.has(row.fileRow - 1));
  const fromHeader = uncommented.slice((options.header ?? 1) - 1);
  const taken = withoutFooter(fromHeader, options.skipFooter, options.header === null ? 0 : 1);
  return {
    rows: taken.map((row) => row.fields),
    fileRows: taken.map((row) => row.fileRow),
    commentLines: afterSkipped.length - uncommented.length,
    footerRows: fromHeader.slice(taken.length).filter((row) => row.fields.length > 0).length,
  };
}
