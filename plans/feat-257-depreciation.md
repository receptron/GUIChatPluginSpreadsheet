# feat: SLN, SYD, DB, DDB, EFFECT and NOMINAL (#257)

All six were #NAME?: depreciation, and converting between nominal and effective rates.

- `depreciation.ts` (pure), as Microsoft's pages define each: SLN; SYD (a period outside 1…life
  is #NUM!); DB, whose rate is rounded to three decimals, whose first year is `month` months long
  and whose last period is life + 1 when that is short of 12; DDB with a factor, the depreciation
  before the period in closed form so a fractional period works, the book value never below
  salvage; EFFECT and NOMINAL, npery truncated, #NUM! for a rate at or below 0 or npery below 1.
- `functions/depreciation.ts`: the handlers. An optional argument left out or left empty takes
  its default; an argument's error is the answer, and text that is no number #VALUE!.

Verification: `tests/engine/test_depreciation.ts`, with the worked examples from Microsoft's pages
(DB's seven periods with a seven-month first year, DDB's five cases, SLN, SYD, EFFECT, NOMINAL).
