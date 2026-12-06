# feat: data profile in the presentSpreadsheet reply (#620)

Item 6 of #551. The reply already reports errors and explains the cells an agent names. This change adds what a person sees at a glance in a grid, and what pandas `describe()` / `info()` give.

## 1. Numbers written as text (always on)

- `src/core/textNumbers.ts`, pure, reads the sheets as written. A cell is reported when:
  - it is not a formula;
  - its text reads as a number by the engine's own reader (`parseNumericString`);
  - it is not a leading-zero code such as `007`.
- The engine keeps such a cell as text, as Excel does, so `SUM` / `AVERAGE` skip it in silence.
- The note names a few cells and counts the rest, as the error note does.

## 2. Profile on request: `profile: true` or a list of sheet names

- `src/core/profileRequest.ts` reads the argument. Anything else gets a line in the reply; it is never ignored.
- `src/core/columnProfile.ts` profiles one column's data cells (pure):
  - kind: number, date, text, logical, error, empty, or mixed with counts;
  - blanks, errors, formulas, distinct values;
  - for numbers: min, max and mean; for dates: earliest and latest; for text: the first distinct values.
  - A number is a date when its format is a date format, or when it was written as date text.
- `src/core/dataProfile.ts` profiles a calculated workbook (pure):
  - the used range is the bounding box of the cells that are not blank;
  - row 1 of that range is a header when it is all typed text and some cell below is not text;
  - problems: duplicate header names (ignoring case), and data under a blank header.
- `src/core/dataProfileNote.ts` writes the note, with caps:
  - columns per sheet;
  - quote length;
  - a hard character cap on the whole profile: columns are cut where they no longer fit, then sheets.
  - Whatever is cut is counted, never dropped silently.

## Decisions

- The profile is opt-in: a short workbook's reply stays as it was. Text numbers are always reported, as Excel's green triangle is always shown.
- A formula date with no date format counts as a number: telling it apart would need a second, formatted calculation.
- A sheet with no non-text cell below its first row gets no header, since the first row cannot be told apart from data.

## Tests

`tests/core/test_textNumbers.ts`, `test_columnProfile.ts`, `test_dataProfile.ts`, `test_profileRequest.ts`. Each covers normal and abnormal input. One check runs the engine itself, to confirm that every reported text-number cell calculates to text.
