# ISO 8601 timestamps and time-zone conversion — #1097

Part of #680.

## Goal

Read the timestamps logs and APIs write, and move them to the user's time zone across daylight
saving, which fixed-offset arithmetic gets wrong twice a year. Neither Excel nor Google Sheets has
such functions; Excel-compatible text reading (DATEVALUE, VALUE) stays with #685 and is unchanged.

## Names

`ISO.TODATE(text)` and `TZ.CONVERT(datetime, from_zone, to_zone)`, as the issue suggests; neither
name is in Excel's or Google's catalog.

## Rules

- `isoTimestamp.ts` (pure): `YYYY-MM-DD`, optional `T`/space and `HH:MM[:SS[.fff]]`, after a time an optional `Z`
  or `±HH:MM`/`±HHMM`/`±HH`, to the UTC serial; no offset reads the time as written. The day goes
  through `serialOfWrittenDay` (the engine's written-date reader); times and offsets are range-checked.
- `zoneConversion.ts` (pure, offsets injected): wall time → UTC instant → wall time. A skipped time
  moves forward by the gap, a repeated one is its first instant: JavaScript Temporal's
  `"compatible"` disambiguation (java.time does the same).
- `zoneOffsets.ts`: a zone's offset at an instant from `Intl.DateTimeFormat` with the zone named
  explicitly. Deterministic: no network, never the host's zone; results follow the runtime's tz
  database version.
- Errors: non-text or malformed timestamp `#VALUE!`; an ISO.TODATE instant past 9999-12-31 `#NUM!`; unknown zone `#VALUE!`; a moment outside serial 0 through 9999-12-31 `#NUM!`.
- Both answers show as `YYYY-MM-DD HH:MM:SS` where the cell has no format (impliedFormat.ts).

## Verification

- pandas `to_datetime` for the timestamps and Python `zoneinfo` (fold=0) for conversions,
  cross-checked with pandas outside gaps, around every clock change of several zones
  (`tests/tools/generate_time_zone_reference.py`).
- The issue's pandas examples; made-up zones with known gaps and overlaps; answers unchanged when
  the process's own zone changes; generated timestamps against JavaScript's calendar, round trips
  between zones, with a printed seed.
- Mutation check; browser check of the shown format in the demo.
