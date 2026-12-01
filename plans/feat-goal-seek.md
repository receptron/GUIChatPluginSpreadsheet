# feat: goal seek for agents (#429)

## Goal

`presentSpreadsheet` takes an optional `goalSeek` list of `{ cell, value, changing }`. For each one, the reply says which value of the changing cell makes the formula cell equal the value, or honestly that none was found: it gives the closest value tried and why the search stopped. The workbook is not changed.

## Design

- `src/core/goalSeek.ts`: a pure search over `f(x) → number | null`. The limits and the clock are passed in.
  - Secant steps from the start.
  - Once two points straddle the target, regula falsi with the Illinois correction.
  - With no bracket yet, points on both sides of the start, both farther out and closer in, doubling the scale each time.
  - Stop reasons: limit, time, no bracket, a jump across the target, a goal that never changes (flat), and a goal that is never a number.
- `src/core/goalSeekCells.ts`: the workbook side.
  - Each calculation writes x into a copy of the sheets and calculates the goal cell's sheet.
  - The changing cell must hold a number or be blank, the goal cell must hold a formula, and the two must differ.
  - Requests are read leniently.
- `plugin.ts`, `definition.ts`, `types.ts`: the `goalSeek` argument. It runs only when given.
- Every bound is a named constant: requests per reply, calculations, time, and the tolerance.

## Tests

- `tests/core/test_goalSeek.ts`:
  - roots of lines, curves, exponentials, arctangent and a loan payment;
  - a root next to a point where f is no number;
  - every stop reason, the time limit by an injected clock, and the calculation limit never exceeded;
  - a generated check: for increasing functions and targets in their range, the target is found and `f(x)` equals it.
- `tests/core/test_goalSeekCells.ts`:
  - found values, a start from the cell's own value or from 0, the workbook's functions, and every refusal and stop reason in the reply;
  - lenient requests, the request bound and the time limit;
  - the reply through `presentSpreadsheet`, with the workbook left unchanged.
