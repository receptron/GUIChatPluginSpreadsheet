# fix: DATE month and day argument limits (#881)

Part of #680 (census row "DATE past ±32767").

## Rule

Excel 365 (Mac en-US, Mac ja-JP, Win ja-JP) reads DATE's month and day, after snapping to a near whole number and truncating:

- month outside -32767 through 32766: `#NUM!` (32767 and -32768 rejected; 32766 and -32767 accepted);
- day outside -32768 through 32767: read as 32767 (no wrap; 32768, -32769 and ±1000000 all give day 32767).

The year rule and the final serial range check are unchanged.

## Change

- `src/engine/dateArguments.ts` (new, pure): `dateMonthArgument(month)` → whole month or null; `dateDayArgument(day)` → whole day as Excel reads it.
- `src/engine/dateTimeParts.ts`: `dateSerialOf` reads month and day through them.
- Tests: `tests/engine/test_dateArguments.ts` — the rule both ways (bounds, just past them, far out, fractions, non-finite), the recorded Excel cases as a fixture `tests/engine/fixtures/date-argument-limits-excel.json`, and a generated-input property over `dateSerialOf`. `test_dateTimeParts.ts`: the `1e9` day case now follows the rule.

## Verification

- Census old vs new over the datetime goldens of all three targets: the row's cases newly match, none that matched now fail.
- Old-vs-new differential of `dateSerialOf` over generated parts: every changed answer has a month or day past a bound.
