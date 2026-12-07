# GROUPBY / PIVOTBY argument limits (#1057)

Part of #680 (row 9 of the ad9e3bac grouping). The #CALC! layout bucket of #619 is out of scope.

## Recorded behaviour (Mac ja-JP)

1. total_depth: a depth deeper than the key columns, or not whole (2.5, -2.5), is #VALUE!; a depth equal
   to the key width lays out subtotals at every level.
2. When the function argument fails (an error, or a value naming no function), a values argument that is
   a single error answers first: `GROUPBY(H1,H2,1)` is H2's error, `GROUPBY(1,H1,H2)` H1's. The field
   arguments' errors do not: `PIVOTBY(H1,H2,1,1)` is #VALUE!.
3. A filter_array that keeps no data row is #VALUE!.

## Change

A new pure file, `src/engine/functions/groupArgumentLimits.ts`:
- `totalDepthWithin(depth, keyWidth)`: the depth when whole and within the key width (one at least),
  else #VALUE!. GROUPBY and PIVOTBY both use it (PIVOTBY truncated a fraction before).
- `failedFunctionAnswer(functionError, values)`: the values' sole error, or the function's failure.
- `rowsKept(kept)`: the filter's flags, or #VALUE! when none is kept.

## Decisions (unrecorded, the recommended option)

- PIVOTBY refuses a fractional row or column depth as GROUPBY does (only GROUPBY is recorded).
- The values error comes first only when the function argument fails; with a working function the answer
  is unchanged (an error key or value stays a cell of the table).
- A filter keeping nothing is #VALUE! for PIVOTBY as for GROUPBY.

## Proof

Unit tests of each rule both ways, the recorded cases as a fixture, a generated test over GROUPBY and
PIVOTBY (seed printed), old/new differential over generated formulas with every changed answer explained,
mutation checks, and the census before and after on all four targets.
