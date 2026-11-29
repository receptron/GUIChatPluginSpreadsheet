# feat: TOCOL, TOROW, WRAPROWS, WRAPCOLS and EXPAND (#267)

All five were #NAME?: laying a table out as one column or row, folding a column into rows or
columns of a given length, and growing a table with padding.

- `reshapeMath.ts` (pure), as Microsoft's pages define each: TOCOL / TOROW's ignore (0–3,
  truncated; another is #VALUE!) and scan order, #CALC! when nothing is left; WRAPROWS / WRAPCOLS
  (#VALUE! for a table that is no row or column, #NUM! for a count below 1, the last line padded,
  #N/A by default); EXPAND (a size left out keeps the table's, a smaller one is #VALUE!).
- `functions/reshape.ts`: the handlers, spilling. TOCOL / TOROW read a reference's blank cells
  as blank only when told to leave blanks out; otherwise they read the table as the other table
  functions do (a blank as 0).

Verification: `tests/engine/test_reshape.ts`, with a generated check that wrapping a vector and
reading it back gives the vector.
