# feat: formula audit, round 2 (#1489)

Part of #1480.

## Source

Microsoft's "Detect formula errors in Excel"
(https://support.microsoft.com/en-us/office/detect-errors-in-formulas-3a8acca5-1d61-4702-80e0-99a36a2822c1)
lists Excel's error-checking rules under File > Options > Formulas. The VBA `XlErrorChecks`
enumeration (https://learn.microsoft.com/en-us/office/vba/api/excel.xlerrorchecks) and the
`ErrorCheckingOptions` object name the same rules. Neither page lists a rule called "Misleading
number formats", and no Microsoft page found does. That rule is left out: it cannot be defined
from an authoritative source. Excel's volatile functions are listed in "Excel Recalculation"
(https://learn.microsoft.com/en-us/office/client-developer/excel/excel-recalculation).

## Rules added to the asked-for `audit` (the always-on note is unchanged)

1. Unlocked cells containing formulas (`xlUnlockedFormulaCells`): on a protected sheet, a formula
   cell inside the sheet's `unlocked` ranges.
2. Inconsistent calculated column formula in tables (`xlInconsistentListFormula`): in a table's data
   rows, a column whose formulas share one R1C1 form in more than half its rows (two at least) is a
   calculated column. Any other non-blank cell in it is an exception: a formula of another form, or
   a typed value.
3. Cells containing years represented as 2 digits (`xlTextDate`): a cell kept as text (Text format)
   whose text the engine reads as a date, written with a two-digit year.
4. Volatile calls (review list, not an Excel error rule): the page lists NOW, TODAY, RANDBETWEEN,
   OFFSET, INDIRECT, and CELL and INFO by their arguments; RAND and RANDARRAY are added (they draw
   anew at every recalculation). SUMIF, volatile only for arguments the page does not name, is left out.
5. Constants inside a consistent pattern (review list): a run of three or more formulas along a
   column or row sharing one R1C1 form that holds a numeric literal as an operand of + - * /. The
   reply names the run and the constant, so it can be moved to an input cell. Function arguments
   such as ROUND's digits are not operands, so they are left out.

A cell an earlier rule names is not named again, as Excel shows one indicator.

## Order

Excel shows one indicator per cell. The existing rules keep their order, so their findings are
unchanged. A calculated-column exception or an unlocked formula cell that an earlier rule already
names is not named again.

## Byte-identity

Replies without `audit` are byte-identical (the always-on note is untouched). An asked-for audit
of a workbook with none of the new findings is byte-identical too: the new findings are appended
to the sheet's list after the existing ones, only when there are some.
