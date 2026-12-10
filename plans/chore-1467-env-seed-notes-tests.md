# chore: env-var seed for the two notes property tests (#1467)

Part of #1444.

## Problem
`tests/core/test_cellNotes.ts` ("readCellNotes over generated entries") and
`tests/vue/test_xlsxNotes.ts` ("round-trips generated notes") seed from the clock and
print the seed, but a printed seed cannot be replayed without editing the test.

## Change
Follow the repo convention (`tests/core/test_editOrigins.ts`):

- `const SEED = Number(process.env["CELL_NOTES_SEED"] ?? Date.now() % 1_000_000);`
- `const SEED = Number(process.env["XLSX_NOTES_SEED"] ?? Date.now() % 1_000_000);`
- print `CELL_NOTES_SEED=<seed>` / `XLSX_NOTES_SEED=<seed>`, so the log line is the rerun setting.

## Verification
Run each touched test twice with the same env value: the same seed is printed and the test passes.
Format, lint, build and typecheck locally; the full suite runs in CI (machine load is high).
