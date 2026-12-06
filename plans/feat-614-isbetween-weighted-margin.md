# feat: ISBETWEEN, AVERAGE.WEIGHTED and MARGINOFERROR (#614)

## Problem

Three Google Sheets functions are `#NAME?`: ISBETWEEN (answer 10538337), AVERAGE.WEIGHTED (9084098) and
MARGINOFERROR (12487850).

## Approach

- `sheets-statistics-math.ts` (pure):
  - `isBetween(value, bounds)`;
  - `weightedPairs(values, weights)`: cell by cell, same shape or `#VALUE!`; an error cell is its error; a pair with a non-number cell is left out;
  - `weightedAverage(pairs)`: a negative weight is `#NUM!`, a zero total `#DIV/0!`.
- `sheets-statistics.ts` reads the arguments:
  - ISBETWEEN's three numbers as ROUND reads a number (`numberArgument`), and its flags as IF reads a condition. Each flag is TRUE when left out, as Google documents.
  - ISBETWEEN is in the elementwise set, so `ISBETWEEN(A1:A3,2,3)` spills.
  - An AVERAGE.WEIGHTED argument is a range or array as a table. A value written directly is read as a number, so `"x"` is `#VALUE!`. An odd number of arguments is the arity error.
  - MARGINOFERROR is Google's own definition, `CONFIDENCE.T(1-confidence, STDEV(range), COUNT(range))`, over the numbers STDEV reads. `confidenceT` is exported from distributions.ts for this.
- ISBETWEEN is listed under Logical. Google files it under Operator, a README category that only #626 adds; putting it there would make these two PRs depend on each other.

## Not documented by Google (chosen here)

- Bounds the wrong way round hold nothing: `ISBETWEEN(5,10,1)` is FALSE.
- An AVERAGE.WEIGHTED pair with a text, blank or logical cell is left out.
- The error codes: `#NUM!` for a negative weight, `#DIV/0!` for a zero total, `#VALUE!` for mismatched shapes.

## Verification

- Every example on the three pages is a test.
- AVERAGE.WEIGHTED over generated columns equals `SUMPRODUCT(v,w)/SUM(w)`. The seed is printed; `AVERAGE_WEIGHTED_SEED` replays a run.
- MARGINOFERROR equals the CONFIDENCE.T formula exactly.
