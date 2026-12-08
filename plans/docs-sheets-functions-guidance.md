# Model guidance names the Google Sheets functions (#1070, part of #551)

## Finding

Every function in #551 items 1 and 5 is registered on main and documented in the README. Each
example with a stated answer on Google's function pages (SORTN, ISBETWEEN, AVERAGE.WEIGHTED,
MARGINOFERROR, EPOCHTODATE) evaluates to that answer, and the sample usages without one evaluate
as each page describes. The model guidance, though, names only a few Excel functions, so an agent
is not told it may write these.

## Change

- `SYSTEM_PROMPT` gains one sentence listing the Sheets functions in groups: text and array,
  counting and statistics, conversion, operator.
- `tests/engine/test_documentedFunctions.ts`: a name in a prose list is matched with the engine's
  own function-name spelling, so `ARRAY_CONSTRAIN` and `AVERAGE.WEIGHTED` are checked against the
  registry too; a new test pins that every item-1 and item-5 name stays in the guidance.

## Not changed

- Function behaviour: no documented example disagrees.
- `TO_DATE` of a serial below 61 shows Excel's 1900 calendar, not Sheets' 1899-12-30 epoch; the
  engine follows Excel's date system throughout (README, Dates), so this is the engine's convention,
  not a defect of TO_DATE.
