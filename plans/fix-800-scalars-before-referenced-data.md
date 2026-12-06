# fix #800: one-value arguments are read before a referenced data range is scanned

Part of #680 (row "Which argument's error wins, per function").

## Rule

Excel evaluates a data argument written as a value (`1/0`, `"x"`, `{1;2}`, `A1:A3*1`) with the call's
arguments, so its failure comes first. A data argument that is a reference (`A1`, `A1:B7`, `Data!A1:A9`)
is only scanned when the function reads it, after its one-value arguments (k, x, significance, sigma,
the statistic type and options). So `TRIMMEAN(B1,A1)` with B1 `#DIV/0!` and A1 `"x"` is `#VALUE!`,
while `TRIMMEAN(1/0,"x")` stays `#DIV/0!`.

## Design

- `src/engine/functions/tableReadOrder.ts` (new, pure): `readsTableFirst(text)` — a table argument that is
  not a sole reference is read first; `inReadOrder(tableFirst, readTable, readScalars)` runs the two reads in
  that order and answers the first failure, or both results.
- `rankedHandler` (LARGE, SMALL, PERCENTILE*, QUARTILE*, TRIMMEAN), `percentRankExclusiveHandler`, `zTestHandler`
  go through it with their data argument.
- FORECAST.ETS.STAT has two tables (values, timeline): a table written as a value is checked for an error first;
  then type, seasonality, data completion and aggregation; then the two tables are read and paired as before.
  When neither table is a reference, the order is the old one.
- Left as is: unions `(A1,B1)`, names and functions answering a reference (INDIRECT, OFFSET) keep the old order
  (they are not sole references in the text); PERCENTRANK and PERCENTRANK.INC already read x first.
- Lifting of k over an array (#785) happens before the handler, so it is not touched.

## Verification

- Census old vs new over every golden with these functions: the recorded cases newly match, none stops matching.
- Differential over generated calls (data as reference / written value, each argument clean / error / text /
  out of range): every changed answer is a reference-data case where a one-value argument's failure now wins.
- Harvest the generator and property as a permanent test.
