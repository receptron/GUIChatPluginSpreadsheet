# feat: US state and territory calendars for HOLIDAYS (#1693)

`HOLIDAYS("US-CA", 2026)` and the other US subdivisions: each state's or territory's public holidays,
as `holidays.country_holidays("US", subdiv=…)` lists them. This follows #1654, which added `HOLIDAYS` with
`"US"` meaning the federal holidays only.

## Ground truth

`tests/tools/generate_holiday_calendars_reference.py` (holidays 0.110) also writes
`tests/engine/fixtures/holiday-calendars-us-reference.json`. It holds every date and name of every US
subdivision for every year 1980–2050.

To keep the fixture small, it is written compactly: a table of names, then one string per year of
`MMDD:name-index` pairs. The fixture is test data only; the engine computes every year by rule.

## Scope

- **Codes.** `US-` plus each of the package's subdivisions: `AK`, `AL`, `AR`, `AS`, `AZ`, `CA`, `CO`,
  `CT`, `DC`, `DE`, `FL`, `GA`, `GU`, `HI`, `IA`, `ID`, `IL`, `IN`, `KS`, `KY`, `LA`, `MA`, `MD`, `ME`,
  `MI`, `MN`, `MO`, `MP`, `MS`, `MT`, `NC`, `ND`, `NE`, `NH`, `NJ`, `NM`, `NV`, `NY`, `OH`, `OK`, `OR`,
  `PA`, `PR`, `RI`, `SC`, `SD`, `TN`, `TX`, `UM`, `UT`, `VA`, `VI`, `VT`, `WA`, `WI`, `WV`, `WY`.
  Codes are read in any case. The package's public category only; it is the default.
- **Years.** 1980–2050, as for the other calendars, with one exception: `US-CA` runs to 2035.
  - California's Diwali (from 2026) is a lunisolar date.
  - The package takes it from a published table that ends in 2035. After that the package simply leaves
    Diwali out.
  - A list missing a holiday is wrong, so `US-CA` refuses years after 2035 with `#NUM!`, as any year
    outside a calendar's range is refused.
  - Diwali 2026–2035 are the only dates kept as data: the package's own table, a handful of rows.
- **Names.** Each subdivision's names as the package gives them, for example "Cesar Chavez Day" and
  "Patriots' Day".
  - Two holidays on one date are one row, their names sorted and joined by `; `. This is how the
    package's `__setitem__` joins them.
  - The JP and GB calendars go through the same join. They already matched the package, so sorting
    the names changes none of their answers; the existing fixture comparison proves it.

## Design

- **`holidays-us-math.ts`** becomes `unitedStatesHolidays(year, subdivision)`, with `null` meaning
  federal. It builds the year in the package's structure:
  1. The holidays every US calendar keeps.
  2. The block shared across subdivisions, which leaves out MLK Day, Washington's Birthday and Columbus
     Day for the subdivisions the package lists, and Veterans Day for Puerto Rico.
  3. The subdivision's own rules, as a table of rule entries per code.
  4. Its one-off days (the Northern Mariana Islands' 2022 runoff Election Day).
- **Observed shifts:**
  - Saturday moves to the Friday before and Sunday to the Monday after. Massachusetts moves only Sunday.
  - Per-holiday rules where the package gives one: Sunday-to-Monday days, Christmas Eve, North
    Carolina's Day After Christmas, and Georgia's and Indiana's Washington's Birthday set from
    Christmas.
  - An observed entry takes every name already on its date, as the package's `_add_observed` does.
- **Rules not used before:**
  - election days: the Tuesday after the first Monday of November, in even years or every year from a
    given year;
  - Easter-based days (Mardi Gras, Holy Thursday, Good Friday, Easter Monday);
  - inauguration years (every fourth year from 1789);
  - the Friday before a Monday (Virginia's Lee Jackson Day);
  - the day after Thanksgiving.
- **`holiday-calendars-math.ts`.** A calendar becomes its year function plus its last supported year,
  so `US-CA` can end at 2035. `holidaysBetween` refuses a span reaching outside the calendar's years.
- **`holiday-rules-math.ts`.** Each date's names are sorted when rows are made.

## Decisions

- **Errors.** An unknown code is `#VALUE!`, as before. A year outside a calendar's range is `#NUM!`.
- **`"US"` is unchanged**: still the federal holidays, now through the same builder.
- **SYSTEM_PROMPT is frozen.** The sentence goes to #1274.
- **README.** If #1582 part 1 has moved the README's function text into docs/ before this merges, the
  additions go in the matching docs/ page.

## Tests

`tests/engine/test_holidayCalendars.ts`:

- every subdivision and supported year of the new fixture, through the rules and through the formula;
- `US-CA` after 2035 is `#NUM!`, and the fixture has no Diwali after 2035;
- unknown subdivisions (`US-XX`, `US-`, `US-FM`) are `#VALUE!`;
- generated years with a printed seed (`HOLIDAY_SEED`):
  - observed days are weekdays, apart from the per-holiday rules that allow otherwise;
  - each subdivision keeps the federal holidays it does not drop;
  - a span equals its years in sequence.
