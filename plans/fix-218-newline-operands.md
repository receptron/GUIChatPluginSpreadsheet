# fix: text with a line break inside an expression (#218)

`renderOperand` writes a text value into the expression run by `new Function` as a JS string
literal. It escaped `\` and `"`, not a line break, which a JS string literal cannot hold raw, so
`=A1&"z"` over a multi-line cell was a syntax error, shown as #ERROR!. Now `\n`, `\r`, U+2028 and
U+2029 are written as their escapes.

Every substitution of a text value goes through `renderOperand`, so the change was run old vs new
over generated formulas (`&`, comparisons, IF, LEN, COUNTIF, MATCH, VLOOKUP, …) on cells mixing
line breaks, quotes, backslashes and errors: every difference was an #ERROR! on the old side. The
generator's inputs and the property (JS reads the rendered text back as the same text; a
multi-line cell joins, measures and compares as itself) are kept in the test.

Verification: tests/engine/test_lineBreakOperands.ts (fails on main).
