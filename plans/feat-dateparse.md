# DATEPARSE: a date read with an explicit format — #1233

Part of #1114.

## Goal

`DATEVALUE("5.3.2024")` and `DATEVALUE("20240305")` are `#VALUE!`, as in Excel. Text from
exports and logs often has a known layout; pandas reads it with `to_datetime(format=...)` and
Power Query with `Date.FromText(text, [Format=...])`. `DATEPARSE(text, format)` does the same.

## The format is an Excel format code

The issue says strftime-style codes. The format is instead the code TEXT and a cell's display
already read (`dd.mm.yyyy`, `yyyymmdd`, `d mmm yyyy hh:mm AM/PM`), through the same reader
(`parseDatePattern` in textDateFormat.ts), so there is one format language in the sheet and
`DATEPARSE(TEXT(d, f), f)` gives `d` back. Each code maps to one strptime directive and is matched
with the pattern CPython's `_strptime` compiles for it, so the reading is strptime's:

| code | strptime | reads |
|---|---|---|
| `yyyy` (3+ letters) | `%Y` | four digits |
| `yy`, `y` | `%y` | two digits, 00–29 as 2000s and 30–99 as 1900s (Excel's window, not Python's 69) |
| `m`, `mm` | `%m` | 1–12, one or two digits |
| `mmm` / `mmmm` | `%b` / `%B` | English month name, any case |
| `d`, `dd` | `%d` | 1–31, one or two digits |
| `ddd` / `dddd` | `%a` / `%A` | English weekday name, read and not checked against the date (as strptime) |
| `h`, `hh` | `%H`, or `%I` with a meridiem | |
| `m`, `mm` after an hour / before a second | `%M` | |
| `s`, `ss` | `%S` | 0–59 (strptime's 60 and 61 fail in `datetime`) |
| `.0`… after seconds | `.%f` | one to six digits |
| `AM/PM`, `A/P`, `上午/下午` | `%p` | any case; the meridiems TEXT writes |
| text, quoted text, `\x` | literal | any case; a space matches one or more spaces |

Anything else the reader can read (era, Buddhist year, elapsed `[h]`, a month initial `mmmmm`, a
part written twice, a month by number and by name included) is `#VALUE!`, as is a code the reader declines.

## Rules

- `datePatternReading.ts` (pure, the current year injected): tokens → one anchored regex →
  fields → serial through `serialOfWrittenDay`. The whole text must match (no trimming), as with
  strptime; digits are ASCII 0–9 in every part (strptime takes other decimal digits only where its
  pattern uses `\d`, so it reads `٢٠٢٤` as a year and refuses `٠٥` as a month).
- A missing year is the current year (as DATEVALUE reads `5-Jul`), a missing month or day the
  first; a format without a date part answers the time of day alone (as TIMEVALUE); a weekday name is no date part, and a meridiem without an hour reads nothing.
- `#VALUE!` for text that does not match, a day the calendar lacks, a year outside 1900–9999, or
  an unreadable format. A number argument is read as its text (`20240305`).
- Lifts over arrays; the answer shows as a date where the cell has no format (dateDisplay.ts).
- DATEVALUE and TEXT are not changed.

## Verification

- `tests/tools/generate_date_parse_reference.py`: generated formats and strings, matching and not,
  read by `datetime.strptime` and pandas `to_datetime(format=..., errors="coerce")`; checked in.
- Round trip `DATEPARSE(TEXT(d, f), f)` over generated dates and formats, with a printed seed.
- Old vs new DATEVALUE and TEXT over generated inputs (count in the PR).
- Mutation check.
