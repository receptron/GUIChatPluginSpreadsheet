# fix: a D-function's field referring to an error cell answers #VALUE! (#805)

Part of #680.

## Rule (from Excel's recordings)

The field argument of DAVERAGE, DCOUNT, DCOUNTA, DGET, DMAX, DMIN, DPRODUCT, DSTDEV, DSTDEVP, DSUM,
DVAR and DVARP, when it is a reference to a cell holding an error, is `#VALUE!` (`DSUM(A1:B3,F1,D1:D2)`
with F1 `=1/0`). An error calculated in place passes through as it stands (`DSUM(A1:B3,1/0,D1:D2)` is
`#DIV/0!`). The order of the checks does not change: the database first, then the field, then the
criteria.

## Change

- `databaseField.ts` (new, pure): the field's value as the D-functions read it, given whether the
  argument is a reference.
- `database.ts`: `selection` reads the field through it.

## Proof

- Census old vs new over every golden holding a D-function: the cases in
  `tests/engine/fixtures/database-field-error-excel.json` newly match, none that matched stops.
- Differential over generated calls, the field written as a number, a label, text, a logical, a
  failing calculation, or a reference to a cell holding any of those or an error: every changed answer
  is a referenced error that became `#VALUE!`.
- The array field that lifts element by element (#790) keeps its answers.
