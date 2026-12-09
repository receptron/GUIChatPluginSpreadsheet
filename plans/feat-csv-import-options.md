# feat: CSV import options (#1228)

Part of #1114.

## Goal

`csv: {...}` reads files the way pandas `read_csv(encoding=, decimal=, thousands=, na_values=, skiprows=, header=)` does, and the reply says what was detected.

## Options

- `encoding`: any label the platform `TextDecoder` knows (`shift_jis`, `utf-8`, `windows-1252`, `euc-jp`, …), plus Python's names `cp932` / `utf-8-sig`. Left out, it is detected: a UTF-16 or UTF-8 byte-order mark, else UTF-8 when the bytes are valid UTF-8, else Shift_JIS (CP932) when they are valid Shift_JIS, else UTF-8 with the bad bytes replaced. Only for `csv.file`; refused with `csv.text`.
- `decimal`: `"."` (default) or `","`.
- `thousands`: a group separator (`,` `.` space, apostrophe, no-break spaces); must differ from `decimal`. Groups must be of three digits (stricter than pandas, so a version such as `1.2.3` stays text).
- `naValues`: strings that mark a missing value; a field equal to one is an empty cell.
- `skipRows`: leading CSV rows left out (a title, notes above the table).
- `header`: the row (counted after `skipRows`) holding the column names; rows above it are left out and its fields stay text (a year heading stays a heading).

## Design

- The file is read with `FileOps.readBytes`, bounded by `stat` before the read and by the length after it (as the xlsx import does), and decoded with `TextDecoder` — no new dependency.
- Pure rules in their own files: decoding (`csvDecode.ts`), the options a request asks for (`csvOptions.ts`), numbers written with a decimal comma or group separators (`csvNumbers.ts`), the reply sentences (`csvImportNote.ts`).
- A field the options do not read as a number but which the engine would read as one (`1.5` under a decimal comma, a header `2024`) is stored as the formula giving that text, as the import already does for text starting with `=`.
- With no options, a UTF-8 file or a `csv.text` loads exactly as before. A file that is not UTF-8 is now decoded instead of garbled.
- Detected, not applied: when no `decimal` is given and fields look like decimal-comma numbers, the reply says so and names the option.
- Hook for workbook locale settings (#1236): the number reading takes a default `{ decimal, thousands }` that a workbook locale can supply later.

## Verification

- Old-vs-new differential over generated CSVs with no options (whole sheets and notes compared).
- A fixture written by pandas (`tests/tools/generate_csv_options_reference.py`): bytes in Shift_JIS / UTF-8 with and without a BOM, decimal comma, thousands, NA markers, skipped rows, header, and the frame pandas reads; the test loads the same bytes and compares cell by cell.
