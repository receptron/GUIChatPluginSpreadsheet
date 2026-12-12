# fix: "a copy calculates as its source" is false for a sheet on a loop through another sheet (#1698)

## Symptom

`tests/core/test_housekeepingEdits.ts` › "a copy calculates as its source, and every other sheet is stored and calculated as it was" fails for `HOUSEKEEPING_SEED=977834`: the copy of `Data` answers `#VALUE!` in A1 and B3 where `Data` answers `#REF!`.

## Root cause: the property, not the engine

`Data!A1` is `=SUM(Model!A1:B2)` and `Model!B2` is `=Data!A1`: a circular reference through two sheets, so `Data!A1` shows `#REF!` as every loop cell does (README, circular references), and `Data!B3` (`=A1*2`) takes it.

The copy's A1 has the same formula, but `Model!B2` still reads `Data!A1`, not `Copy!A1`: no sheet reads the copy, so the copy is on no loop. It reads the loop as any outside cell does, and `SUM` answers the first error of its range, `Model!A1`'s `#VALUE!`. `Data!C3`, the same formula outside the loop on the source sheet itself, answers `#VALUE!` too, and the same formulas with the loop replaced by a plain `#REF!` cell answer `#VALUE!`. Excel's duplicate behaves the same way: references to other sheets are kept, so a loop that leaves the source sheet does not pass through its copy.

So a copy equals its source only when no circular reference runs through the source sheet and another sheet. A loop wholly inside the source is copied with it and gives the same values.

## Fix (test only)

- Every trial: the copy calculates as its own formulas over every other sheet frozen to its calculated values (errors written back as their literal formulas). No sheet reads the copy, so this holds with or without loops.
- Trials with no circular reference through the source and another sheet (the engine's `circularLoops`): the copy also calculates exactly as its source, as before.
- A deterministic test pins the recorded workbook both ways: the copy differs from its source exactly at the loop cell and the cell reading it, and with the loop broken the copy equals its source.
- `HOUSEKEEPING_SEED` still reruns any seed.

## Verification

- The recorded seed passes; a seed sweep (printed) finds the copy differing from its source only in trials with such a loop, and the frozen oracle matching the copy in every trial.
