# feat: import Parquet files (#1761)

## What

A sheet in a `presentSpreadsheet` call can give `parquet: { "file": "artifacts/…/x.parquet" }` in place of `data`,
alongside `csv` and `json`. The file is read through the host's `files.artifacts`, within the CSV import's size limit,
and its columns become the sheet: row 1 the column names, then a row per record, cut to the import's cell and row
limits with the reply naming the rows left out.

## Dependency

`hyparquet` (user decision on #1761): pure JavaScript, no dependencies of its own, read-only.

- Added with `yarn add hyparquet`.
- Loaded only by `import("hyparquet")` inside the Parquet loader, so no other path evaluates it.
- Listed in `vite.config.ts`'s `external`, as the QuickJS dependencies are. The plugin's dist never inlines it, and a
  host's bundler splits the dynamic import into its own chunk.
- Proof: dist sizes before and after (only the loader's own code is added), and a throwaway host app built with Vite
  against the new dist, whose entry chunk holds no hyparquet code.

## Cells

The columns the file stores, in its order. Each value:

- null → blank. A float NaN → blank, as pandas reads it as missing; ±Infinity → the text `inf` / `-inf`.
- bool → TRUE / FALSE.
- Integers (any width) → the number when its digits survive a double; otherwise its digits as text, as the CSV
  import keeps a 20-digit ID.
- float / double / float16 → the number. decimal → the nearest number (pandas' `float(Decimal)`).
- string → text, kept as written (`007`, `=x`); an empty string → blank, as a sheet holds no empty text.
- date → the date serial (days from 1899-12-30), shown `yyyy-mm-dd`.
- timestamp (any unit, with or without a time zone) → the serial of its UTC wall time to the millisecond, shown
  `yyyy-mm-dd h:mm:ss`. A zoned timestamp is shown in UTC: the sheet has no zones.
- A date or timestamp before 1900-03-01 (where Excel's serials leave the calendar) → its ISO text.
- time of day → the fraction of a day, shown `h:mm:ss`.
- binary → its bytes as lowercase hex text.
- list, struct, map → JSON text: numbers as numbers (an integer past a double as its digits in a string), dates and
  timestamps as ISO text, binary as hex.
- A type is read from what the file says, whether it marks a field with the converted type (as pyarrow does) or with
  the logical type alone. hyparquet decodes DATE, DECIMAL and JSON only from the converted type, so the import fills it
  in from the logical type before reading (`src/core/parquetConvertedTypes.ts`); an ENUM, by either type, is text.

## Refusals

Each refusal names the sheet, as the other importers do:

- a path that is not a `.parquet` file under `artifacts/`;
- no `files.artifacts` on the host;
- a missing file;
- a file over the size limit;
- a file that is not Parquet;
- a compression hyparquet cannot read without extra codecs (only uncompressed and Snappy are read; pyarrow writes Snappy
  by default);
- a sheet that also gives `data`, `csv` or `json`.

## Shared shell with the JSON import

The per-sheet wrapper and the sheets loop of `jsonImport.ts` move to `src/core/sourcedSheets.ts`; the JSON and
Parquet imports both use them. A sheet of the source becomes a sheet without the source's key, others and holes
pass as they are, and a problem names the sheet once. The JSON import must behave exactly as before: proved by
running the old file beside the new over generated calls (results, refusals and their causes compared), and the
properties kept as `tests/core/test_sourcedSheets.ts`.

## Scope

- Plugin side only: `src/core`. No engine changes, since engine PRs are frozen until #1756.
- SYSTEM_PROMPT is unchanged; the tool schema gains `parquet`.
- Left out:
  - reading a subset of columns;
  - extra compression codecs (`hyparquet-compressors`);
  - restoring a pandas index; a stored index column is a column like any other.

## Ground truth

`tests/tools/generate_parquet_reference.py` runs with pinned pyarrow 26.0.1 and pandas 3.1.2.

- It writes the fixtures under `tests/core/fixtures/parquet/`: a typed file per area, a seeded random table spread over
  several row groups, an uncompressed file, and a zstd file for the refusal.
- Each is read back with `pd.read_parquet(dtype_backend="pyarrow")`, and the expected cell is recorded for every cell.
- `tests/core/test_parquetImport.ts` loads each file through the importer and compares cell by cell. It prints the seed.
- The same files, with the DATE and DECIMAL converted types taken off their metadata, must give the same cells: the
  fixtures stand in for writers that leave the logical type alone.

## Verification

- Clean install: `rm -rf node_modules && yarn install --frozen-lockfile`, then the full gate.
- Bundle sizes before and after, and the host-app chunk check.
- docs/import-export.md gains a Parquet section.
