# fix: a bracketed part answers as it does unbracketed (#235)

- A lone reference in brackets was left for the substitution (a blank cell must stay told from
  0), and the substituted text kept its quotes: `=(A1)` was `("hi")`, `=LEN((A1))` 6. The "nothing
  but one reference" shortcut now uses `loneReference`, which looks through brackets that wrap all
  of it, and a range in brackets goes the way a bare range does (it spills).
- `withGroupsEvaluated` skipped any bracketed part holding `:` as a range, a `:` inside a literal
  included, so `=("x"<>"C:")` came back as its text. The test now looks at the part with its
  literals masked.

Verification: `tests/engine/test_bracketedGroups.ts`. Old and new engines over generated formulas
nesting brackets, references (text, number, blank, error), ranges, literals with `:`, operators
and functions (seeded): every formula whose answer changed holds a bracketed lone reference or
range, or a literal with `:`. The changes looked at are the old quoted text or uncalculated part
now calculated (`=("C:")*2` is #VALUE!, `=COUNTA((A1))` over an error cell is 1).
