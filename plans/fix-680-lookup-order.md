# Lookups: array lookup values, Excel's search order, blank cells (#680 rows 12 and 17, #679)

Part of #680.

## Problem

The census of Excel's recorded answers (formulon Mac 365 en-US / ja-JP, IronCalc workbooks) shows the
lookups answering otherwise in these ways:

- A lookup value that is an error (a cell, or one element of an array lookup value) is searched for
  instead of being the answer (`=MATCH(#REF!,A1:A2,0)` is #REF!, `=XMATCH(A1:A3,…)` with A3 `=1/0`
  answers #DIV/0! in that lane).
- XLOOKUP reads `if_not_found` before searching, so `=XLOOKUP(A1:A3,D1:D3,E1:E3,1/0)` is #DIV/0!
  in every lane, found or not. Written empty, it answers "" where Excel answers #N/A.
- MATCH 1, VLOOKUP/HLOOKUP TRUE and LOOKUP scan the list linearly. Excel bisects it, so over an
  unsorted list or one with error cells it lands elsewhere (`=MATCH(15,{30;10;20},1)` is 2).
- XLOOKUP/XMATCH next smaller/larger compare only values of the lookup value's kind. Excel orders
  every kind: numbers, texts, logicals, errors, blanks (`text sorts after numbers`).
- XLOOKUP/XMATCH search modes 2 and -2 scan linearly instead of bisecting.
- Match mode 3 (regular expression) is refused.
- A blank cell matches a 0 or an empty text, and TRUE matches 1. Excel matches a blank cell only with a
  blank lookup value in XLOOKUP/XMATCH (MATCH, VLOOKUP, HLOOKUP and LOOKUP read a blank lookup value
  as 0), and a logical only with the same logical.

## Rules (pure functions)

- `functions/lookupSearch.ts`: the search kernels ported from Formulon's `binary_search.h`
  (`approximateSearch`, `descendingScan`, `sortedSearch`). Credited in THIRD_PARTY_NOTICES.
- `functions/lookup-math.ts`: `classicOrder` (same kind or foreign), `crossTypeOrder` (kind rank,
  then value; errors in ERROR.TYPE order), `approximateMatchIndex` (now the kernels),
  `binarySearchIndex`, `isNearerOnSide` (cross-type), `isSameLookupCell` (blank rule),
  `isSameLookupValue` (a logical only equals the same logical), `firstMatchingText` (regex mode).
- `LookupCell = CellValue | null`: null is a blank cell (read by comparing the raw read, where a
  blank is 0, with the blank-keeping read, where it is ""), or XLOOKUP's blank lookup value.

Text comparisons keep #669's `compareText` and `lookupTextKey`.

## The exact-match index

The index (#673) answers only exact matches over ranges of stored texts and numbers, which hold no
blank and no logical. The changed equality differs from the old one only where a blank cell, a
logical or a blank lookup value takes part, so the index's answers stay the scan's. A blank lookup
value (null) and the binary search modes never use the index.

## Out of scope (recorded, still different)

- `=MATCH(A1:A2,D1:D3,2)`: Excel reads match type 2 as 1 only for an array lookup value; the lifted
  call cannot tell its lanes from a scalar call.
- A text or number stored as the other (`"13"` vs 13, `="0"` vs a blank read as 0): the loose
  text-number equality stays.
- VLOOKUP/HLOOKUP/MATCH argument-shape errors (a one-cell table holding an error, an error index from
  a cell), MATCH over a lone text (`#VALUE!`), XLOOKUP returning a reference blank (COUNTA/ISBLANK).
- ja-JP collation of `ー`/`ゝ`, full-width digits, characters outside the BMP (row 20).

## Verification

- Unit tests of each rule, both ways, in `tests/engine/test_lookupSearch.ts`.
- `tests/engine/fixtures/lookup-order-excel.json`: every recorded case this change fixes, run by
  `tests/engine/test_lookupOrderExcel.ts`.
- Old vs new over the whole recorded set: none that matched stops matching (except one IronCalc case
  whose setup stores an empty text, which a cell here cannot hold).
- Old vs new over generated lookup workbooks, index path and scan path: every changed answer
  explained.
