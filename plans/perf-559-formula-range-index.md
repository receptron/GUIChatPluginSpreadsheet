# perf: index lookups and criteria over ranges that hold formulas (#559)

## Problem

`valueOnlyRange` (#597, #653) gives an exact-match lookup and a COUNTIF-family equality criteria an
index, but only over a range whose every cell is a stored value. A range whose keys or amounts are
formulas is scanned on every call, so a sheet of per-row lookups or criteria over formula keys grows
with the square of its rows (`yarn bench formulaKeyLookups` and `yarn bench formulaKeyCriteria`).

## When a cached read of a formula range is the read the scan would make

The scan reads through `collectRangeValues`. That read has side effects: it calculates tables that
could spill into the range, calculates any formula there not yet answered (which can close a loop and
report it), and, in a traced pass, notes each read for loop detection. A cached read skips all of
them, so it is served only when the read would have none:

1. **No read is traced** (`trace.recording` false): a traced pass needs every per-cell read noted.
2. **No table could still spill into the range** (`spillsPendingReaching` false): the existing check.
3. **Every formula in the range is already calculated** (`OpenSheet.isCalculated`): reading such a
   cell returns its answer and calculates nothing, so it cannot close a loop or report an error. A
   cell still being calculated is not calculated, so a circular read is never cached.
4. **No probe was undone since the cells were read** (the calculation-wide counter below).

Otherwise `valueOnlyRange` answers null *without reading*, and the caller reads as before. So a call
either reads nothing or makes a read with no side effects: the order of reads never changes.

## The counter

`ProbeJournal.undoneProbes()` counts the early table calculations undone so far in one calculation;
the journal is shared by every sheet the calculation opens, so it is calculation-wide. An entry
remembers the count it was read at and is read again when the count moved.

Why undo is the only event that needs counting: within one pass a cell is written at most once
outside an undo. A formula's answer replaces its own unanswered formula (condition 3 excludes those),
and a spilled value lands only in a cell written blank (a range with a blank cell is not served). So a
range that satisfies 3 holds no cell that a later write can change, until an undo puts cells back and
removes their answers. Recalculation (reach-settling and traced passes) opens fresh sheets, and with
them fresh caches.

## Shape

- `spillProbe.ts`: `undoneProbes` on the journal.
- `openSheetTypes.ts` / `calculator.ts`: `OpenSheet.isCalculated(row, col)`.
- `rangeReading.ts`: an entry admits formula cells (not blanks, not plain `"=..."` texts), keeps
  their coordinates, and is (re)read under conditions 1–4. A range of stored values only behaves as
  before. Indexes stay `exactMatchIndex` / `criteriaIndex`, keyed by the shared `collationIdentity`.
- Values that are not texts or numbers (a logical, an error) leave the range unserved, as before.

## Verification

- `yarn bench formulaKeyLookups 500,1000,2000 calculate` and `yarn bench formulaKeyCriteria 500,1000,2000 calculate`
  (the second added here), run before and after under the same load: the formula-key cases drop
  from growing with the square of the rows to the growth of their stored-value counterparts
  (`lookups`, `criteriaPerRow`), which do not change.
- Differential (throwaway, not kept): the engine at the base commit, copied verbatim, beside the new
  one, comparing whole `calculateWorkbook` results (grids, errors in order, loops) with `Math.random`
  seeded alike: over `formulaRangeGenerator.ts` workbooks (formula keys, blanks, `""`, logicals,
  errors, loops, probes undone, RAND/NOW, OFFSET/INDIRECT) and over the shared `formulaGenerator.ts`.
- Mutations of the new guards, each run through the differential: dropping the undone-probe check is
  caught. Dropping the traced-pass, calculated-formula or pending-spill check is not observable in
  generated workbooks, and they are kept by argument: the first would skip loop-detection notes, the
  second would keep a circular read's placeholder (masked today because a loop sends the sheet to
  traced passes, whose answers replace the first pass's), the third would skip a probe's side effects.
- Permanent: `tests/engine/test_formulaRangeIndex.ts` keeps the generator and the property that
  outlives the old code: ranges spelled the same everywhere (reads kept and shared) calculate exactly
  as ranges spelled differently at every read (no read ever kept). It catches the dropped undo check.

## Left out

- Ranges with a blank cell, or a spill candidate above-left that has not settled.
- Approximate-match lookups (no index today).
