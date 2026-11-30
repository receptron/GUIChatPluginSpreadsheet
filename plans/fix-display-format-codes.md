# fix: a cell's display reads Excel's sections, colours and literals (#276)

## Problem

`formatNumber` showed Excel's built-in codes as the code itself (`[Red]0`, `0;[Red]-0`,
`#,##0.00;[Red]-#,##0.00`) or with `;@` left on a date. `isDateFormat` counted the `d` of `[Red]` as
a date part.

## Change

- `formatter.ts`
  - A code holding `;`, `[`, `]`, `_`, `"`, `\`, `@` or `*` is read by TEXT's reader: the date
    reader on the section the value falls in, else `formatWithPattern`.
  - When both decline (`[h]:mm`, `*` fill, a fraction), the display's own reading runs as before,
    on the code without its silent brackets (colours, `[$-409]`).
  - A plain one-section code takes exactly the old path, so its own defaults (`0%` → `50.00%`) stay.
  - `isDateFormat` decides from the first number section with its literal text removed.
- `formatSections.ts`: `withoutSilentBrackets`.
- `digitGrouping.ts`: `groupThousands` moved out of `formatter.ts`, so that
  formatter → textFormat → numberLayout does not import formatter back.

## Verification

- A differential of `formatNumber` and `isDateFormat` against main over generated codes, across
  several seeds: identical for every plain code. Codes with the characters above change, and I
  compared Excel's built-in codes by hand: every change is towards what Excel shows.
- `tests/engine/test_displayFormatCodes.ts`: the codes from the issue, the old readings that must
  stay, and two generated properties (a colour never changes what is shown; `code;@` shows what TEXT
  writes for `code`).
- The real app: a sheet with these formats, loaded in the demo.
