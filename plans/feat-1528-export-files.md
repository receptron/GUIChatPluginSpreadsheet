# Write the workbook or a sheet to a file from the tool call (#1528)

Part of #1522. An agent that cleaned a CSV or built a report cannot hand back `clean.csv` or `report.xlsx`:
only the View's Download buttons write files. This adds an `export` argument to the create and the edit call.

## Shape

`"export": [{"file": "artifacts/out/clean.csv", "sheet": "Clean"}, {"file": "artifacts/out/report.xlsx"}]`

- `.xlsx`: the whole workbook, through the same function the Excel button uses, so the bytes are the
  Download's for the same workbook (the card opened fresh: each sheet's opening filter view, dates in the
  workbook's own order, else month first as the `en` card does).
- `.csv`: one sheet, as the CSV button writes it (values, byte-order mark, RFC 4180 quoting). `sheet` names
  it (Excel's case-insensitive match); it may be left out only when the workbook has one sheet.
- `sheet` on an `.xlsx` is refused: the file is the workbook, and a one-sheet copy would break formulas that
  read other sheets.

## Confinement

Paths are checked as the reads are (`paths.ts`): a workspace-relative path under `artifacts/`, no empty,
`.`/`..` or backslash segment, written only through the host's `files.artifacts`, which resolves under the
artifacts root. Only the extensions `.xlsx` and `.csv` are accepted, so an export can never replace a saved
workbook (`.json`). Everything is checked before anything is written: the form, the paths, duplicate files in
one call, the sheet names (an edit checks them before the edited workbook is written).

## Rules in pure files

- `src/core/exportRequest.ts`: the `export` argument read into requests, or the sentence saying what is wrong.
- `src/core/exportTargets.ts`: each request resolved against the workbook's sheet names.
- `src/core/exportNote.ts`: the reply's sentence about the files written.
- Writing (`src/core/exportFiles.ts`) loads the writers with a dynamic import, as the xlsx reader loads
  SheetJS only when a call opens a file.

## Verification

- Unit tests of the three pure files, both directions (normal; empty, wrong type, traversal, wrong
  extension, duplicates, unknown sheet, too many).
- Through the real entry (`pluginCore.execute`) with an in-memory `files.artifacts`: create and edit, happy
  path and refusals, nothing written on a refusal.
- The written `.xlsx` equals the bytes of the Download's writer for the same workbook; the Download path is
  routed through the same function and shown to give the same bytes as `XLSX.writeFile` did.
- The written `.csv` reads back to the same values through the plugin's own `csv` loader, and pandas
  `read_csv` / `read_excel` read the files to the sheet's values (`uv run --with pandas==3.0.5`).
