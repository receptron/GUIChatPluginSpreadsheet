# confirm refuses a setting the reading does not hold, with or without a check (#1876)

## Why

`confirm` refused an answer naming a setting the part's reading does not hold (such as `sheet` on a CSV reading)
only when a cells check was passed; without one it recorded the setting as confirmed, which `accept` always refuses.
Left from the review of #1848, which kept the path without a check unchanged on purpose (listed on #1832).

## Decision

Refuse it always, as `accept` does (the owner's choice). A behaviour change of the library only: the tool does not
call `confirm` yet.

## Changes

- `src/core/dataDescription/confirm.ts`: `absentSetting` runs whatever `checkCells` is, after `applyConfirm`, so an
  answer naming an unknown part is still reported as "no part" and not as lacking the setting.
- `tests/core/test_table1Cells.ts`: the test that pinned the old behaviour now expects the refusal with and without
  a check, with nothing written.

## Verification

- The data-description, cells-check and tool tests pass.
- Putting the check-gated condition back fails the updated test.
