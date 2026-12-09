# RESAMPLE: a regular period grid that keeps empty periods (#1242)

Part of #1114.

## Goal

`RESAMPLE(dates, values, rule, function)` answers what pandas' `df.resample(rule, on=dates).agg(function)`
answers: one row per period from the first date's period to the last date's, periods without a row
included, each labelled as pandas labels it. GROUPBY over EOMONTH drops the empty months and has no week
or quarter anchors; this is the period grid it lacks.

## Shape

- `dates`: one column (or one cell) of dates, in any order; a blank or text that is not a number is
  #VALUE!, an error cell is that error, a date before 0 #NUM!.
- `values`: one or more columns with a row per date; each column is aggregated on its own, and its cells
  reach the function as they are (blanks and text included), as GROUPBY gives them, in date order (rows of
  one date as written), as pandas sorts by the dates before it aggregates.
- `rule`: pandas' offset aliases, an optional whole multiple first:
  - fixed lengths `D`, `h`, `min` (any case), `s`, `ms` (`"7D"`, `"6h"`): periods from midnight of the first date's day
    (pandas' `origin="start_day"`), labelled by their start;
  - weeks `W` (ending Sunday) and `W-MON` … `W-SAT`, in any case as pandas reads them: labelled by their last day, the first period ending
    on the first anchor day on or after the first date;
  - months `MS` / `ME`, quarters `QS` / `QE` and years `YS` / `YE`, with a month anchor for quarters and
    years (`QS-FEB`, `QE-NOV`, `YS-APR`, `YE-MAR`; default January start, December end): `S` labelled by
    the first day, `E` by the last. A multiple counts from the first date's period: forward from its start
    for `S`, back from its end for `E` and weeks, as pandas does.
  - Anything else (`"M"`, `"0D"`, `"W-XYZ"`, `"MS-JAN"`) is #VALUE!.
- `function`: a function's name or a LAMBDA of one parameter, as GROUPBY and ROLLING take. An empty
  period gives the function one blank cell: SUM and COUNT answer 0 as pandas does, AVERAGE #DIV/0!
  where pandas writes NaN, MAX 0 as Excel's MAX of nothing.
- Answer: a table, the period label (a serial date) then one column per value column. More periods than
  a sheet has rows is #NUM!.
- `asfreq` (the value at each grid date) is the grid joined back with XLOOKUP; it gets no function of its
  own.

## Files

- `src/engine/functions/resample-math.ts`: the rule reader and the period of each date (pure).
- `src/engine/functions/resample.ts`: arguments and layout, registered as RESAMPLE.
- RESAMPLE is not an Excel or Google Sheets function name.

## Verification

- `tests/tools/generate_resample_reference.py` asks pandas `resample(rule).agg(…)` over generated dates for
  every rule family, multiples and anchors; `tests/engine/test_resampleReference.ts` compares.
- Unit tests for the rule reader, the grid, argument errors, and a generated property (every date's
  row lands in exactly one period, counts add up, the labels rise by the rule's step).
- No existing function changes; GROUPBY and ROLLING are only reused.
