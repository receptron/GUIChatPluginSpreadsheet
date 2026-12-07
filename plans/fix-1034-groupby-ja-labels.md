# GROUPBY/PIVOTBY labels follow Mac ja-JP (#1034)

Part of #680 (census3 rerun, ranked by the agent) and of #619.

## Problem

Mac ja-JP and Win ja-JP write the labels GROUPBY and PIVOTBY make up in Japanese: `合計` (Total), `総計`
(Grand Total), `行フィールド 1` (Row Field 1), `列フィールド 1` (Column Field 1), `値 1` (Value 1). en-US writes
English, and so did the engine. Most of the recorded ja-JP GROUPBY/PIVOTBY cases differ only there.

## Decision

A locale split. The engine has one locale and follows Mac ja-JP, the standing rule (DOLLAR #943, TRIM #895).
The en-US recordings of these labels stop matching on purpose. Recorded on #680.

## Approach

- `src/engine/functions/groupByLabels.ts`: the label words as data and `generatedFieldNames(kind, count)`; the
  number after a half-width space, as recorded.
- `group-by-math.ts` (`grandTotalLabel`) and `group-by.ts` (field_headers 2) read them.
- Fixtures: `groupby-pivotby-excel.json` (en-US source) takes the Mac ja-JP recording of each same case, and
  `pivotby-relative-to-excel.json` keeps Excel's Japanese labels instead of reading them as English.
- Tests, README and samples that state the labels are updated.

## Verification

- census old vs new on the four targets: the ja-JP/Win ja-JP label cases newly match; the only lost cases are
  en-US label cases.
- Old/new differential over generated GROUPBY/PIVOTBY calls: every changed answer differs only in label cells,
  each an English label replaced by its ja-JP word.
- Tests for the label table both ways and the recorded cases.
