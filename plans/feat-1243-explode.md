# feat: EXPLODE, a delimited list into one row per item (#1243)

Part of #1114. pandas `df.assign(c=df[c].str.split(sep)).explode(c)`, tidyr `separate_rows`.

- `EXPLODE(table, column, delimiter, [has_header], [ignore_empty])`: each row of the table once per item of its cell in `column`, the other cells repeated, rows in order.
- column: a 1-based column number, or (with has_header TRUE) a header that only one column has; anything else is `#VALUE!`.
- delimiter: one text or an array of them, read and matched as `TEXTSPLIT` reads its col_delimiter (same `pieces` code); none or an empty one is `#VALUE!`.
- An item keeps pandas' rules: `"a;;b"` gives an empty item, `""` and a blank stay one row, the items are text. ignore_empty TRUE drops the empty items; a cell with none left keeps its row with a blank there, as pandas keeps an empty list as one NaN row.
- has_header TRUE keeps the first row above the rest.
- An answer past the sheet's size is `#NUM!`, checked from the item counts before any row is built.

Decisions (the recommended option, recorded on #680):
- A number, logical or error in the column is kept whole as one row, as pandas `explode` keeps a scalar. pandas' `str.split` would turn it into NaN, losing the value.
- No match_mode argument: the delimiter matches case-sensitively, as pandas `str.split` does.

Name: `EXPLODE` is neither an Excel nor a Google Sheets function.

Files: `src/engine/functions/text-split-math.ts` (export the TEXTSPLIT cutter), `text-characters.ts` (export the delimiter reader), `table-reshape-math.ts` (`exploded`, pure), `table-reshape.ts` (arguments, registration), `tests/tools/generate_table_explode_reference.py` + fixture (pandas answers over generated tables), `tests/engine/test_tableExplodeReference.ts`, `tests/engine/test_tableExplode.ts` (rules both ways, arguments, generated properties), README, SYSTEM_PROMPT and its guard list.
