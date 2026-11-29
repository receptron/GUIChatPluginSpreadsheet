# fix: INDEX's 0 position, one-row ranges, and ROWS / COLUMNS of an error (#227)

INDEX could answer one cell only, so a position of 0 (Excel's whole row or column) was #REF!,
and `INDEX(A1:C1,2)` too. Positions went through `toNumber`, so text read as 0.

- `resolveIndexArea` (formulaRefs.ts, pure) replaces `resolveIndexTarget`: the rows and columns a
  pair of positions picks, every line for a 0, null (→ #REF!) outside the range.
- INDEX is a spilling function now: one cell is that cell, more is a table that spills or is read
  as a range by the function around it (`SUM(INDEX(A2:D9,0,3))`). With the column left out a
  one-row range reads its position as the column. Positions are read as numbers (`numberArg`):
  text that is not a number is #VALUE!, an error is itself.
- ROWS / COLUMNS of a call answering one error (an XLOOKUP that found nothing) answer the error
  rather than counting a 1×1 table.

Making INDEX spill changes how every formula holding it is read (as an expression over arrays).
Old vs new was run over generated INDEX formulas inside SUM, MAX, ROWS, IF, VLOOKUP, IFERROR, `&`,
`*`: the differences are 0 positions, one-row ranges, text positions (now #VALUE!), and INDEX
behaving as a reference does in Excel (`SUM` over a text cell is 0, `ROWS` of a column past the
range #REF!). It needed #208 first: before it, `IF(INDEX(out of range)>2,…)` took the true branch.

Out of scope: `INDEX(A1:C2,2)` on a two-dimensional range with the column left out stays one cell
(Excel 365 answers the whole row).

Verification: tests/engine/test_indexWholeLine.ts; test_parseRangeBounds.ts and
test_lookupFunctions.ts rewritten for the 0 rule.
