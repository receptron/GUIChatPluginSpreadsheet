# Near-whole text positions snap as Excel reads them (#1029)

Part of #680 (census3 rerun at 0f44b45f, the biggest unclaimed open group) and of #646.

## Problem

SUBSTITUTE's instance, FIND/SEARCH/FINDB/SEARCHB's start and REPLACE/REPLACEB's start only truncate, so
`=FIND("b","abcb",2.9999999)` starts at 2 where Excel starts at 3 and answers 4. Mac en-US, Mac ja-JP and Win
ja-JP record the same answers. #670/#674 snapped the other whole-number arguments; these were left out.

## Rule (from the recordings, edges from formulon)

- A position or instance below 1 as written is refused as before (formulon checks `d < 1` before snapping, so
  `0.9999999` stays `#VALUE!`).
- Otherwise the value is snapped to a whole number within 2^-22 and truncated (`snappedWhole`).
- Unchanged, as recorded: MID's start and count, REPT's count. REPLACE's and REPLACEB's count stay truncated
  (formulon `coerce_to_truncated_int`; no recording).
- CHAR's code: en-US snaps, Mac and Win ja-JP truncate (recorded). Locale split; the engine follows Mac ja-JP
  and keeps truncating.

## Approach

- `src/engine/textPosition.ts`: pure `snappedPosition(value)`; at or above 1 it is `snappedWhole(value)`, below
  1 the plain truncation the callers already refuse.
- The handlers of SUBSTITUTE, REPLACE, REPLACEB, FIND, SEARCH, FINDB and SEARCHB read the argument through it.

## Verification

- census old vs new over every golden on the four targets: the snap cases of these functions newly match, none
  lost.
- Old/new differential over generated calls (whole, ±1e-7, ±3e-7, ±0.5 offsets, values below 1, negatives,
  text and logical arguments): every changed answer equals the call written with `snappedWhole` of the argument.
- Permanent tests in `tests/engine/test_textPosition.ts`: the rule both ways, recorded cases, boundaries, and a
  generated property with a printed seed (`TEXT_POSITION_SEED`).
