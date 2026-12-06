# Logical text arguments and the intersection operator (#702, #680 rows 22 and 23)

## Problem

- Row 22: AND, OR and XOR read text given directly as a number or as empty: `OR("")` is FALSE, `AND("1")` TRUE,
  `AND("",TRUE)` FALSE. NOT and IF read `"0"` and `"1"` as numbers and trim `"  TRUE  "`.
- Row 23: a space between two references, Excel's intersection operator, is refused: `SUM(A1:C3 B1:B5)` is
  `#ERROR!`, and `ROWS(C1:D3 D1:E2)` reads only the first range.

## What Excel answers

Recorded: IronCalc's `LOGICAL/AND_OR_XOR` workbook, and formulon's `text_to_bool_probes`, `intersect_operator`,
`areas`, `aggregate_reference_arguments` and `locale_tokens` goldens. Where nothing is recorded, formulon's own
rules (`logical_coerce`, `coerce_to_bool`, `compute_intersect_rect`), which it fits to its recordings.

- A text value read as a logical (IF, NOT, a flag argument): only `TRUE` / `FALSE` in any case, exactly so.
  A number's text and padded words are `#VALUE!`.
- AND / OR / XOR, text given directly: `TRUE` / `FALSE`, spaces around allowed, is that value; empty or spaces only
  is skipped (`AND("",TRUE)` is TRUE); other text is `#VALUE!`; nothing left is `#VALUE!`.
- Intersection: the cells both references cover, `#NULL!` for none, `#REF!` for two sheets (not recorded). A chain
  intersects left to right.

## Approach

- `logicalValues.ts`: `isLogicalText` accepts only empty text (a blank cell reads so) and the two words.
  `directListValues` reads a value AND / OR / XOR are given directly; `functions/logical.ts` routes its three
  direct paths through it.
- `referenceIntersections.ts`: pure. `writtenArea` reads a run of reference tokens (`referenceRuns`) as a
  rectangle, `intersectedArea` intersects two, `areaText` writes the result back. `withIntersectionsWritten`
  finds runs separated by spaces only and writes each chain as its overlap, so every function downstream sees a
  plain reference (ROWS, AREAS, INDEX, AGGREGATE). A chain is left alone where a `:` or `!` stands next to it
  (spaces between allowed), `@` before it or a spill `#` after it, since those bind tighter than the space.
- `calculator.ts` `readAsExcel`: the rewrite runs last, after the chain and off-grid passes.
- `sheetNames.ts`: `unquotedSheetName`.

## Verification

- Unit tests both ways: `test_logicalText.ts`, `test_referenceIntersections.ts`.
- Harvested generators: `test_logicalTextGenerated.ts` (reference updated to the rules above) and
  `test_referenceIntersectionsGenerated.ts` (chains of generated areas against a cell-by-cell count; the general
  generator's formulas with spaces beside punctuation left as written).
- Fixture: the recorded cases that newly match, `tests/engine/fixtures/logical-text-intersection-excel.json`.
- Census old vs new over every recorded case; generated old vs new differential with spaces inserted at random
  token boundaries, each changed answer classified.
- The demo card in a browser.

## Left out

- An operand that is a call, a name or a bracketed union (`OFFSET(A1,0,0) A1:B2`, `(A1,B1) C1`): unchanged.
- `NOT("")`: the engine cannot tell empty text from a blank cell, so it stays TRUE.
- Spaces other than U+0020 between references (tab, line break): unchanged.
- INDIRECT's text and defined names do not pass through the rewrite.
