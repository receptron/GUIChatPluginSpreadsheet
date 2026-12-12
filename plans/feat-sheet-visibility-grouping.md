# Sheet visibility and row/column grouping (#1674)

Part of #1675.

## Goal

Keep a workbook's hidden sheets hidden and its outline (Group rows / Group columns) through the plugin and the .xlsx
round trip, and let an agent hide a sheet and group rows or columns with edit ops. How the View shows a hidden sheet
is left for a separate UI decision; this keeps the data.

## Ground truth

- ECMA-376 Part 1: `sheet@state` (`visible`, `hidden`, `veryHidden`, §18.2.19); `row@outlineLevel`, `row@collapsed`
  (§18.3.1.73); `col@outlineLevel`, `col@collapsed` (§18.3.1.13); `sheetFormatPr@outlineLevelRow` /
  `@outlineLevelCol` (§18.3.1.81). Levels run 0–7.
- Excel refuses to hide the last visible sheet, and allows outline levels up to 7.
- Google Sheets API `SheetProperties.hidden` and `AddDimensionGroupRequest` for the op shapes.
- A file the plugin writes is opened and saved again by LibreOffice headless (`soffice --convert-to xlsx`), and the
  result is committed as a fixture: the levels and the hidden sheet survive. LibreOffice has no very hidden state (it
  saves one as hidden) and works a group's collapse out from its hidden rows, so it drops the `collapsed` mark.
- Excel's own `state="hidden"` is read from `example.xlsx` (saved by Excel).

## Design

1. **Sheet field `hidden`**: `true` (Excel's Hide) or `"veryHidden"` (only VBA shows it again); left out or `false`
   is visible. Read by a pure `sheetVisibility.ts`; an unreadable value is named in a create's notes and read as
   visible.
   - Import: SheetJS's `Hidden` (1, 2) becomes the field; the reply no longer says hidden sheets are shown, it names
     them as kept hidden. ODS goes through the same path.
   - Export: `Workbook.Sheets[i].Hidden`. A workbook whose every sheet is hidden is written with its first sheet shown
     (Excel cannot open one with none).
   - Edit: `setSheet` takes `hidden` (true, "veryHidden", false or null). Hiding the last visible sheet, or deleting
     the last visible one, is refused.
2. **Outline on `rows` and `columns` entries**: `level` (an integer 0–7; 0 is no group, and a later entry's 0 or `collapsed: false` clears an earlier one's) and `collapsed` (boolean, set
   on the summary row below or column right of a collapsed group, as Excel writes it; the group's rows themselves
   are `hidden`). `AxisParts` carries both, so the existing layout reading, overlapping-entry resolution and row
   or column insertion and deletion carry them.
   - Import: `outlineLevel` and `collapsed` read from each `<row>` and `<col>` (xlsxRowLayout.ts,
     xlsxLayoutMarkup.ts).
   - Export: SheetJS writes `outlineLevel` from `!rows` / `!cols` `level`; the sheet XML patch adds `collapsed`,
     `sheetFormatPr`'s `outlineLevelRow` / `outlineLevelCol`, and removes the `level` attribute SheetJS also writes on
     `<col>`, which CT_Col does not have.
3. **Ops** `groupRows` / `groupColumns`: `range` as `insertRows` takes it (`Model!5:20`, `Model!B:D`). Each row or
   column of it goes one outline level deeper, as Excel's Group; refused past level 7.

The SYSTEM_PROMPT is frozen (#1274); the sentence it would gain is posted there.

## Verification

- Pure rules in both directions: sheet visibility values, outline parts on entries, markup reading, the patch.
- Round trip: sheets → `xlsxBytes` → import gives the same `hidden`, `rows` and `columns`, on generated layouts with a
  printed seed.
- LibreOffice headless: a file the plugin writes, converted by LibreOffice, read back with the same states and levels.
- Ops: examples, refusals (last visible sheet, level 7), and the tool call.
