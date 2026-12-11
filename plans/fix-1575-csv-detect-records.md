# CSV delimiter detection counts records, not lines, with skipRows and header (#1575)

When no delimiter is given, the CSV import detects it on the first row the sheet takes: after `skipRows`, the
comment lines and the rows above the header. That row was found by counting physical lines
(`textFromFirstRowTaken`), while the rows themselves are taken by records (`csvRowsTaken`). A quoted field over
several lines therefore shifted the row inspected: `"t\nx,y,z"\nx;y\n1;2\n` with `header: 2` detected `,`
instead of `;`.

## Rule

A new pure file `src/core/csvDetect.ts`:

- `firstTakenWidth(text, delimiter, { skipRows, header, comment })`: the field count of the first row taken when
  the text is split by that delimiter, found by records in the order `csvRowsTaken` uses (skipRows records, then
  comment lines, then the rows above the header); 0 when the text ends first.
- `detectTakenDelimiter(text, options)`: the delimiter with the widest such row, the earlier of `, \t ; |` on a tie
  (as before). Each delimiter is judged on the row it would take itself, since where a quoted field starts, and so
  where a record ends, depends on the delimiter.

`csvParse.ts` exposes its line reader as a generator (`csvLines`) so detection stops at the first row taken
instead of parsing the whole text. `textFromFirstRowTaken`, `detectDelimiter` and `firstRecordWidth` go; their
tests move to the new function.

## Scope

Only detection changes, and only when `skipRows` or `header` is given; a given delimiter and a `.tsv` file are as
before. With neither option the first row taken is the first record after the leading comment lines, as before.

## Reference

pandas 3.0.5 `read_csv` with the C engine counts records for `skiprows` and `header`. A committed script
(`tests/tools/generate_csv_detect_reference.py`) records, for generated texts with quoted fields over several lines,
title rows and comment lines, the first row pandas takes with each delimiter. `read_csv(sep=None, engine="python")`
cannot be the reference for these texts: it skips physical lines before it sniffs, and sniffs one line with
csv.Sniffer, a different rule from the import's.

## Verification

- Old and new detection run side by side over generated inputs (seeded): identical whenever neither option is
  given; every changed answer has a quoted field over several lines in a record skipped or above the header.
- The pandas fixture test, a property test (the delimiter detected is the one whose own first row, as
  `csvRowsTaken` takes it, is widest; printed seed, `CSV_DETECT_SEED` to rerun), unit cases in both directions.
