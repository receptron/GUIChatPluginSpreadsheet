# fix: a D-function's field referring to an error cell answers #VALUE! (#805)

Part of #680.

## Rule (from Excel's recordings)

The field argument of DAVERAGE, DCOUNT, DCOUNTA, DGET, DMAX, DMIN, DPRODUCT, DSTDEV, DSTDEVP, DSUM,
DVAR and DVARP, when it is a reference to a cell holding an error, is `#VALUE!` (`DSUM(A1:B3,F1,D1:D2)`
with F1 `=1/0`). An error calculated in place passes through as it stands (`DSUM(A1:B3,1/0,D1:D2)` is
`#DIV/0!`). A call that answers a reference (`INDIRECT("F1")`, `OFFSET(F1,0,0)`, `IF(TRUE,F1)`) is
resolved to its reference before the function reads it, so it reads alike. The order of the checks does not change: the database first, then the field, then the
criteria.

## Change

- `referencedError.ts` (new, pure): an argument's value read through a reference, an error there
  read as the function's own error; `#ERROR!`, the engine's refusal, stays.
- `database.ts`: `selection` reads the field through it.

## Proof

- Census old vs new over every golden holding a D-function: the cases in
  `tests/engine/fixtures/database-field-error-excel.json` newly match, none that matched stops.
- Differential over generated calls, the field written as a number, a label, text, a logical, a
  failing calculation, or a reference to a cell holding any of those or an error: every changed answer
  is a referenced error that became `#VALUE!`.
- The array field that lifts element by element (#790) keeps its answers.
