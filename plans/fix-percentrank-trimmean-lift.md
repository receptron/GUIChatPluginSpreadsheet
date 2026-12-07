# PERCENTRANK / TRIMMEAN: lift an array argument; no numbers in the data is #N/A (#1047)

Part of #680 (census row 4 of the ad9e3bac grouping).

## What Excel records

`stats_scalar_argument` on Mac en-US, Mac ja-JP and Win ja-JP:

- TRIMMEAN's percent, and PERCENTRANK / PERCENTRANK.INC / PERCENTRANK.EXC's x and significance, given an
  array or a range answer element by element, as LARGE's k does (`TRIMMEAN(A1:A7,{0,0.5})` is `{40,40}`,
  `PERCENTRANK(A1:A7,35,{1,2})` is `{0.4,0.41}`).
- PERCENTRANK over a blank cell is `#N/A`, where the engine answered `#NUM!`.

## Change

- `registry.ts`: TRIMMEAN joins the k-of-a-list functions (place 1 lifts); the three PERCENTRANK names lift
  at places 1 and 2. The evaluator's existing element-by-element machinery does the rest.
- `shape-math.ts` / `descriptive-math.ts`: data holding no number reads as an x outside the data, `#N/A`.
  Fewer than one significant digit is still `#NUM!`, and is checked first (no recorded case has both).

## Proof

- Recorded cases: the lifted ones join `array-arguments-lifted-excel.json`; the no-data ones are in
  `percentrank-no-data-excel.json`.
- The generated element-by-element test in `test_arrayArgumentsLifted.ts` gains templates for the four
  functions (seed printed).
- Census, main vs branch, over every golden of the four targets whose formulas name these functions.
- Old/new differential over generated calls: every changed answer is either a lifted array argument or
  data holding no number.

## Out of scope

The `mixed_col`, `data_ref_text` and `data_two_refs` cases of the same file: the census's digit-text setup
artefact. They match when the text is held as text.
