# Duplicated blocks inside src/ (full jscpd list)

Issue: #938

scoria uploads a capped subset of jscpd findings. This removes every clone jscpd reports between
two `src/` files (scoria's flags: `--min-tokens 50`), keeping one copy of each:

- `withBodyRows` in sortView.ts: the tbody-rows rewrite `withRowOrder` and filterView's `withoutRows` share.
- `rangeArgumentError` in referenceCalls.ts: the computed-range argument check OFFSET and TRIMRANGE share.
- `nextNonSpace` exported from calledText.ts for functionValues.ts.
- `withinAYear` exported from dayCount.ts for bondDayCount.ts.
- `asRange` exported from alignedRange.ts for subtotalRanges.ts.

Clones between `src/` and `tests/` are left: the test copies are independent oracles or generators.

## Verification

- Old code (origin/main, verbatim) beside new over generated inputs, whole results compared:
  `withoutRows`, `withRowOrder`, `daysInYear`, `rangesWithout`, `alignedValueRange`,
  `functionValueUsesWritten`, `calledTextKind`, and whole workbooks (OFFSET, TRIMRANGE, YEARFRAC,
  COUPDAYS, ACCRINT, SUMIF/AVERAGEIF with a single-cell value range, SUBTOTAL, MAP/REDUCE with function values).
- A deliberate bug in each shared copy is caught.
- Full check chain; jscpd reports no clone between two `src/` files.
