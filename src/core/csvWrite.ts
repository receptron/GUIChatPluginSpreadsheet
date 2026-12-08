// Rows of texts as CSV or TSV text, quoted as RFC 4180 writes them. Pure.

const LINE_END = "\r\n";

const QUOTE_TRIGGERS = /["\r\n]/;

/** One field: in quotes, its quotes doubled, when it holds the delimiter, a quote or a line break. */
export const csvField = (text: string, delimiter: string): string =>
  QUOTE_TRIGGERS.test(text) || text.includes(delimiter) ? `"${text.replaceAll('"', '""')}"` : text;

/** One record. A lone empty field is written `""`, as Python's `csv` writes it, so it does not read back as an empty line. */
const csvRecord = (row: readonly string[], delimiter: string): string =>
  row.length === 1 && row[0] === "" ? '""' : row.map((text) => csvField(text, delimiter)).join(delimiter);

/** `rows` as CSV text, each record ended by CRLF. */
export const csvText = (rows: readonly (readonly string[])[], delimiter = ","): string => rows.map((row) => csvRecord(row, delimiter) + LINE_END).join("");
