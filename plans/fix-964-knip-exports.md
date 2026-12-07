# Clear the knip findings on unused and duplicate exports (#964)

- `ASCII_NUMERALS` (`src/engine/numeralStyles.ts`, code-scanning #797) is read only inside its module: drop the `export`.
- `roundDigits` in `src/engine/digitCount.ts` is `snappedWhole` under a second name (knip "duplicate exports"):
  remove the alias; `functions/mathematical.ts` (ROUND) and `tests/engine/test_digitCount.ts` call `snappedWhole`.
  `snappedWhole` is the name kept because every other importer already uses it.
- `knip.json` unchanged.

## Verification

- On `origin/main`, `roundDigits === snappedWhole` (same function object), so each replaced call is the same call.
- Test counts per suite identical before and after; `npx knip` no longer lists either finding.
