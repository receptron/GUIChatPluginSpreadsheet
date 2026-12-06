# fix: a blank cell given as an argument (#755, part of #680)

## Goal

A reference to one empty cell, given as a whole argument, is read as Excel's recorded answers read it where that differs from the literal `0` or `""`:

- MODE, MODE.SNGL, MODE.MULT: `#VALUE!`, as an argument written empty already is for these three.
- COVAR, COVARIANCE.P, COVARIANCE.S: `#VALUE!`.
- ARRAYTOTEXT: `#VALUE!` (the literal `""` stays `""` / `{""}`).
- VALUETOTEXT: `""` in both formats (strict writes a blank as nothing).
- LINEST, LOGEST, TREND, GROWTH: known_x of a shape that fits no reading of known_y is `#REF!` before its cells are read, so a blank, a text or an error cell there of the wrong shape is `#REF!`.

## Approach

- One pure file decides which functions read a lone blank reference as `#VALUE!` (`blankReferenceArgument.ts`), and finds the first such argument in a call. The MODE and COVAR handlers and ARRAYTOTEXT ask it; an argument before the blank one still answers its own error first, in argument order.
- VALUETOTEXT reads a lone blank reference as nothing to write.
- `regressionData` checks known_x's shape before converting its cells.
- Aggregates that skip a blank reference (MEDIAN, STDEV, AVERAGE, …) are unchanged; their recorded answers already match.

Left to other rows (Excel's blank answer equals its literal answer there): bond settlement 0 (#748), PRICEMAT/YIELDMAT issue after settlement, PERMUTATIONA(0,k) (#752), distribution limits (#749), TEXTSPLIT/TEXTBEFORE/TEXTAFTER of empty text, TEXT with an empty format, ARRAYTOTEXT of a range holding blanks.

## Verification

- Census over every golden before and after: the cases newly matching, and none that matched before failing.
- Old-vs-new differential over generated calls of the touched functions, each argument position a blank reference, a literal `0`/`""`, a number, text or an error cell; every changed answer explained by the rule above. The generator and the property stay as a permanent test.
