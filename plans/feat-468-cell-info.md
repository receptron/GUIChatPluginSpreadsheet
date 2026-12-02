# CELL and INFO (part of #468)

CELL and INFO answer `#NAME?` today. Each info_type answers what this workbook holds; a type Excel has that the workbook keeps nothing for is `#N/A`, and a type Excel does not have is `#VALUE!`.

## CELL

- The reference is read as FORMULATEXT and ISREF read theirs (an OFFSET, INDIRECT or chosen reference is the reference it names), and CELL answers about its upper-left cell. More than one area, or no reference, is `#VALUE!`. Left out, it is the formula's own cell. Excel's choice there is the cell last changed, which a workbook here does not have.
- `address`: `$B$2`, with the sheet's name before it when the cell is on another sheet. Excel also writes the workbook's name in brackets there; there is none here.
- `col`, `row`; `contents`: the cell's value, empty text for a blank one; `type`: `b` blank, `l` text, `v` anything else; `prefix`: `'` for text (left-aligned, Excel's default), "" otherwise; `filename`: "", as Excel answers for a workbook not yet saved.
- `format`, `color`, `parentheses` read the cell's number format (`f`), which reaches functions through a new `cellFormat` in the function context, as `cellFormula` does. The code for each format Microsoft lists is as listed; any other format gets the code of the listed one it is written like (decimals counted, `$` for C, `%` for P, `E+` for S, a thousands separator for `,`, and for dates whether the month is named and the day and year shown).
- `width`, `protect`: `#N/A`. No column widths or protection are kept.

## INFO

- `numfile`: the number of sheets. `recalc`: `Automatic`.
- `directory`, `origin`, `osversion`, `release`, `system`: `#N/A`.

## Pure parts

- `src/engine/cellFormatCode.ts`: a format code to CELL's code, colour and brackets.

## Tests (`tests/engine/test_cellInfo.ts`)

- Every row of Microsoft's format table.
- Each info_type over a number, text, a blank, an error, another sheet, a range, an INDIRECT and a chosen reference; the errors.

## README

The names join the Information list, with a paragraph on what each type answers.
