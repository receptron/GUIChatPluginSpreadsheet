# fix: string literals read as Excel writes them (#201)

The evaluator's literals are JS ones (`\` escapes the next character), because a cell's text is
written into an expression that way and `new Function` reads it back. A literal the user wrote
was read in that form too, so `="a""b"` was a""b, and a backslash broke the formula
(`="x"&"C:\"` was #ERROR!).

- `stringLiterals.ts`:
  - `internalLiterals` rewrites the formula a cell holds into the evaluator's form once, as it
    enters evaluation (calculator.ts): `""` inside a literal is one quote and `\` is a character,
    each literal written with `renderOperand`. Text between apostrophes (a sheet name) is left alone.
  - `literalText` reads a literal in that form back as its text; `isLoneLiteral` moves here.
- The places that took a literal's text by dropping its quotes read it through `literalText`:
  a formula that is one literal, the evaluator's last fallback, IF / IFS branches (which now take
  a lone literal only, so `IF(TRUE,"a"&"b",1)` joins instead of answering `a"&"b`), array
  constant elements, and the condition reader.
- TEXT no longer strips a quote from each end of its format: the format arrives as its text, so
  `TEXT(1,"""$""0")` and a format held in a cell (`"$"0`) keep their quotes.

Left as it was: a bracketed part holding `:` inside a literal (`=("x"<>"C:")`) is taken for a
range and not evaluated; a bracketed lone reference to a text cell (`=(A1)`) comes back quoted.
Both happen on main with any text and are separate.

Verification: `tests/engine/test_stringLiterals.ts`, whose generated check writes each text as a
literal and as a cell the formula refers to and requires the same answer (seeded). Old and new
engines were run side by side on the cell-reference form of those formulas: no difference without
a bracketed part; with one, old answers that showed escapes (`LEN((IF(TRUE,B1,N1)))` counting
`\`) now read the text.
