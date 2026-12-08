# feat: notes on cells (#1088)

## Goal

An agent (or a person editing the file) can attach a note to a cell: where a number came from, an
assumption, what to check. The card marks the cell and shows the note; Download to Excel writes it as
an Excel note; the tool reply can read it back.

## Shape

Same shape as cell styles (#1087) and conditional formats (#1086): a per-sheet optional list, read
leniently.

- `notes` on a sheet: `[{ "cell": "B3", "text": "Source: 2024 annual report", "author": "Analyst" }]`.
  Schema in `src/core/cellNoteSchema.ts`, referenced from `definition.ts`, plus one system-prompt sentence.
  A per-sheet list rather than a key on the cell: editing a cell's value in the mini editor or the JSON
  editor leaves its note alone, and a note can sit on a blank cell without inventing a cell object.
- Reading, `src/core/cellNotes.ts` (pure): each entry becomes `{ row, col, text, author? }`. An unreadable
  entry (not an object, a cell that is not one A1 cell on Excel's grid or names another sheet, text that is
  not non-empty text, an author that is not text, a second note on the same cell) is left out and named;
  the rest are kept. A workbook is never refused over a note.
- Reply: `src/core/cellNoteProblems.ts` names unreadable entries. An explained cell (`explain`) ends with
  its note, so an agent can read back a note a person wrote.
- Card: `src/vue/noteCells.ts` (pure, HTML text) gives each noted cell `data-note` and a tooltip (merged
  with an error cell's tooltip); a corner mark is drawn from `data-note`. The cell editor bar shows the note
  of the cell it is open on, so keyboard navigation reaches it too.
- Export: `src/vue/xlsxNotes.ts` (pure) puts each note on its SheetJS cell as a hidden comment (`c`), which
  SheetJS writes as an Excel note; a noted blank gets a stub cell, and a styled blank keeps its note.

- Rows and columns inserted or deleted (`axisEdit.ts`, from main): a note moves with its cell and goes
  with a deleted row or column (`src/core/cellNoteShift.ts`, pure), as conditional formats do.

## Tests

- `tests/core/test_cellNotes.ts`: valid and invalid entries both ways; generated entries never throw, each
  kept or named.
- `tests/core/test_explainCells.ts` / `test_execute.ts`: note in the explain reply; problems in the reply.
- `tests/vue/test_noteCells.ts`: marks, tooltips, escaping, error-cell merge.
- `tests/vue/test_xlsxNotes.ts`: written and read back with SheetJS, on values, formulas, blanks and styled
  blanks; generated notes round-trip.
- `tests/core/test_cellNoteShift.ts`: insert and delete on each axis; generated notes come back after an
  insert and the matching delete, and each lands on its moved cell.
- Browser: demo sample with notes; hover tooltip, editor-bar note, no console errors, download.
