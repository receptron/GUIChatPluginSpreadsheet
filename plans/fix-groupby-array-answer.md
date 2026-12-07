# GROUPBY / PIVOTBY: a function answering an array writes #VALUE! (#1048)

Part of #680 (census row 7 of the ad9e3bac grouping).

## What Excel records

`array_lift_shape` on Mac ja-JP: when GROUPBY's or PIVOTBY's function answers an array, of any size, one cell
included, its cell is `#VALUE!`: `ABS` and `IF` eta-reduced, `LAMBDA(v,v)`, `LAMBDA(v,ABS(v))`,
`LAMBDA(v,SEQUENCE(1))`, `LAMBDA(v,SEQUENCE(1,3))`, totals included. A function answering one value is
unchanged (`LAMBDA(v,INDEX(v,1))` is 1; a LAMBDA answering a LAMBDA is `#CALC!`).

## Change

- `let-lambda.ts`: a function argument's answer is read by a reader the caller may choose. The default
  settles a one-cell table to its cell, as before, so MAP, BYROW, BYCOL, REDUCE, SCAN, MAKEARRAY and ROLLING
  are unchanged. `tableCallee` calls a function argument with tables held for the call.
- `groupAggregator.ts`: GROUPBY's and PIVOTBY's function argument, moved out of `let-lambda.ts`, now reads
  the answer with its shape.
- `groupCell.ts` (pure): an array answer is `#VALUE!`; any other value is the cell.

## Proof

- Recorded cases: every GROUPBY / PIVOTBY case of `array_lift_shape` in `groupby-array-answer-excel.json`.
- Generated test: each group's cell is the function called on that group's values alone, `#VALUE!` when
  that answers an array (seed printed).
- Census, main vs branch, over every golden of the four targets naming GROUPBY, PIVOTBY, LAMBDA or a LAMBDA
  helper.
- Old/new differential over generated GROUPBY, PIVOTBY and LAMBDA-helper calls: the only changed cells are
  GROUPBY / PIVOTBY cells that become `#VALUE!`.
