# feat: DROPDUPLICATES and MELT from pandas (#647)

Part of #551: reshaping operations an analysing agent reaches for in pandas.

- `DROPDUPLICATES(table, [columns], [keep], [has_header])`: pandas `drop_duplicates(subset, keep)`. columns are 1-based numbers (all when left out); keep `"first"` / `"last"` / `"none"` or FALSE; has_header keeps the first row above. Comparison is pandas': exact text, type kept apart (Excel's UNIQUE ignores case). Nothing kept is `#CALC!`, or the header alone.
- `MELT(table, id_columns, [var_name], [value_name])`: pandas `melt`. First row is the header; id_columns a count of leading columns or header names; output ordered column by column, as pandas. Blank cells stay blank (pandas NaN).

Files: `src/engine/functions/table-reshape-math.ts` (pure rules), `table-reshape.ts` (arguments, registration, Lookup & Reference), `tests/engine/test_tableReshape.ts` (pandas answers with the command in the header, sheet-level argument cases, generated properties), README "Reshaping, from pandas" and the Lookup & Reference list.
