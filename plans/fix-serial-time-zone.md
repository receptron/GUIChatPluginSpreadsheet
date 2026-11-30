# fix: a serial's time does not depend on the machine's time zone (#312)

#312 reported a generated test in `test_serialParts.ts` failing for one seed. The cause was not the
test: `serialToDate` (date-utils.ts) added the time of day with `setSeconds` on the local clock, so
on a day the local zone moves to or from summer time the result moved by an hour. The failing serial
was in Tokyo's summer time of 1948; in New York `=HOUR(DATE(2024,3,10)+TIME(12,0,0))` was 11. The
plugin runs in users' browsers, so the answer depended on where the user was.

Change: the time is added in UTC milliseconds.

Verification: a differential of the old and new `serialToDate` over generated serials in several
zones. Identical in UTC; in New York, London and Sydney the old code was off on a share of serials,
and the new one matches the UTC instant in every zone. `tests/engine/test_serialTimeZones.ts`
switches `process.env.TZ` to zones with summer time and fails on the old code.
