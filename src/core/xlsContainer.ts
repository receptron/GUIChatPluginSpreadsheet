// Whether a file named .xls holds an Excel 97–2003 workbook, which is an OLE compound file. Excel saves web pages
// and XML spreadsheets under the .xls name too, and a renamed .xlsx is a zip package; neither is a workbook this
// reader opens, and each gets its own sentence. Pure.

const COMPOUND_FILE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];
const BYTE_ORDER_MARKS: readonly (readonly number[])[] = [
  [0xef, 0xbb, 0xbf],
  [0xff, 0xfe],
  [0xfe, 0xff],
];
const MARKUP_START = 0x3c; // "<"
// Whitespace, and the zero bytes between the characters of UTF-16 text.
const SKIPPED_BYTES: ReadonlySet<number> = new Set([0x00, 0x09, 0x0a, 0x0d, 0x20]);
/** How far into a file its markup may start: a page's leading whitespace is short. */
export const MARKUP_LOOKAHEAD_BYTES = 1024;

const startsWith = (bytes: Uint8Array, prefix: readonly number[]): boolean => prefix.every((byte, index) => bytes[index] === byte);

/** Whether the file is text whose first character, after a byte order mark and whitespace, opens a tag. */
export function isMarkup(bytes: Uint8Array): boolean {
  const mark = BYTE_ORDER_MARKS.find((prefix) => startsWith(bytes, prefix));
  const text = bytes.subarray(mark?.length ?? 0, MARKUP_LOOKAHEAD_BYTES);
  const first = text.find((byte) => !SKIPPED_BYTES.has(byte));
  return first === MARKUP_START;
}

/** Why the file named .xls is not an Excel 97–2003 workbook, or null when it starts as one. */
export function xlsContainerProblem(bytes: Uint8Array): string | null {
  if (startsWith(bytes, COMPOUND_FILE_SIGNATURE)) return null;
  if (isMarkup(bytes)) return "it is a web page or XML file saved with an .xls name, not an Excel 97–2003 workbook";
  if (startsWith(bytes, ZIP_SIGNATURE)) return "it is a zip package, as an .xlsx or .ods is; give it that extension to open it";
  return "it is not an OLE compound file, as an Excel 97–2003 workbook is";
}
