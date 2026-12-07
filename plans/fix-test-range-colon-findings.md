# Clear the findings the range-colon tests added under tests/ (#940)

Follows #928, using the same method: oxlint, knip and jscpd run directly over `tests/`.

- `no-shadow`: the inner `_` in `numbers` (`test_rangeColonSpaces.ts`) becomes `_cell`.
- `consistent-function-scoping`: the test-local `at` captures nothing, so it moves to module scope as `answerOf`.
- knip: `spacedRange` is used only inside `rangeColonSpacesGenerator.ts`, so it loses `export`.

Proof: the test file's tests / pass / fail counts are the same before and after. Breaking `withRangeColonSpacesClosed` makes the file fail.
