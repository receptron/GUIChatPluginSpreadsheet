# fix: date and time parts outside the calendar, and HOUR 24 (#302)

`=YEAR(-1)` was 1899 and `=MINUTE(-0.1)` was 36, where Excel answers `#NUM!`. `=HOUR(0.9999999)`
was 24: HOUR rounded the seconds of the day but never wrapped 86400 to 0.

Change: `src/engine/serialParts.ts`, `partsOfSerial(serial)`, a pure function. It answers #NUM!
outside 0 to 9999-12-31 (`isRenderableSerial`, the check TEXT already uses). Otherwise it takes
every part from `serialToDate`, which rounds the time to the second and rolls 23:59:59.9 into the
next day. YEAR, MONTH, DAY, HOUR, MINUTE and SECOND answer a part of it.

Verification: a differential of the old handlers against the new over generated serials. Every
difference is a serial outside the calendar or within a second of midnight. Tests:
`tests/engine/test_serialParts.ts`.
