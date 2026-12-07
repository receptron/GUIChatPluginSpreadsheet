# Break the textDateFormat.ts ↔ calendarTokens.ts import cycle (#967)

Code-scanning alert #807: `calendarTokens.ts` imports the `DateToken` type from `textDateFormat.ts`, which calls
`calendarTokens.ts`.

## Change

- New leaf `src/engine/dateToken.ts` holding `DateToken` and the `PartKind` / `ElapsedUnit` unions it is built from,
  moved verbatim. It imports nothing. `PartKind` and `ElapsedUnit` are exported because `textDateFormat.ts` still
  keys its letter and renderer tables by them.
- Every importer of `DateToken` (`calendarTokens.ts`, `cellFormatCode.ts`, `tests/engine/test_tagCalendar.ts`) and
  `textDateFormat.ts` itself import from the leaf. No re-export.

## Verification

- Moved text byte-identical to the original lines (only `export` added).
- No cycle in `src/` (import-graph script over `.ts`/`.vue`, type-only imports counted as scoria counts them) before and after.
- Type-only move, so no emitted code changes; test counts identical before and after; full check chain green.
