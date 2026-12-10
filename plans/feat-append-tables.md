# feat: APPEND (#1494)

## Goal

`APPEND(table1, table2, …, [join])` = pandas 3.0.5 `pd.concat([df1, df2, …], join="outer"|"inner",
ignore_index=True)` over tables whose first row is the header: the rows of each table, one under
another, lined up by header name rather than by position (Power Query's Append).

## Rules

- Headers match by their exact value, as pandas matches labels: text case-sensitive, the number 1
  apart from the text "1"; blank headers are one name.
- join "outer" (the default): the union of the headers in the order they are first seen; a column a
  table lacks is blank in its rows. join "inner": only the headers every table has, in the first
  table's order. join is read in any case; another word is `#VALUE!`.
- The last argument is join when it is one value (a text, not a reference or array); otherwise every
  argument is a table, as `VSTACK`'s are.
- Tables with the same header row in the same order stack as they are, repeated headers included,
  as pandas does. Otherwise a table that repeats a header is `#VALUE!`, as pandas refuses to
  re-index it.
- Cells pass through as they are (errors included, as pandas carries any value). An inner join with
  no shared header is `#CALC!` (pandas' empty frame). An answer that would not fit on the sheet is
  `#NUM!`.

## Files

- `src/engine/functions/append-math.ts`: the rules.
- `src/engine/functions/append.ts`: argument reading and registration (spills).
- `src/engine/functions/index.ts`: import. README: a paragraph and the name in the list.

## Verification

- `tests/tools/generate_append_reference.py` (pandas 3.0.5, `uv run`) writes
  `tests/engine/fixtures/append-reference.json`: worked examples and generated tables with shuffled,
  missing and extra headers, both joins, repeated headers, blanks and mixed values.
- `tests/engine/test_appendReference.ts`, `tests/engine/test_append.ts` (arguments, errors, seeded
  properties).
- SYSTEM_PROMPT is frozen: the sentence goes on #1274.
