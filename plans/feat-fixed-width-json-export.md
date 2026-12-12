# Fixed-width text import and JSON / JSON Lines export (#1673)

Part of #1675. Ground truth: pandas 3.1.2 `read_fwf` and `DataFrame.to_json(orient="records")` with and without
`lines=True`, run through `uv run --with pandas==3.1.2` from committed generator scripts under `tests/tools/`.

## Import: `csv.fwf`

A `csv` sheet takes `fwf` to read fixed-width text in place of delimited text:
`{"file": "artifacts/stmt.txt", "fwf": {"colspecs": [[0, 8], [8, 20], [20, 32]]}}`.

- `colspecs`: half-open `[from, to)` character spans, `to` null for the rest of the line, as `read_fwf` takes them;
  `widths`: contiguous widths from the line start; `"infer"` (also the default, as in pandas) finds the columns
  from the first `inferRows` lines (pandas `infer_nrows`, default 100) after `skipRows`: every character that is not
  a space, tab or line break, in any of those lines with its comment cut off, marks its column; each run of marked
  columns is one field.
- A field is the line's characters in its span, counted in code points as Python counts them, with spaces, tabs
  and line breaks stripped from both ends.
- `comment` applies to fields as pandas' Python parser applies it: the first field holding the character is cut
  there and the fields after it are empty.
- A line whose fields are all empty is left out, as `read_fwf` leaves it out; it counts for `skipRows` but not for
  `header`, in pandas' order.
- `skipFooter` counts the file's last lines, empty ones too, as pandas' Python engine cuts them before dropping empty
  lines. Every other `csv` option (encoding, decimal, thousands, naValues, skipRows, header) reads the rows as it
  reads delimited rows; `delimiter` is refused with `fwf`.
- Pure rules in `src/core/fixedWidth.ts` (split, infer) and `src/core/fixedWidthOptions.ts` (the request).

## Export: `.json`, `.jsonl`, `.ndjson`

An `export` entry for a `.json` file writes one sheet as `to_json(orient="records")`, and `.jsonl` / `.ndjson` as
`to_json(orient="records", lines=True)`: row 1 gives the keys, each row below one record.

- Numbers as `to_json` writes them at its default `double_precision` (10): ujson's fixed-point form below 1e16 and
  `%.10g` above it or below 1e-15. A whole number within JavaScript's safe integers is written as an integer, as
  pandas writes an integer.
- A cell shown as a date is its milliseconds since 1970, `to_json`'s default `date_format="epoch"`.
- Text is escaped as `to_json` escapes it (`force_ascii`, `\/`); a blank cell is `null`; an error is its code as text;
  formulas give their values.
- Row 1 must name every column once: a blank or repeated name is refused, as pandas refuses repeated names.
- A JSON export is never written under `artifacts/spreadsheets/` (folded for case and Unicode form), where saved
  workbooks are kept.
- Every export file is made before the workbook (or its edit) is written, so a refused JSON export writes nothing.
- Pure rules in `src/core/jsonExport.ts` (numbers, strings, records); the sheet's typed values in
  `src/vue/sheetJson.ts`, beside `sheetCsv.ts`.

## Tests

- Rules in both directions: specs, widths, infer, comments, empty and malformed requests; numbers at each branch
  boundary, escapes, refusals.
- Generated fixed-width files and generated tables, compared with pandas fixtures cell for cell and text for text,
  with a printed seed for the TypeScript-side properties: the JSON export read back by the `json` loader gives the
  sheet's table.
