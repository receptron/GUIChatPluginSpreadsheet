# feat: DROPNA and DUPLICATED from pandas (#1110)

Part of #680: table cleaning an analysing agent reaches for in pandas.

- `DROPNA(table, [columns], [how], [has_header])`: pandas `dropna(subset, how)`. columns are 1-based numbers as in `DROPDUPLICATES` (all when left out); how is `"any"` (the default, drop a row with a missing cell) or `"all"` (drop a row whose chosen cells are all missing), in any case; has_header keeps the first row above. A missing cell is what `FILLNA` fills: a blank (or `""`) or `#N/A` (pandas' NaN); another error is a value and stays. Nothing kept is `#CALC!`, or the header alone.
- `DUPLICATED(table, [columns], [keep])`: pandas `duplicated(subset, keep)`, a column of TRUE / FALSE, one per row. Rows compare as `DROPDUPLICATES` compares them; keep is `"first"` (the default), `"last"` or `"none"` / FALSE (every row of a repeated key is TRUE). So `DROPDUPLICATES(t, c, k)` is `FILTER(t, NOT(DUPLICATED(t, c, k)))`.

Decisions (the recommended option, recorded on #680):
- `#N/A` is missing as well as a blank, as `FILLNA` reads it; other errors are kept rather than failing the call, as `DROPDUPLICATES` keeps them.
- `DUPLICATED` takes no has_header (the issue's signature): a flag column has no header to write, and the property above holds without one.

Files: `src/engine/functions/table-reshape-math.ts` (pure rules), `table-reshape.ts` (arguments, registration under Lookup & Reference), `tests/tools/generate_table_clean_reference.py` + `tests/engine/fixtures/table-clean-reference.json` (pandas answers over generated tables), `tests/engine/test_tableCleanReference.ts`, `tests/engine/test_tableClean.ts` (rules both ways, arguments, the DROPDUPLICATES property over generated tables), README, SYSTEM_PROMPT and its guard list.
