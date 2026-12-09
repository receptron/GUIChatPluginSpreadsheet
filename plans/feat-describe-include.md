# feat: DESCRIBE of text columns through an `include` argument (#1229)

Part of #1114. `DESCRIBE(B1:C13, TRUE)` over a text column answers count 0, `#DIV/0!` and `#NUM!`; pandas' `describe(include="object")` / `describe(include="all")` answers count, unique, top and freq.

## Behaviour

`DESCRIBE(range, [has_header], [include])`, include read without regard to case:

| include    | columns described | rows |
| ---------- | ----------------- | ---- |
| left out   | every column, over its numbers (unchanged) | count, mean, std, min, 25%, 50%, 75%, max |
| `"number"` | number columns only | the same |
| `"object"` | text columns only | count, unique, top, freq |
| `"all"`    | every column | the object rows, then the number rows, of the kinds present (pandas' order) |

- A column is a text column when any non-blank cell in it is not a number (text or a logical, as pandas' object and bool columns); otherwise, blank included, a number column.
- count is the non-blank cells; unique the distinct values, grouped as VALUECOUNTS groups them (text without regard to case); top the most frequent, ties in order of first appearance; freq its count.
- Under `"all"` a cell that does not apply to its column (pandas' NaN: a number column's unique, a text column's mean) is blank.
- No column of the kind asked is `#CALC!` (pandas raises); another include is `#VALUE!`; an error argument is the answer.
- Headers follow the columns kept.

## Proof

- Default DESCRIBE calls answer exactly as before: old-vs-new differential over generated tables and formulas (both trees evaluate the same generated calls; outputs compared whole).
- pandas reference: the committed generator `tests/tools/generate_table_profile_reference.py` gains `include="object"` and `include="all"` cases (text columns of lower-case letters, mixed columns, logicals left out since pandas hashes True as 1); the fixture is regenerated and compared by the existing reference test.
- Unit tests each rule both ways, and a generated property: under `"object"` freq ≤ count, unique ≤ count, top is a value of the column.
