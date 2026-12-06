# Fix #687: AGGREGATE / SUBTOTAL rules Excel's recorded answers pin down

Part of #680 (rows 4 and 18). Every rule below is fixed by recorded Mac Excel 365 answers (formulon goldens
`aggregate*.golden.json`, `subtotal.golden.json`, `cancellation_snap_scope.golden.json`).

## Rules

1. **AGGREGATE 1–13 refuse a value.** An argument after `options` is classified from its text and whether it names
   a reference:
   - `reference`: a plain reference, or one `referenced()` (the ISREF reading) resolves to areas;
   - `call`: anything else holding a function call or a spill `#` — it may still answer a reference
     (XLOOKUP does in Excel, ISREF does not know yet), so it keeps today's reading;
   - `value`: a literal, an array constant, an operator expression (`A1:A3*1`), a name bound to a value.
   Function 1–13 with a `value` argument answers `#VALUE!`.
2. **The fourth argument is lifted.** When it evaluates to an array, AGGREGATE answers one result per element,
   the element written in place of the argument. It is lifted when it is a `value`, and for 14–19 also when it
   is a `call` (k is a value there; today an array k is `#VALUE!`). A reference is never lifted (unrecorded).
   For 1–13 the elements are refused one by one, so `AGGREGATE(9,4,A1,{1,2})` is `{#VALUE!,#VALUE!}`.
3. **14–19 over a reference read only filled cells.** The raw read gave a blank cell 0, which PERCENTILE.EXC,
   SMALL and QUARTILE counted.
4. **A nested total is a formula calling SUBTOTAL or AGGREGATE anywhere.** Told from its tokens: a word
   `SUBTOTAL`/`AGGREGATE` (an `_xlfn.` prefix allowed) followed by `(`; quoted text and sheet names never count.
   SUBTOTAL and AGGREGATE options 0–3 skip the same cells. A cell a table spilled into takes its anchor's formula
   (a new context hook, `answeringFormula`, read through the calculator's existing `writtenCellAt`).

The rules are pure functions in `src/engine/aggregateArguments.ts` (classification, refusal, lifting) and
`src/engine/aggregateOptions.ts` (`holdsNestedTotal`), each tested both ways.

## Not done

- Rows hidden by a filter (IronCalc `filters` sheet): a workbook here has no hidden rows.
- Intersection `A1:A3 A2:A4` (#680 row 23), LET names `r`/`c` (census artefact), the cancellation snap (#646).
- Lifting a reference k, or arguments after the fourth: no recorded answer.
- A spilled cell on another sheet: `writtenCellAt` follows anchors on the formula's own sheet only.

## Verification

- `tests/engine/fixtures/aggregate-subtotal-excel.json`: every recorded case these rules fix, run by
  `tests/engine/test_aggregateSubtotalExcel.ts`.
- The census harness over every formulon / IronCalc golden, old engine (origin/main) beside new: no case that
  matched stops matching.
- Generated workbooks using SUBTOTAL / AGGREGATE, old beside new: every changed answer explained.
