# fix: numbers in E notation (#197)

`=1E3` answered 10: `findCellRefs` looked for a reference at every character, so the `E3` of `1E3`
was read as cell E3. And a cell whose number JS renders in E notation (`1e-7`, `1e+21`) broke any
arithmetic over it, because the `new Function` allowlists had no `e` and the formula came back as text.

- `findCellRefs` skips a whole number token (exponent included) where no reference starts.
- `withoutExponentMarkers` takes out an `e` only between a digit and a (signed) digit; the three
  allowlists (`isSafeArithmetic`, `isSafeComparison`, `isSafeConcatExpression`) test the expression
  without those markers, so every other letter is still refused.
- `extractCellReferences` (editor highlighting) does not start a reference right after a digit.

Out of scope: `=A1&""` over `1e-7` joins JS's `1e-7`, where Excel writes `1E-07`.

Verification: tests/engine/test_exponentNumbers.ts (fails on main).
