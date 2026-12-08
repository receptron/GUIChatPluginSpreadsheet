# SUMPRODUCT row-by-row reads add in the dense order (#1139, part of #676)

## Problem

`sumOfFilledProducts` (#1126) adds the blank rows past the sheet as count × product, which equals the dense
sum only when no addition can round. A fractional blank-row product (`A1:A1048576+0.5`) fails that, and
`sumproductHandler` reads every argument densely instead: a cell read per row of the sheet.

## Rule

Add exactly as `sumOfProducts` adds over the tables written out whole: each row's products across its
columns from 0, then the row sums in order from 0. Rows where no grid keeps a place all have the same row
sum (`unkeptRowSum`, made once from the fillers); they are added one by one in their place between the
kept rows. A zero row sum is skipped (adding +0 to a sum begun at +0 changes nothing). No dense fallback is
left, so `sumproductHandler` drops `readsWhole` / `sumOfReads`.

## Proof

- Old/new differential (`calculateWorkbook` JSON compared whole) over the row-local, shared-element,
  kept-read and looping row-local generators, plus a generator variant with fractional addends.
- `test_filledProducts.ts`: over generated grids (fractions, large numbers, errors, text, logicals) the sum
  equals `sumOfProducts` over the tables written out whole, compared with `Object.is`, for every seed.
- Full suites, census old vs new, `yarn bench` old vs new, mutation check.
