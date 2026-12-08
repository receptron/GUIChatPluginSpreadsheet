# fix: MAKEARRAY's array counts, and a LAMBDA helper's array written empty (#1130)

Part of #645 and #680. Finishes the leftovers #1076 reported.

## Problem

- `=INDEX(MAKEARRAY({2,2},,LAMBDA(r,c,r)),2)` is `#VALUE!`; Excel answers 1 (recorded).
- `=MAP(,LAMBDA(x,x+1))` is `#VALUE!`: the array MAP, BYROW, BYCOL, REDUCE and SCAN hand a LAMBDA, written
  empty, is read as empty text. LET reads a value written empty as a blank (recorded: `=LET(x,,x)` 0,
  `=LET(x,,ISBLANK(x))` TRUE).

## Rule

- MAKEARRAY's rows and columns are one value each beside its LAMBDA: an entry in `ONE_VALUE_BESIDE_A_LIST`
  (registry.ts), as SEQUENCE's counts. An array there answers element by element, each element the first cell.
- `elementSource` (let-lambda.ts) reads an argument written empty through `emptyValueText` (letEmptyValue.ts, pure),
  the reading LET's binding already uses: one blank element.

## Checked, no change

- A call still `#ERROR!` with an empty argument is a wrong count of paired places (`=SUMIFS(1,,1,1)`), `#ERROR!`
  written in full too: Excel refuses it at entry.
- Optional places: every recorded case already matches (an empty optional place is left out, `FIXED(1.234,)`).
- Table places (`MMULT(1,)`) and a LAMBDA place written empty (`BYROW(1,)`): `#VALUE!`; nothing recorded.
- WORKDAY holidays from a call answering a reference: same as the reference written.

## Verification

- Tests both directions for the two rules, plus the recorded MAKEARRAY case.
- Old/new differential over generated calls (every registered function, an empty argument in each place, several
  fillers); every changed answer explained by one of the two rules.
- Census of every recorded case writing an empty argument, before and after: none lost.
- Mutation check: drop each rule and see the tests fail.
