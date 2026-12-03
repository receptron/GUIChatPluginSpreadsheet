# fix: INDIRECT answers #REF! for text whose sheet part is not a sheet name (#524)

## Problem

INDIRECT takes everything before the last `!` of its text as the sheet. When that part is not a
sheet name Excel lets you write (`Jan:Feb!A1`, `A1:Jan!A2`, `Jan!A1 Jan!A2`, `!A1`), the text is
written into the formula as a reference the evaluator cannot read, and the cell answers `#ERROR!`,
which is not an Excel error. Text naming a sheet that does not exist (`Nope!A1`) already answers
`#REF!`.

Microsoft's INDIRECT page: "If ref_text is not a valid cell reference, INDIRECT returns the #REF!
error value."

## Rule

The sheet part of INDIRECT's text is one of: none; a quoted name (`'My Sheet'!`, `''` inside); a
name Excel lets you write without quotes (`UNQUOTED_SHEET_NAME`). Any other sheet part is `#REF!`.

## Where

- `src/engine/sheetReference.ts`: `isWrittenSheetPrefix(prefix)`, pure.
- `src/engine/referenceArithmetic.ts`: `indirectBounds` and `indirectWholeText` answer null
  (`#REF!`) for any other prefix.

## Left out

- References across several sheets through INDIRECT stay `#REF!` (#520 does not follow them).

## Verification

- `tests/engine/test_indirectSheetPrefix.ts`: `isWrittenSheetPrefix` both ways; the issue's texts;
  a generated check that INDIRECT over generated texts never answers `#ERROR!`, and answers what
  the reference written directly answers whenever the text is a reference.
- Main against the branch over the same generated texts: only texts with a sheet part that is no
  sheet name change, each to `#REF!`.
