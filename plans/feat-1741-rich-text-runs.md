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
  shared-string form is covered by a fixture built to §18.4 and read back by openpyxl.
- Google Sheets API `CellData.textFormatRuns`: a list of runs, each with its own format.

## Design

- **Stored form.** A cell keeps its plain text in `v` and gains `runs: [{ t, s? }]`, each `s` a run style. The joined
  run texts must equal the cell's text (`v`, or the `="…"` form a number-like text is stored as); otherwise the runs
  are not drawn and are named as a problem. Keeping `v` a plain value means formulas, CSV, search, sort and the engine
  see the joined text unchanged (as in Excel), with no engine change. The issue's example put the runs in `v`; that
  would make every reader of `v` (the sheet guard, the engine boundary, CSV and the editor) handle an array, so the runs
  sit beside `v` instead.
- **Run style.** The parts a run can carry: bold, italic, underline, strike, color, font, size. Read through
  `readCellStyle`, so the readers are shared; any other part is dropped and named.
- **Editing.** The card's editor writes a new value and keeps only `s`, so typing over the cell replaces the runs with
  plain text, as in Excel. Should runs survive an edit by some other path, a text that no longer matches them leaves
  them undrawn.
- **Import.** For each worksheet cell of type `s` (shared string) or `inlineStr`, read its `<r>` runs from
  `xl/sharedStrings.xml` or the cell's `<is>`. A run's `rPr` is read as a `<font>` is read for a cell format; a part
  no run style holds (superscript, outline, a theme font) is named in the style note.
- **Download.** A cell with runs is written as an inline string (`t="inlineStr"`, `<is><r><rPr>…</rPr><t>`).
- **Card.** The cell's text is drawn as one span per run, each with the run's declarations.

## Tests

- Run reader: readable runs, each dropped part named, mismatched text, abnormal inputs (not an array, empty, a run
  without text, a wrong-type style).
- Import: inline and shared-string runs, each `rPr` part, theme colours, parts not kept, and a plain shared string.
- Download: the rewritten `<c>` and openpyxl's reading of the downloaded file (fixture + generator).
- Card: the spans drawn for runs, escaping, and runs left undrawn when the text does not match.

## Out of scope

- Phonetic runs (`<rPh>`), editing runs on the card, runs in a formula's answer.
