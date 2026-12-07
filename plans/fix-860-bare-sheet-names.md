# Bare sheet names that mix ASCII with other letters (#860, part of #680)

## Problem

`=Z0日!B1`, `=TRUE0é!B1`, `=R0é!B1` answer `#NAME?` although the sheet exists; `INDIRECT("Z0日!B1")` and `='Z0日'!B1` read it. ADDRESS writes these names bare, as Excel does, so its text does not read back when pasted into a formula.

## Cause

Three readers cut a name at its first non-ASCII letter or digit:

- The tokenizer (`formulaTokens.ts`) reads a word as ASCII letters, digits, `_`, `.`, `$`, `\`. `Z0日!B1` is cut into the word `Z0`, then `日`, then `!`; the off-grid pass sees `Z0` as a cell past the grid not followed by `!` and writes `#NAME?`. Range chains and 3-D spans are cut the same way.
- The name scanner (`calledText.ts`) reads `Sheet日!B1` as the name `Sheet`, not followed by `!`, so the function value pass takes it for the function SHEET used as a value (`=1+Sheet日!B1` is `#VALUE!`).
- The `%` operand (`percentOperator.ts`) runs back over ASCII name characters only, so `日!B1%` divides `!B1` alone.

## Rule

- A sheet name that may stand bare is one run of the reader's `UNQUOTED_SHEET_NAME` (letters of any script, digits, `_`, `.`, not opening with a digit or `.`). ADDRESS (`sheetNameQuoting.ts`) already takes its bare run from this pattern; the readers now take it from the same place: `bareSheetNameAt` in `sheetReference.ts`, and the `%` operand from its character set.
- `bareSheetNameAt` reads such a run whole when `!` follows it, or `:` and another such run and then `!` (the first sheet of a 3-D span); never from inside a longer run. The tokenizer makes it one word; the name scanner takes it where it runs on past the ASCII name or cell there. On ASCII text both read what they read before, so only names holding a non-ASCII letter or digit change.
- A bare name for which no sheet exists answers `#REF!`, as the recorded `missing_sheet_is_ref_error` (`=Sheet9!A1`) and the engine's `=日本!B1` already do.
- Names ADDRESS quotes (a whole cell reference, `R`, `C`, `R<n>K<n>`, TRUE, FALSE) keep today's reading: written bare, they reach the sheet of that name when one exists. Excel's answer for such a formula is not recorded; the choice is recorded on #680.

## Out of scope

- Non-ASCII names bound by LET or LAMBDA (`=LET(é,2,é*3)`) answer `#NAME?`; the engine's name readers are ASCII-only. Separate from sheet prefixes.
- A 3-D span whose end is an ASCII name shaped like a cell past the grid (`=SUM(A0:Sb!B1)` with a sheet `A0`) answers `#REF!`; unchanged here.

## Verification

- census2 old against new over the reference and cross-sheet goldens.
- Old against new over generated sheet names: each name's ADDRESS text, pasted into a formula, read back to its own sheet; also with no such sheet. Every changed answer explained.
- Permanent test: the generator and the round-trip property (ADDRESS's text for any generated name reads back to that sheet as a direct reference, alone, in a range, and in a 3-D span).
- Full engine suite and fixtures (the change is on the formula-reading path).
