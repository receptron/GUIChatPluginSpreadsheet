# fix: a blank cell on another sheet does not compare equal to "" (#1132)

Part of #680.

## What happens

`=W!D4=""` answers FALSE where W!D4 is blank; Excel answers TRUE. On the formula's own sheet `=D4=""` is TRUE.

## Root cause (confirmed)

The blank-side rule itself (`blankOperands.ts`: a blank compares as 0, FALSE or "" beside the other side) is
already one pure function. It is never reached for a cross-sheet reference: `splitTopLevelComparisons`
(`textComparison.ts`) counts `!` as a comparison character (to reject JavaScript's `!=`), so the sheet
separator of `W!D4` forms a run `!` that is not an Excel operator, and the whole comparison is
reported as "not a comparison". The formula then falls through to the arithmetic path, where the blank
has been read as 0, and `0=""` is FALSE.

## Scope (widen)

Every place a value read through a sheet-qualified reference meets a comparison:

- a lone cross-sheet reference compared with "", 0, FALSE, text (both sides, `<>`, orderings, chains)
- comparisons inside IF / AND / NOT, and in arrays (`SUM((W!A1:B2="")*1)`)
- function results that answer a blank (INDIRECT / OFFSET / INDEX / CHOOSE / IFERROR) beside a
  cross-sheet reference or a quoted sheet name (`'My Sheet'!A1`)
- arithmetic (blank as 0), concatenation (blank as ""), ISBLANK, COUNTBLANK, 3D references, LET: checked;
  they already agree with the own-sheet answer
- left out (not about sheets, same answer on either sheet): `D4&D4=""` reads the second blank as 0
  where a comparison operator follows it (`concatOperand.ts`); a one-sheet span `W:W!D4` is #REF!

## Fix

Make "which `!` is a comparison character" a rule of its own: only a `!` that starts `!=` is one;
the `!` of a sheet reference (or an error literal) is not. Route the splitter through it.

## Tests

- the rule, both directions (sheet separators, quoted sheet names, 3D refs, `!=`, error literals,
  empty / malformed input)
- a generated property: a formula over references answers the same whether its references are
  written on its own sheet or qualified with another sheet's name (seed printed)
- recorded Excel goldens: census before / after, none newly failing
