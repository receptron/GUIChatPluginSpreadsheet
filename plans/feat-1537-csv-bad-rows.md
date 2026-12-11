# CSV loading reports rows with the wrong field count; `comment` and `skipFooter` (#1537)

Part of #1522. A CSV row with more or fewer fields than the header loads silently, and there is no way to
leave out `#` comment lines or a trailing "Total" line.

## Shape

`csv: {…, "comment": "#", "skipFooter": 1}`, named as pandas `read_csv` names `comment` and `skipfooter`.
The load note names the rows whose field count differs: `Row 4 of the file has 4 fields where the header has 3.`

## Rules (ground truth: pandas 3.0.5 `read_csv`)

- **Row numbers** count records of the file from 1, as pandas' "Expected 3 fields in line 4" does: a quoted field
  over several lines is one row; blank and comment lines count; skipped rows count.
- **Field count** is compared with the header's (or, without a header, with the first row taken). Rows still
  load as before (cells kept, short rows blank to the right); the note names them, the first few and a count.
  An empty line is not reported.
- **comment**: one character. A line starting with it is left out entirely (pandas' C engine); elsewhere outside
  quotes it ends the line's fields; inside quotes, and right after a closing quote, it is text, as the C engine
  reads it. Lines are skipped by `skipRows` before comment lines are left out; `header` counts after.
- **skipFooter**: the last N rows are left out, after trailing empty and comment lines, as pandas leaves out
  blank lines before counting the footer.

## Files

`csvParse.ts` (comment-aware reading, row kinds), `csvRowsTaken.ts` (skip, comments, header, footer, with each row's
file number), `csvFieldCounts.ts` (rows whose count differs, and the sentence), `csvOptions.ts`, `csvImportNote.ts`,
`csvImport.ts`, the schema. Fixtures from `tests/tools/generate_csv_rows_reference.py`.
