# Sort by a custom order and by cell colour (#1750)

Part of #1724. The `sort` edit op orders rows by values only, ascending or descending. Excel's Sort dialog
also orders by a custom list (Low, Medium, High) and puts the cells of a chosen fill or font colour on top
or at the bottom. Google Sheets' `SortSpec` has the colour form (`backgroundColorStyle` /
`foregroundColorStyle`). All of this is plugin-side; `src/engine` is not changed (it is being split out,
#1554). Its existing exports (`sortTableBy`, `cellIdentity`) are used as they are.

## The op

A level of `by` takes at most one of:

- `order`: a non-empty list of texts, numbers or logical values. Cells matching an entry come first, in
  the list's order. Text is matched without regard to case, numbers and logical values exactly, and a
  number never matches a text. "Matching" is UNIQUE's equality (`cellIdentity`), which is how SORTBY
  compares. The other cells follow in value order, as a plain level orders them. A blank cell comes last.
  With `descending`, the list runs backwards and the rest follow in descending value order, still
  after it. A blank cell still comes last.
- `fill`: a colour, written as a cell style writes one (`#rgb`, `#rrggbb` or a colour name). Cells whose
  own style has that fill come first, and the rest keep their order. With `descending`, they come last
  instead (Excel's "On Bottom"). A blank cell is compared by its style like any other cell.
- `color`: the same, by the style's text colour.

Only the cell's own style is compared, never a conditional format's colour. Excel sorts by both; the docs
state the difference. A cell with no colour in its style matches no colour, not even black or white.
Excel also tells "Automatic" apart from an explicit black.

Refused, with the level named: `order` not a list, empty, or holding something else (an object, null);
a colour that `readColour` does not read; two of `order`, `fill` and `color` on one level.

## Design

- `sortEdit.ts`: `SortKey` gains an optional `rank`: `{ order: CellValue[] } | { fill: StyleColour } |
  { color: StyleColour }`. `SortReading` gains `styleAt(row, col)`. `sortedOrder` turns each key into
  `sortTableBy` levels:
  - a plain key: the value level, as now;
  - `order`: a rank level (the entry's position, the list reversed when descending, or the list's length
    for a cell matching none), ascending, blanks flagged; then the value level in the key's direction;
  - a colour: a rank level (0 for a match, 1 otherwise; reversed when descending), no blanks.
  The ranks are pure functions in a new `sortRank.ts`, so they can be tested without a workbook.
- `sortRequest.ts`: reads `order` / `fill` / `color`, and refuses as above.
- `sortPlan.ts`: the reading's `styleAt` reads `readCellStyle(cell.s)`. `sortChange` names the form:
  `by C in a custom order`, `by C with fill #ffff00 on top`, `by C with text colour #ff0000 at the bottom`.
- `definition.ts`: the `by` item schema gains `order` (an array of string / number / boolean) and
  `fill` / `color` (string). The tool description's sort sentence gets one example. SYSTEM_PROMPT is not
  touched.
- Docs: `docs/edit-ops.md` (the `sort` section) and the README's sort line, if it lists the fields.

## Tests

- `sortRank.ts` in both directions: matching by case, number versus text, logical values, errors and
  blanks; an empty list and duplicate entries; colours by hex form and name.
- `sortKeysOf` refusals: each malformed field, and two forms on one level.
- The op through `applyWorkbookEdits`: an `order` level followed by a plain level, a fill on top and at the
  bottom, the change phrases, and a conditional format's colour ignored.
- Ground truth: pandas 3.1.2 `sort_values(kind="stable", na_position="last")` over generated tables, with
  a rank column taken from an ordered `Categorical`'s codes (the custom order) or a colour match. It is
  written by `tests/tools/generate_sort_order_reference.py` to a fixture, which a test compares id for id.
  As in the existing sort reference, text is lower case in the cells (pandas compares by code point),
  and the order lists use mixed case to exercise matching without regard to case.
- A cross-check that `cellIdentity` equality agrees with `compareCellValues(...) === 0` on generated cell
  values, since the rule rests on it.
