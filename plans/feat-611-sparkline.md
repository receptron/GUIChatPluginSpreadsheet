# SPARKLINE: a chart inside a cell (#611, #551 item 7)

## Value
Google's documentation does not say what a sparkline cell holds. The cell shows no text, so the formula answers `""`:
- `LEN` reads 0;
- `&` joins nothing;
- `ISBLANK` reads FALSE, because the cell holds a formula.

## Engine
- `functions/sparkline-math.ts`, pure:
  - reads the options table: rows of name and value, exactly two columns;
  - reads the data into the series that is drawn, applying the `empty` and `nan` rules.
- `functions/sparklineColor.ts`, pure: a colour is either a `#rgb`/`#rrggbb` hex code or a CSS colour name, or else it is nothing. A colour is the only text an option carries into the picture.
- `functions/sparkline.ts` is the handler:
  - an error in the data argument, or in an option cell, is the answer;
  - an unknown `charttype`, or options not two columns wide, is `#VALUE!`;
  - otherwise it hands the chart to `FunctionContext.drawSparkline` and answers `""`.
- The calculator keeps the last chart drawn for each formula cell. It reports the chart in `CalculatedSheet.sparklines` only where the cell's value is `""`, so `=LEN(SPARKLINE(A1:A3))` draws nothing.

## Options
- Names are matched case-insensitively, and an unknown name is ignored.
- A known option with a value it cannot use keeps its default, except `charttype`, which must be one of Google's four.
- The options are Google's documented ones:
  - `charttype`
  - `color`, `linewidth`
  - `xmin`, `xmax`, `ymin`, `ymax`, `max`
  - `rtl`, `empty`, `nan`
  - `color1`, `color2`, `negcolor`, `lowcolor`, `highcolor`, `firstcolor`, `lastcolor`
  - `axis`, `axiscolor`
- Defaults: `empty` and `nan` are both `ignore`. Google gives no default for either.
- Only a reference has blank cells (`isCellEmpty`). A formula answering `""`, or `""` in an array, is text, so `nan` decides it.

## View
- `vue/sparklineSvg.ts`, pure, turns the chart into an SVG string:
  - line: a polyline;
  - column and winloss: rects, with an axis optional;
  - bar: stacked segments that alternate `color1` and `color2`;
  - `rtl` mirrors the chart.
- A column's colour, by priority: first or last, then high or low, then negative, then `color`.
- The default colours are CSS classes that read the card's variables, so they follow the light and dark themes. A colour the user gives becomes an inline `style`.
- Numbers are written fixed-point. A value that is not finite is dropped.
- `vue/sparklineCells.ts` puts each SVG into its cell's `<td>` by the cell's id.

## Excel download
The download writes every cell as text (#612), so a SPARKLINE cell becomes its formula's text. Excel has no SPARKLINE function: its sparklines are a cell-group feature. The README says so.

## Verification
- `node:test` for the option reading, colours, series, geometry and cell injection, in both directions (bad inputs included).
- Engine tests through the calculator.
- Headless Chromium screenshots of the demo in the light and dark themes, with no console errors.
