# feat: OFFSET and INDIRECT (#320)

## Investigation

- **Dependencies.** The calculator keeps no dependency graph (`dependencies: [] // not tracked`).
  Every `calculate()` evaluates on demand. A formula cell is calculated when first read
  (`resolveFormulaCell`, guarded by the `calculating` set against circular reads), and the result
  is cached for that calculation (`evaluated`). A reference computed during the calculation is
  therefore read fresh, with no stale value possible.
- **Reading references.** `getCellValue`, `getRangeValues*` and `getRangeGrid` take reference text,
  on this sheet or another (`resolveSheetData`, which opens the other sheet once). A text reference
  built at evaluation time is read exactly as a written one.
- **Spills.** `spillCandidates` are chosen from formula text (`arrayOperands` with
  `CALL_NAMES.answersTable`). `ensureSpillsReaching` spills them before a read can reach their
  cells. Registering OFFSET and INDIRECT with `spills: true` makes a formula holding one a candidate.
- **Circular references.** A read through a built reference goes through `resolveFormulaCell`, so
  `=SUM(INDIRECT("A1:A2"))` in A1 is recorded as circular, exactly as `=SUM(A1:A2)` is.

## Change

- `src/engine/referenceArithmetic.ts` (pure)
  - `referenceBounds` and `referenceText`.
  - `offsetBounds`: moves and sizes a reference; a negative size reaches back; #REF! for size 0 or
    off the sheet.
  - `indirectBounds`: A1 and R1C1 (absolute `R2C3`, relative `R[1]C[-1]` from the current cell),
    sheet prefixes kept.
- `src/engine/referenceCalls.ts`: `resolveReferenceCalls` replaces each OFFSET / INDIRECT call by
  the reference it names, innermost first, outside string literals, at the start of
  `evaluateFormula`. An error in an argument is written out in its place, so IFERROR catches it.
- `functions/reference-calls.ts` registers both (`spills: true`). The handlers answer the
  reference's cells if a call reaches one directly.

## Out of scope

- INDIRECT of a whole column or row written as text (`"A:A"`): whole references are bounded to the
  data before evaluation, and a built one is not; `#REF!` for now.
- Defined names in INDIRECT (the engine has none); AREAS (needs union references).
