# Conditional formats (#1086)

A sheet gains an optional `conditionalFormats` list beside `name` and `data`: highlight rules, colour
scales and data bars, highest priority first. The tool writes them, the saved workbook keeps them (they
are part of the sheet object), the View draws them over each cell's style (#1087), and Download to Excel
writes them as Excel conditional formats.

## Vocabulary

Each rule has `range` (A1 on its own sheet; `B:B` reaches the sheet's last row) and `type`:

- `cellValue` (`operator` `> >= < <= = <> between notBetween`, `value`, `value2`; a value may be a formula `=$B$1`)
- `formula` (true for the range's top-left cell; relative references move per cell, as Excel moves them)
- `containsText` (`text`, without case)
- `top` / `bottom` (`rank`, default 10; `percent`), `aboveAverage`, `belowAverage`, `duplicate`, `unique`
- `colorScale` (`colors`: two or three, red-yellow-green by default; `stops`: one threshold per colour,
  lowest / 50th percentile / highest by default)
- `dataBar` (`color`, `min`, `max`)

A threshold is `min`, `max`, `number`, `percent` (of the way from lowest to highest) or `percentile`
(PERCENTILE.INC). Highlight rules draw `style`: `fill`, `color`, `bold`, `italic`. `stopIfTrue` keeps
lower rules off a cell the rule holds for.

## Order

Excel's: every rule that holds draws; where two set the same part, the higher one wins; a holding
`stopIfTrue` rule stops every rule below it on that cell. A rule's look wins over the cell's own style,
and a rule's text colour over the number format's colour.

## Pieces

- `src/core/conditionalFormat.ts` (pure): reads the rules; an unreadable rule is left out and named, the
  workbook never refused.
- `src/core/ruleFormula.ts` (pure): a rule's formula moved to each cell; cell-value and text rules as the
  formulas Excel stores for them.
- `src/core/rangeRules.ts` (pure): top/bottom, averages, duplicates, thresholds, scale colours, bar shares.
  Only numbers count for the numeric rules; text, TRUE/FALSE, blanks and errors are skipped.
- `src/core/ruleTests.ts`: formula, cell-value and text rules answered by the engine: one scratch sheet
  per rule with the moved formula at each cell, so ROW()/COLUMN() read where the cell is and the
  workbook's own functions are callable. TRUE or a non-zero number holds.
- `src/core/conditionalLooks.ts` (pure): the per-cell combination in priority order with stopIfTrue.
- `src/core/styleMerge.ts` (pure): a cell's style under a rule's look.
- `src/vue/useConditionalLooks.ts`, `styledCells.ts`, `cellStyleCss.ts`: the looks drawn as inline CSS; a
  data bar as a fading gradient.
- `src/vue/xlsxConditionalFormats.ts` (pure, XML text): `<dxf>`s in `styles.xml` and `<cfRule>`s in each
  sheet, placed where CT_Worksheet orders them. A rule whose formula Excel could not read is left out of
  the file.
- `src/core/conditionalFormatSchema.ts`: the tool schema; `definition.ts` only references it.
- The tool reply names rules it could not read.

## Tests

Both directions for reading; overlapping rules, priority and stopIfTrue; rules over blanks, errors and
text; engine answers compared with Excel's comparison over generated values; the whole-sheet pass
compared with each rule decided alone over generated rule lists; top/bottom and percentile thresholds
against their documented definitions over generated ranges (seeds printed). Export checked by XML
assertions and a LibreOffice render; the View checked in a browser.
