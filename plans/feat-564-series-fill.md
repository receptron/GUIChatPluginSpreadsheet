# feat: CUMSUM, CUMPROD, FILLNA and INTERPOLATE from pandas (#564)

Item 2 of the tracking issue #551: the running totals and gap filling an analysing agent reaches for in pandas.

- `CUMSUM(values)`, `CUMPROD(values)`: pandas `cumsum` / `cumprod`, one value per point. They read a series as `DIFF` does (a blank or text is `#VALUE!`); a running result past the largest number is `#NUM!`.
- `FILLNA(values, value_or_method)`: a blank cell or `#N/A` is missing; filled with the value, or with `"ffill"` / `"bfill"` (any case) from the nearest known point on that side, `#N/A` when there is none.
- `INTERPOLATE(values)`: pandas `interpolate()` defaults — linear by position between known points, `#N/A` before the first known point, the last value after the last. Known text is `#VALUE!`; an error other than `#N/A` is the answer.
- All four spill along the series' own direction (row or column) and are registered as Statistical.

Files: `src/engine/functions/series-fill-math.ts` (pure rules), `series-fill.ts` (argument reading, registration), `tests/engine/test_seriesFill.ts` (pandas answers with the command in the header, both directions, generated properties), README Time series section.

Ground truth: pandas, the commands in the test header.
