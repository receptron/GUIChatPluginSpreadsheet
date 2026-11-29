# fix: an error value written in a formula is that error (#224)

The formula reader had no word for an error value, so `=IFERROR(#N/A,1)` answered the text
"#N/A", `=ISNA(#N/A)` FALSE, and `=#DIV/0!+1` came back as its own text.

- `errorLiterals.ts`: `loneWrittenError` (a formula that is one error code, perhaps in brackets)
  and `firstWrittenError` (the first code written outside a string literal). The codes are
  `SPREADSHEET_ERRORS`, read in any case and shown in Excel's spelling.
- `evaluateFormula` answers the error value for a lone code, so a function argument such as
  IFERROR's or ISNA's receives the error. A code left among the operands once the calls are
  evaluated is thrown as the formula's error, as an errored call's is.

Left as it was: which of several errors wins follows the engine's order (calls first), not
Excel's left-to-right; `A1#` (a spill reference) is not read.

Verification: `tests/engine/test_errorLiterals.ts`. Old and new engines over generated formulas
holding no written error (with `#` in text, a quoted sheet name and `A1#`) give the same answers.
