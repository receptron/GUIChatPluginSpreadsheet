# CSV and TSV import and export (#1082)

## Goal

An agent loads a CSV or TSV file (or its text) into a sheet in one tool call instead of transcribing
every row into JSON cells; the person downloads the shown sheet as CSV.

## Import (tool call)

- A sheet in `sheets` may give `csv: { file?, text?, delimiter? }` in place of `data`.
  - `file`: a `.csv`, `.tsv` or `.txt` file under `artifacts/` in the workspace, read through the
    host's `files.artifacts` (the only workspace files a plugin can read). Its size is checked
    before it is read, and a file over the limit is refused with a sentence saying so.
  - `text`: the file's text, for a host without `files.artifacts` or data the agent already holds.
  - `delimiter`: `,` `\t` `;` or `|`; otherwise detected from the first record (a `.tsv` file is tab).
- The sheet's `data` is built from the rows before anything else reads the workbook, so validation,
  the reply's notes and the saved file see an ordinary sheet; no `csv` key is stored.
- Rows beyond a cell limit are cut, and the reply says how many rows were loaded out of how many.
- An unbalanced quote is read as Python's `csv` module reads it (the field runs to the end of the
  text), and the reply names the line it opened on.

### Parsing (pure, `src/core/csvParse.ts`)

RFC 4180 with the leniency of Python's `csv` reader (its defaults, `strict=False`):
quoted fields with doubled quotes, delimiters and line breaks inside quotes; a UTF-8 BOM dropped;
CRLF, LF and CR all end a record, mixed in one file; a final line break adds no record; an empty
line is an empty row; a quote inside an unquoted field is a literal character; text after a closing
quote is kept. Ragged rows are kept as they are.

### Typing (pure, `src/core/csvCells.ts`)

A field becomes the value a cell typed with that text holds in this engine (the cell editor's
`parseNonStringInput`, without its guess that `2/3` or `A1+1` is a formula):

| field | cell |
|---|---|
| empty | blank |
| plain number (`-1.5`, `2e3`) | number, read exactly as JavaScript and pandas read it (an export's shortest round-trip form comes back unchanged) |
| `TRUE` / `FALSE`, any case | logical |
| starts with `=` | formula, as Excel opens a CSV (the engine has no functions reaching the network or files) |
| apostrophe before `=` `+` `-` `@` tab CR | the text after the apostrophe (the export's guard) |
| a date (`2025-01-15`, `01/15/2025`) | the text, which the engine reads as a date, as the editor stores it |
| leading-zero code (`007`), a whole number with more digits than a number holds exactly (an ID) | text |
| anything else (`1,200`, `$5`, `25%`, `NA`) | text |

Convention followed: Excel's CSV open with Excel 365's *Automatic data conversion* options set to
keep data (leading zeros and long digit strings stay text), which is also what pandas `read_csv`
gives for those columns with `dtype=str`. Excel's default drops leading zeros and pandas' default
reads `007` as 7 and `NA` as missing; both lose data an agent cannot get back, so they are not
followed. Grouped, currency and percent texts stay text as in pandas; the reply's existing
"number written as text" note names them.

## Export (View)

- A CSV button beside the Excel download writes the shown sheet: calculated values, RFC 4180
  quoting (a field holding the delimiter, a quote or a line break is quoted, quotes doubled), CRLF
  line ends, rectangular rows, a UTF-8 BOM so Excel opens non-ASCII text correctly.
- Values: numbers in JavaScript's shortest round-trip form; a whole date as `yyyy-mm-dd` when the engine
  reads that text back as the same serial; a date or time with a time part as its number (date-and-time
  text stays text in the engine, so only the number reads back exactly); TRUE/FALSE; errors as their code; text as is.
- Formula-injection guard (OWASP): in the values export, text starting with `=` `+` `-` `@`, tab or CR (after
  any apostrophes) gets one leading apostrophe; numbers are never touched. The import takes exactly that
  apostrophe off and keeps the rest as text (text starting with `=` as the formula `="…"` giving it), so the
  export still imports back to the same values. Pure rule in `src/core/csvGuard.ts`.
- Shift+click writes formulas instead of their values (the title says so). The click handler is a factory in `src/vue/csvDownload.ts` so it is tested without a browser.
- Pure grid building in `src/vue/sheetCsv.ts`; writing in `src/core/csvWrite.ts` (shared with the
  TSV a copy writes).

## Verification

- Unit tests both directions: RFC 4180 cases, BOM, CRLF/LF/CR, TSV, delimiter detection, malformed
  input (unbalanced quotes, ragged rows, empty file, a huge field, mixed newlines).
- Round-trip property over generated grids with a printed seed: grid → CSV → parse → same grid.
- Python reference: `tests/tools/generate_csv_reference.py` writes generated CSV files with Python's
  `csv` writer and records `csv.reader`'s rows, and a `pandas.DataFrame.to_csv(index=False)` file with
  the frame's values; the tests compare the parser and the typed import to them.
- View wiring: vitest renders the View on the server and checks the button and its tooltip, checks
  the template binds its click to the handler, and calls the handler with a fake download. No browser check: this machine has no Chromium.
- Mutation check on the parser and typing rules.
