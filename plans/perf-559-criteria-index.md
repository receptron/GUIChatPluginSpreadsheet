# perf: answer COUNTIF-family equality criteria from an index (#559)

## Problem

A COUNTIF, SUMIF, AVERAGEIF, COUNTIFS, SUMIFS, AVERAGEIFS, MAXIFS, MINIFS or COUNTUNIQUEIFS per row over a whole column reads the column and tests every cell on every call, so a workbook of such formulas takes time that grows with the square of its rows. The profile (`yarn bench criteriaPerRow 2000 calculate` under `--cpu-prof`) puts most of it in reading the range, the rest in testing cells.

## Change

- A range of stored values only (`valueOnlyRange`, from #597) is read once per calculation and now also carries a lazy `criteriaIndex` (`src/engine/criteriaIndex.ts`, pure).
- An equality criteria (`"apple"`, `5`, `"=5"`, `"==5"`) is described by `equalityCriteria` in `registry.ts`, next to `parseCriteria` and using the same operator pattern and `criteriaNumber`, so the two cannot read a criteria differently.
- The index answers a superset of the matching rows; every candidate is still tested with the criteria's own matcher, so the index decides only which rows are tested:
  - ASCII text is filed by its lowercase (two ASCII texts are equal under `iu` exactly when they lowercase alike);
  - any other text by its shape: its length in code points, with the characters no other character folds to or from kept (ASCII non-letters, CJK punctuation, kana, ideographs, hangul) and the rest blanked;
  - cells holding a number by that number.
- Wildcards, the `~` escape, orderings (`>`, `<=`, …), `<>`, a bare `=` and logical criteria are left to the scan, as before.
- The handlers read through `criteriaRows.ts`; `rowsMeetingAll` returns the matched row numbers and tests only the shortest candidate list among the conditions.

## Left out

- **Orderings** (`">"&A1`) over a column, which the `columnFormulas` shape uses, stay a scan.
- **Ranges holding formulas** (item 2 of the remaining #559 work, and formula-key lookup tables) are not cached. A range read reused across calls would have to stay right through the calculator's undo journal (an early table calculation can be undone, reverting written cells), the loop trace that notes every read of a formula cell, and recalculation passes. That needs a calculation-wide generation count bumped by every write and undo, checked before a cached read is reused; it belongs in its own change.

## Verification

- `test_criteriaIndex.ts`: generated cells and criteria (`criteriaGenerator.ts`) checked against a scan of every row; every code point checked against the caseless ranges under the running engine's `iu` matching; worked cases (Kelvin sign, kana, numbers held as text) through the engine.
- Differential run: the merge base's engine beside this one over generated workbooks of the nine functions, with blank, formula and logical cells mixed in so both the indexed and the scanned paths run, compared whole.
- `yarn bench criteriaPerRow 500,1000,2000 calculate` before and after.
