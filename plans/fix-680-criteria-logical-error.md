# fix: COUNTIF-family criteria that is or names a logical or an error value (#680 row 11)

## Problem

Excel reads a COUNTIF / SUMIF / AVERAGEIF / COUNTIFS / SUMIFS / AVERAGEIFS / MAXIFS / MINIFS criteria
that is, or names, a logical or an error value as that value. The engine did not:

- An error criteria (`B1` holding #N/A, `NA()`, `"<>"&B1` with B1 #N/A, an error element of an array
  criteria) was the call's answer. Excel counts the cells holding the same error:
  `=COUNTIF(A1:A4,B1)` with B1 #N/A over two #N/A cells is 2.
- Text naming a logical (`"TRUE"`, `"=true"`) matched the text "TRUE" as well as the logical TRUE.
  Excel matches the logical cells only, and `"<>TRUE"` every other cell, a blank one included.
- Text naming an error (`"#N/A"`, `"#DIV/0!"`) matched text spelling it as well as the error. Excel
  matches the error cells only.

The recorded answers (formulon `countif_edges`, `criteria_lift`, `ifs`, `error_pair_*`, and the
IronCalc COUNTIF / COUNTIFS workbooks) pin these down.

## Rule

`src/engine/criteriaValue.ts` (pure):

- `valueCriteria(criteria)`: an error value, a logical, or text that is `""`, `=` or `==` (equal) or
  `<>` / `!=` (opposite) followed by `TRUE` / `FALSE` or one of Excel's seven error names, in any
  case, is a value criteria; anything else (orderings, spaces, wildcards, numbers, `#SPILL!`) is null
  and keeps the text criteria as before.
- `valueCriteriaMatcher`: a cell matches when it holds the same logical, or an error of the same
  code; negated, every other cell matches.

`criteriaMatchArg` (registry.ts) reads the criteria argument catching a raised formula error (an
operator such as `&` raises rather than returns one), except the engine's own #ERROR! for a formula
it cannot read. A value criteria returns its matcher with no equality, so the criteria index is not
asked: the call scans. The index stays a superset trivially, and a range it serves holds only texts
and numbers, which a value criteria never matches unless negated.

Blank places past the sheet (`sparseCells.ts`) are counted by `matches("")`: a value criteria does not
match a blank, its negation does, as for the cells read whole.

## Out of scope

- `"<>"` (and `"<>"&blank`) not counting a formula that answers `""`; `"="` / `"*"` against an empty
  text constant: blank-versus-empty-text, not logical or error (IronCalc M9, AB5; formulon
  `countif_notequal_empty_over_mixed`).
- Orderings against a logical or an error (`">TRUE"`): unrecorded, left matching nothing / text.
- Wildcards matching a UTF-16 unit (`?` over emoji): row 20.
- Digit text in a setup cell read as a number: a census artefact.

## Verification

- Unit tests of the pure rule both ways and engine tests over dense, stored (index) and past-the-sheet
  (sparse) ranges: `tests/engine/test_criteriaValue.ts`.
- The recorded cases that now match: `tests/engine/fixtures/criteria-logical-error-excel.json`, run by
  `tests/engine/test_criteriaLogicalErrorExcel.ts`.
- Old against new over every recorded case: no case that matched stopped matching.
- Old against new over generated criteria workbooks (stored, mixed and formula ranges, dense and
  past-the-sheet): every changed answer has a value criteria, and one-condition COUNTIF(S) answers
  agree with an independent count.
