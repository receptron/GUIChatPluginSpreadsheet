# fix: VSTACK/HSTACK given a scalar error argument answer that error (#888)

Part of #680 (census row 7).

## Problem

`=VSTACK(7,1/0)` spills `7` / `#DIV/0!`; Excel answers `#DIV/0!` alone. The same for `HSTACK(7,1/0)` and `VSTACK(7,NA())`, and `VSTACK(NA(),1/0)` is `#N/A` alone. An array literal (`VSTACK(7,{#N/A})`) and a reference to a cell holding an error (`VSTACK(H1,H2)`) still stack.

## Rule

`stackScalarError.ts` (pure): given each argument's table and whether it was read as one value, the error of the first argument that is one value and an error, or null.

An argument is one value when its text is neither a reference (`A1`, `A1:B2`, a sheet-qualified one) nor answers a table (`answersTable`: an array literal, a range in an operator, a call that may answer an array).

## Change

- `array-functions.ts` `stackHandler`: read the tables as before, then answer the scalar error if there is one.
- `test_stackFailedValue.ts`: `HSTACK(A1:A2,1/0)` is now `#DIV/0!` alone (reverses part of #384, whose expected value was not a recording).
- `table-args.ts`: the `placedTableArg` comment no longer cites HSTACK keeping the error.

## Left out

- A LET-bound scalar error (`LET(x,1/0,VSTACK(7,x))`) reaches the handler as a call that may answer a table, so it still stacks; no recording.
- A call that answers a scalar error (`VSTACK(7,SEQUENCE(0))`) stays a cell for the same reason; no recording.

## Verification

- Census old vs new over every golden holding VSTACK/HSTACK.
- Old/new differential over generated VSTACK/HSTACK calls; every changed answer is a scalar error argument.
