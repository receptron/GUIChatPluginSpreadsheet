# feat: conditional formatting icon sets (#1493)

## Goal

A conditional format rule `{"type": "iconSet", "icons": "3Arrows", "stops": [...], "reverse", "showValue"}`
drawn on the card as Excel draws its icon sets and written to the .xlsx as `<cfRule type="iconSet">`.

## Rules (Excel's documented behaviour)

- The 17 icon sets Excel offers by name (`3Arrows` … `5Quarters`), each a list of icons from the
  lowest band to the highest; `3TrafficLights1` when left out, as Excel's own default.
- `stops`: one threshold per icon above the lowest, low to high, of type number, percent (of the way
  from the lowest to the highest number, as the other rules) or percentile (PERCENTILE.INC), each
  inclusive unless `"gte": false`. Left out: Excel's equal percent bands (33/67, 25/50/75, 20…80).
- A number takes the icon of the highest threshold it reaches, tested from the top down; below all,
  the lowest icon. Blanks, text, logicals and errors get none. `reverse` turns the order over;
  `showValue: false` hides the value.
- Rules combine in priority order as the others do: a higher rule's icon wins, a lower one's fill or
  data bar stays.

## Files

- `src/core/iconSets.ts`: the sets, default stops, and the band rule (pure).
- `src/core/conditionalFormat.ts`, `conditionalFormatSchema.ts`: reading the rule; the tool schema.
- `src/core/conditionalLooks.ts`: the icon in a cell's look.
- `src/vue/iconSvg.ts`, `src/vue/cellStyleCss.ts`, `src/vue/styledCells.ts`: the icon as an inline
  SVG background at the cell's left (beside a data bar when both apply).
- `src/vue/xlsxConditionalFormats.ts`: `<iconSet iconSet= reverse= showValue=>` with a 0 percent
  floor `cfvo` and one `cfvo` per threshold (`gte="0"` when strict).
- Sample "Conditional Formats" gains an icon set; README documents the rule.

## Verification

- `tests/core/test_iconSets.ts`: the documented bands on worked examples, gte, percentiles, reverse,
  non-numbers, every set's size and defaults, reading and refusing rules, CSS, SVG, the xlsx XML,
  and a seeded property of the band rule.
- The downloaded sample opened in LibreOffice (headless render) shows the same icons; the card in a
  browser shows them with no console error (screenshots in the PR).
