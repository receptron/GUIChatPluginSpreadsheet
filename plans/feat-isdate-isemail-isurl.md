# ISDATE, ISEMAIL and ISURL (Google Sheets) — #1112

Part of #680.

## Goal

Three Google Sheets information functions that answer `#NAME?` on main, for checking a column
while cleaning data (`=COUNTIF(ARRAYFORMULA(ISEMAIL(B2:B100)), TRUE)`).

## Rules (pure, in `src/engine/functions/sheets-information-math.ts`)

- Anything but text is FALSE, an error included, as Google's IS functions answer; one value, or
  each cell of a range.
- ISDATE: text the engine's typed-cell reader (`parseDate`) takes for a day, plus Google's
  documented forms: `1969-20-07` (year, day, month) and a month name with a day and no year (a
  day the month has in the current year); any of these followed by a time written alone
  (`Jan 1 6 pm 2024-01-10` is FALSE). `"July"` and
  `"Feb 30"` are FALSE (Google's examples). A number is TRUE when it shows as a date with a day
  part: a reference by the format its cell shows, otherwise the format the argument's leading
  call carries (`DATE`, `TODAY`); a time-only format is not a date, nor a number on no date
  Excel has (shown as `#####`).
- ISEMAIL: a dot-separated local part of the characters RFC 5322 allows unquoted, `@`, a domain
  of two or more labels whose last is letters; length limits of 64 and 254.
- ISURL: optional scheme from Google's list (ftp, http, https, gopher, telnet) then a domain (or
  an IPv4 address after a scheme), optional port, path, query and fragment; `mailto:` with an
  email address; `news:` and `aim:` with any text without spaces. Google's TLD list is
  unpublished; any top label of 2 to 63 letters (a DNS label's limit) is taken.

## Verification

- Google's documented examples and sample calls, cited in the tests.
- The rules as tables both ways; generated text with a printed seed against references written
  independently (JavaScript's calendar for dates, a scan for emails, composed and broken URLs).
- Mutation check over the rules.
- README and model guidance list the names; the documented-functions guard checks it.
