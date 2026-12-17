# The .ods writer keeps a chain of whole rows or columns (#1808)

`=Sheet2!E6=3:8:2` came back from an .ods download as `=""`. The .ods writer printed every end of a range chain on its
own, and OpenFormula has no spelling for one whole row (`[.2]`), so it gave the formula up and the cell was kept as its
value. That value is an error, and a kept value that is an error was written as empty text, which opens as `=""`.

## Ground truth

Headless LibreOffice, converting an .xlsx holding the formula to .fods, splits a chain as Excel's grammar does:

| Excel | LibreOffice writes |
|---|---|
| `3:8:2` | `[.3:.8]:2` |
| `3:4:5:6` | `[.3:.4]:[.5:.6]` |
| `A:C:B` | `[.A:.C]:b` |
| `A1:3:4` | `[.A1]:[.3:.4]` |
| `3:A1` | `3:[.A1]` |
| `Data!3:8:2` | `[$Data.3:.8]:2` |

A whole column or row joins the next end of its kind into one reference. An end left over is written bare. The .ods
import already reads each of these back as the Excel text.

## Fix

- `src/vue/rangeChain.ts` (new, pure) holds the rule. `rangeChain` gives a chain's ends and links. `joinedLinks` says
  which links join their two ends into one reference: a whole column or row followed by another of the same kind,
  not set apart by a bracket (#1807), and not already joined to the end before it.
- The printer (`formulaPrinter.ts`) prints a range chain with each joined link written as one reference by the
  dialect. The Excel dialect writes no range as one reference, so Excel text does not change.
- The .ods dialect writes a whole row or column left over bare, as LibreOffice does (`2`, `$B`). One naming a sheet is
  still unwritable.
- `odsCells.ts`: a formula the .ods file cannot hold, kept as its value, is written as the error constant when that
  value is an error (`of:=#VALUE!`), as an error with no formula already is. It is still named in the export's
  report of formulas kept as values.
- `rangeSheets.ts` and the allowlist: `(Data!A:B):Data!C` was stored as `Data!A:B:Data!C`, where `B:Data!C` reads back
  as a 3-D span from sheet `B`. A range whose left side ends in a whole column naming no sheet and whose right end
  names a sheet is refused (written as its value), since Excel's stored text has no other spelling for it.

Left out: the parser's reading of `B:Data!C` as a 3-D span in a file from elsewhere.

## Tests

- `tests/vue/test_rangeChain.ts`: the rule both ways: rows, columns, cells, mixed kinds, chains of odd and even
  length, links set apart, ends that are not references, and a long chain.
- .ods writer, cell writer, allowlist and printer cases for the shapes above.
- Mutation check: invert each decision and see a test fail.
- The .ods round-trip property over seeds 0–2999, before and after.
