# fix: text functions over an error cell (#220)

An error written in the formula (`LEN(1/0)`) is thrown and reaches the cell, but a referenced
cell's error arrives as a value, and `text.ts` read it with `toString` — LEN of a #DIV/0! cell was
7, CONCATENATE "a#DIV/0!", LEFT "#D". A number argument (`LEFT(B1,A1)`) went through `Number` to NaN.

`valueOf` in text.ts reads every argument; an error value is raised with `propagatedError`, as
`=A1+1` raises A1's. `textOf` and the new `numberOf` go through it, and so do TEXT and VALUE.

Verification: tests/engine/test_textErrorArguments.ts (fails on main). Old vs new over generated
text-function formulas on cells mixing text, numbers, booleans, blanks, error formulas and text that
only spells an error: every difference had an argument on an error cell, and the new answer is an error.
