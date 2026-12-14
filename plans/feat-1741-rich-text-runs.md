# feat: rich text runs in a cell (#1741)

## Problem

Excel and Google Sheets let one text cell hold runs of differently styled text: a bold label then plain text, one
red word in a note. An opened .xlsx keeps such a cell's text but drops its runs, so the card draws it plain and the
Download writes it plain.

## Ground truth

- ECMA-376 Part 1 §18.4: a shared string `<si>` or an inline string `<is>` holds `<r>` runs, each with `<rPr>`
  (`b`, `i`, `u`, `strike`, `color`, `rFont`, `sz`, `vertAlign`, …) and `<t>`. Phonetic runs `<rPh>` are out of scope.
- openpyxl 3.1.5 `load_workbook(rich_text=True)`: reads runs back as `CellRichText` of `TextBlock(InlineFont, text)`.
  It produces the fixture (inline strings) and reads the plugin's Download back.
- Excel's own files store runs as shared strings: the import reads both forms. Excel 365 is not available here; the
  Excel-saved evidence is IronCalc's `example.xlsx` (saved by Excel for Mac, already vendored), whose shared string
  K15 holds three runs, read by openpyxl too.
- Google Sheets API `CellData.textFormatRuns`: a list of runs, each with its own format.

## Design

- **Stored form.** A cell keeps its plain text in `v` and gains `runs: [{ t, s? }]`, each `s` a run style. The joined
  run texts must equal the cell's text (`v`, or the `="…"` form a number-like text is stored as); otherwise the runs
  are not drawn and are named as a problem. Keeping `v` a plain value means formulas, CSV, search, sort and the engine
  see the joined text unchanged (as in Excel), with no engine change. The issue's example put the runs in `v`; that
  would make every reader of `v` (the sheet guard, the engine boundary, CSV and the editor) handle an array, so the runs
  sit beside `v` instead.
- **Run style.** The parts a run can carry: bold, italic, underline, strike, color, font, size, read through
  `readCellStyle`, so the readers are shared; any other part is dropped and named. A run's parts are laid over the
  cell's style, as Google Sheets' `textFormatRuns` are: a part left out is the cell's, and `bold: false` or the new
  `underline: "none"` takes the cell's off.
- **Editing.** The card's editor writes a new value and keeps only `s`, so typing over the cell replaces the runs with
  plain text, as in Excel. Runs that no longer join to the cell's text are not drawn and are named.
- **Import.** For each worksheet cell of type `s` (shared string) or `inlineStr`, read its `<r>` runs from the shared
  strings part or the cell's `<is>`, inside the cell style import. Excel reads a run's `<rPr>` as a whole font, so a run
  sets each part where its font differs from the cell's style (a plain run in a bold cell sets `bold: false`); an
  automatic colour over a coloured cell is black. A theme colour, superscript, an unreadable face and other parts no
  style holds are named in the style note.
- **Download.** A cell with runs is written as an inline string (`t="inlineStr"`, `<is><r><rPr>…</rPr><t>`): a run that
  sets parts gets the cell's font with its parts over it, a run in the cell's own font gets no `<rPr>`.
- **Card.** The cell's text is drawn as one span per run, each with the run's declarations, where the rendered text
  is exactly the runs' text. The cell's own underline and strike-through move onto the spans, since CSS cannot take a
  parent's line off a child.

## Tests

- Run reader: readable runs, each dropped part named, mismatched text, abnormal inputs (not an array, empty, a run
  without text, a wrong-type style).
- Import: inline and shared-string runs, each `rPr` part, theme colours, parts not kept, and a plain shared string.
- Download: the rewritten `<c>` and openpyxl's reading of the downloaded file (fixture + generator).
- Card: the spans drawn for runs, escaping, and runs left undrawn when the text does not match.

## Out of scope

- Phonetic runs (`<rPh>`), editing runs on the card, runs in a formula's answer.
