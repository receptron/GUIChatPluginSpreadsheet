# VALUE text reading, rest (#999)

Part of #680, row 13 of the f3ca663e census ranking.

## Recorded behaviour (Mac en-US, Mac ja-JP, Win ja-JP)

- `VALUE("١٢٣")` is 123. NUMBERVALUE already reads Arabic-Indic, Thai and Ethiopic digits; VALUE reads the same text.
- `VALUE("1:30.5:00")` is 1:30:05.5. After two fields, a fraction followed by `:` and a field reads the fraction's digits as the seconds, keeps them as the fraction of a second too, and ignores the last field (formulon models it as `h:m.F:x`).
- `VALUE("1:30-5-5")` is 1:30 on May 5 of the current year. A time closed by its trailing `-` may be followed directly by a date, as one after a blank already is; a month and day joined by `-` after a time is that day.

## Changes

1. `src/engine/scriptDigits.ts` (pure): the digits of other scripts NUMBERVALUE reads, as ASCII. `numberText.ts` imports it; the VALUE handler folds its text through it before reading.
2. `src/engine/clockText.ts`: the `h:m.F:x` form, read as `h:m:F.F`. F is a seconds field as `h:m:s` writes one (one or two digits); x is a written field (two digits, or three or four worth at least 100). It is tried before the other forms, which still read any text it does not.
3. `src/engine/timeText.ts`: the split points of a time followed by a date include the place right after a `-` that ends a time standing alone; the date after a time also reads `m-d`.

## Left out (unrecorded)

- `VALUE("5-5")` alone stays no value: no recording covers a dash month-day without a time.
- A time closed by `/` or `:` and followed by a date (`1:30/5/5`). A date and time followed by `-` and a date reads and leaves out the last date, as one after a blank already does.
- Other scripts' digits in arithmetic on text and in criteria.

## IronCalc ISO-date cases

A census artefact: the harness types `2026-12-01` into the setup cell, where it becomes a date number, so `DATEVALUE(A2)` is `#VALUE!` as in Excel. The same text given to DATEVALUE directly already answers as IronCalc records.

## Verification

- census old vs new over all four targets: the row's cases newly match, none lost.
- old/new differential over generated VALUE / DATEVALUE / TIMEVALUE text, every changed answer explained by the three rules; the generator and property kept as a seeded test.
- mutation checks on each new rule.
