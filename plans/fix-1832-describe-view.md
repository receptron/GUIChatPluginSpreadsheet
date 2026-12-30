# fix: describeForModel paging, exclusions and budget message (part of #1832)

Items left as non-blocking on #1832 from the reviews of #1844 and #1846.

## Problems

- A view cut inside its field window gives no way to tell which `fieldOffset` comes next: the heading names the window asked for, not what was shown.
- Exclusions are listed whole before the fields. Many exclusions with long reasons can fill the view budget, so every `fieldOffset` page shows no field.
- `BudgetTooSmallError` says the freshness status needs the minimum, also when it is the stop marker that does not fit.
- Restricted-output tests did not cover CSV settings, field types or other extension ids.

## Change

- Each field line carries its number, counted from 1 as the heading counts. The stop marker says to ask for `fieldOffset` set to the number of the last field shown, which is the 0-based offset of the next one.
- Exclusions are listed as paths are: the first few, then `exclude: +N more`.
- The error message names the status and the stop marker.

## Tests

`tests/core/test_describeForModel.ts`, "cases left from its reviews":
- following the stop marker page by page shows every field once, in order;
- many long exclusions still leave fields on a later page, with the rest counted;
- the error message names the stop marker and `needed` is status plus marker;
- a restricted view shows no CSV settings, field type, unit or other extension id, and counts the other extension.

Existing assertions on field lines now include the number. One existing fixture title is longer so the view stays longer than status plus the (longer) marker, as that test assumes; it asserts that premise.
