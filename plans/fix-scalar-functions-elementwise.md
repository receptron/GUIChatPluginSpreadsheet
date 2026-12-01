# fix: date, financial, math and text functions answer element by element (#368)

## Problem

QUOTIENT, MROUND, RANDBETWEEN, N, ERROR.TYPE, the date functions (DATEDIF, DATEVALUE, TIMEVALUE, DAYS, DAYS360, YEARFRAC, WEEKNUM, ISOWEEKNUM, WORKDAY, NETWORKDAYS and their .INTL forms), the annuity and depreciation functions (FV, PV, PMT, NPER, RATE, IPMT, PPMT, SLN, SYD, DB, DDB, EFFECT, NOMINAL, CUMIPMT, CUMPRINC), TEXTBEFORE and TEXTAFTER take one value in an argument but were not on the element-by-element list, so a range there was `#VALUE!`.

## Fix

- `ELEMENTWISE_FUNCTIONS` (registry.ts): the functions whose every argument is one value.
- `PARTLY_ELEMENTWISE`: WORKDAY / NETWORKDAYS lift their dates and days but read the holidays as a list (and .INTL the weekend too); TEXTBEFORE / TEXTAFTER lift everything but the delimiters, which may be a list.
- `ERROR_READING_FUNCTIONS`: ERROR.TYPE, which answers about an error element.
- Out of scope: the distribution and counting functions (#338), lookup values and criteria (separate issue), CHOOSE.

## Tests

`tests/engine/test_elementwiseScalars.ts`: one per group, the lists that stay lists, and a generated check that each element of `F(range)` is `F(that cell)` (seed printed).
