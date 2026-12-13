# feat: holiday calendars, HOLIDAYS (#1654)

`HOLIDAYS(country, first_year, [last_year], [names])` spills the public holidays of a country between two
years. Its column of dates is WORKDAY's and NETWORKDAYS' holidays argument as it stands:
`=WORKDAY(A2, 10, HOLIDAYS("JP", 2026, 2027))`. Not an Excel or Google Sheets function.

## Ground truth

`tests/tools/generate_holiday_calendars_reference.py` (holidays 0.110, run with
`uv run tests/tools/generate_holiday_calendars_reference.py`) writes every holiday, date and name, of each
supported calendar for every supported year from `holidays.country_holidays(country, subdiv=…, years=…)`
to `tests/engine/fixtures/holiday-calendars-reference.json`. The fixture is test data only; the engine
computes each year by rule.

## Scope

- Calendars: `JP`; `US` (the federal holidays, the package's `US` with no subdivision); `GB` (the
  holidays common to the whole kingdom) and its four subdivisions `GB-ENG`, `GB-NIR`, `GB-SCT`, `GB-WLS`.
  The code is read without regard to case. US states are a follow-up issue: several of their calendars
  need lunar or election rules.
- Years: 1980 to 2050, both included, for every calendar. Outside them the answer is `#NUM!`, never a
  silent empty or partial list. Japan's equinox days follow the package's formula (the Cabinet Office
  announces each one only a year ahead), so years past the announced one are the package's prediction.
- Names are the package's default-language names: Japanese for JP, English for US and GB. Two holidays on
  one date are one row, their names joined by `; `, as the package joins them.

## Design

- `holiday-rules-math.ts`: pure date helpers on serials (nth and last weekday of a month, Easter Sunday,
  the observed-date rules the three countries use) and a year's holiday list keyed by date in the order
  the package adds them.
- `holidays-jp-math.ts`, `holidays-us-math.ts`, `holidays-gb-math.ts`: each country's rules for one year,
  special one-off holidays included (Japan's 1989, 1990, 1993 and 2019 days; the UK's jubilees,
  weddings, funeral, coronation and Scotland's 2026 day).
- `holiday-calendars-math.ts`: the code table, the supported years, and the rows for a span of years.
- `holidays.ts` reads the arguments and registers HOLIDAYS; `dateDisplay.ts` lists it among the
  functions whose answer shows as a date.

## Decisions

- An unknown code, or a code that is not text, is `#VALUE!`; a year outside 1980–2050, or a last year
  before the first, is `#NUM!`. A fractional year is truncated, as DATE reads one.
- `names` left out or FALSE spills one column of dates (so it is a holidays argument as it stands); TRUE
  spills date and name.
- WORKDAY, NETWORKDAYS and their .INTL forms are unchanged: HOLIDAYS is a value they already read. An
  old-vs-new differential over generated calls shows every existing call answering exactly as before.
- SYSTEM_PROMPT is frozen: the sentence goes to #1274.

## Tests

`tests/engine/test_holidayCalendars.ts`: every calendar and year of the fixture through the rules and
through the formula; errors both ways (codes, years, argument counts and types); WORKDAY and NETWORKDAYS
with HOLIDAYS; properties over generated years (each date in its year, sorted, unique, the substitute and
citizens' holiday rules) with a printed seed (`HOLIDAY_SEED`).
