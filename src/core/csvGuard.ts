// The CSV formula-injection guard (OWASP): exported text that a spreadsheet would run as a formula is
// written behind an apostrophe, and the import reads that apostrophe back off as "this is text". Pure.

const APOSTROPHE = "'";
// Text a spreadsheet reads as a formula or command: these first characters, after any apostrophes
// (so text that already starts with apostrophes gets one more and reads back unchanged).
const NEEDS_GUARD = /^'*[=+\-@\t\r]/;
const GUARDED = /^'+[=+\-@\t\r]/;

/** Exported text with an apostrophe in front when a spreadsheet would read it as a formula. */
export const guardedCsvText = (text: string): string => (NEEDS_GUARD.test(text) ? APOSTROPHE + text : text);

/** The text a guarded field stands for (one apostrophe taken off), or null when the field is not guarded. */
export const unguardedCsvText = (field: string): string | null => (GUARDED.test(field) ? field.slice(APOSTROPHE.length) : null);
