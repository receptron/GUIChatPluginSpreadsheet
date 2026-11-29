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
and functions (seeded): every difference is one of the two cases above now calculated — no
formula that answered a value before answers a different value except where its old answer
came from the quoted text or the uncalculated part.
