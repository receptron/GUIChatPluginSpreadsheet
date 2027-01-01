# .ods round trip: generate formulas as the writer reprints them (#1867)

## Why

The .ods writer stores a formula as Excel stores it, which drops redundant brackets. agentcalc can answer differently
with and without them (receptron/agentcalc#265), so a generated workbook holding such a formula calculates one value
before the download and another after it. agentcalc closed that issue as not to be fixed (owner's decision of
2027-01-01), and agentcalc 1.6.1 still fails seed 921728.

## Decision (owner)

Avoid the form in the .ods round-trip test only; other tests' formulas are unchanged.

## Change

- `tests/core/odsWorkbooks.ts`: `reprinted(formula)` is the formula in Excel's stored spelling (`excelStoredFormula`,
  read back with `importedFormula`), which the .ods writer starts from. Generated workbooks use that spelling, so the
  writer drops no brackets; the reader's own differences (`TRUE()`, shortened ranges) are the ones the round trip already
  normalises. The logical-before-sheet-span filter now looks at that spelling too.
- `tests/core/test_odsRoundTrip.ts`: every formula of every generated workbook reprints to itself, checked before its round trip; a bracketed range corner reprints
  without its brackets.

## Verification

- `ODS_ROUND_TRIP_SEED=921728` passes; several other seeds pass.
- With the generator giving the written formulas again, the new property test and the round trip fail on seed 921728.
