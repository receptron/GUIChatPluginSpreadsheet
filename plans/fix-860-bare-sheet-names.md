# Bare sheet names that mix ASCII with other letters (#860, part of #680)

## Problem

`=Z0日!B1`, `=TRUE0é!B1`, `=R0é!B1` answer `#NAME?` although the sheet exists; `INDIRECT("Z0日!B1")` and `='Z0日'!B1` read it. ADDRESS writes these names bare, as Excel does, so its text does not read back when pasted into a formula.

## Cause

The formula tokenizer (`formulaTokens.ts`) reads a word as ASCII letters, digits, `_`, `.`, `$`, `\`. `Z0日!B1` is cut into the word `Z0`, then `日`, then `!`. The off-grid pass (`offGridReferences.ts`) sees `Z0` as a cell past the grid (row 0) not followed by `!`, and writes the run as `#NAME?`. A name whose ASCII head is on the grid (`A1é`) or not cell-shaped (`日本`, `TRUEé`) escapes only because no pass takes its head for a reference; other token passes (range chains, 3-D spans) cut it the same way.

## Rule

- A sheet name that may stand bare is one run of the reader's `UNQUOTED_SHEET_NAME` (letters of any script, digits, `_`, `.`, not opening with a digit or `.`). ADDRESS (`sheetNameQuoting.ts`) already takes its bare run from this pattern; the tokenizer now takes it from the same pattern, so there is one definition.
- The tokenizer reads such a run as one word when `!` follows it, or `:` and another such run and then `!` (the first sheet of a 3-D span). Every ASCII run it matches is the word it read before, so only names holding a non-ASCII letter or digit change.
- A bare name for which no sheet exists answers `#REF!`, as the recorded `missing_sheet_is_ref_error` (`=Sheet9!A1`) and the engine's `=日本!B1` already do.
- Names ADDRESS quotes (a whole cell reference, `R`, `C`, `R<n>K<n>`, TRUE, FALSE) keep today's reading: written bare, they reach the sheet of that name when one exists. Excel's answer for such a formula is not recorded; the choice is recorded on #680.

## Out of scope

Non-ASCII names bound by LET or LAMBDA (`=LET(é,2,é*3)`) answer `#NAME?`; the name readers outside the tokenizer are ASCII-only. Separate from sheet prefixes.

## Verification

- census2 old against new over the reference and cross-sheet goldens.
- Old against new over generated sheet names: each name's ADDRESS text, pasted into a formula, read back to its own sheet; also with no such sheet. Every changed answer explained.
- Permanent test: the generator and the round-trip property (ADDRESS's text for any generated name reads back to that sheet as a direct reference, alone, in a range, and in a 3-D span).
- Full engine suite and fixtures (the change is on the formula-reading path).
