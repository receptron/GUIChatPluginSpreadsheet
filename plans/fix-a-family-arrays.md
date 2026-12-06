# fix: A-family aggregates read array constants and written empty text as Excel does

Issue #747 (part of #680).

## Rule (from Excel's recorded answers)

How AVERAGEA, MAXA, MINA, STDEVA, STDEVPA, VARA and VARPA read one value depends on where it came from:

| source | number | logical | text | empty text / blank | error |
|---|---|---|---|---|---|
| reference | itself | 1 / 0 | 0 | skipped (blank) | the error |
| written argument (or chosen by IF/CHOOSE) | itself | 1 / 0 | its number, else `#VALUE!` | `#VALUE!` | the error |
| array constant | itself | skipped | AVERAGEA: 0; others: skipped | as text | the error |

## Design

- `src/engine/aFamilyReading.ts`: the pure rule above, one value and its source in, the numbers it counts as out.
- `src/engine/functions/statistical.ts`: `argumentValues` tags a value read from an array constant (`parseArrayConstant`), the tag riding along a chosen argument too. Other consumers ignore the tag.
- `src/engine/functions/descriptive.ts`: the A functions read through the rule; AVERAGEA asks for text inside an array constant as 0, the others for it skipped.

## Left out

- Arrays a formula computes (`IF(cond,A1:A3)`, `SORT(…)`): no recordings; they keep the reference reading.
- Number text in a reference cell: the census writes such a cell as a number, so the IronCalc cases that rest on it are not this cause.
- AVERAGEA's cancellation snap and MEDIAN overflow: other causes in the census.

## Verification

- Census old vs new over the goldens the A functions appear in: newly matching cases, none lost.
- Differential over generated argument mixes (references, written values, array constants; numbers, logicals, text, number text, blanks, errors) for every A and non-A aggregate: only A-function answers change, each explained by the rule. The generator and the property stay as a permanent test.
