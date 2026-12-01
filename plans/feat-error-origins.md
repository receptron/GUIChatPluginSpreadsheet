# feat: name the cells errors start from (#392)

## Goal

`presentSpreadsheet`'s reply names the formula cells an error starts from, each with how many other erroring cells take their error from it, instead of the first few erroring cells in reading order.

## Design

- `src/core/errorOrigins.ts`, pure:
  - `referencedAreas(formula, ownSheet)`: the rectangles a formula's text names. Whole columns and rows go through `boundWholeReferences` with the sheet's largest size, then each `A1`/`A1:B2` with an optional sheet prefix, outside string literals.
  - `errorOrigins(cells)`: given every calculated cell holding an error (sheet, place, code, formula or null), each formula cell's origin. A cell's next step is the first formula cell inside its areas holding the same code, in the order the formula names them (an operator answers its left operand's error first). Walk until a cell has no such step, or the next step is already on the walk (a cycle). Results are remembered, so each cell is walked once.
  - The origins are ordered by how many cells they cause, then in the order the cells were given (`calculationErrors` gives them sheet by sheet in reading order).
- `calculationErrors.ts`: collects the erroring formula cells as before, keeps `count` and `samples`, and adds `origins`. `calculationErrorsNote` keeps today's text when no origin causes another cell's error; otherwise it names the origins first.

## Left out

- References built while calculating (`INDIRECT`, `OFFSET`): not followed.
- A spilled error is not a formula cell: it is neither counted (as on main) nor followed, so a cell reading it is its own origin.
- A different error code in a referenced cell is not followed (the code changed there, so that cell is where this error starts).

## Tests

- `tests/core/test_errorOrigins.ts`: chains, fan-in, other sheets, ranges and whole columns, cycles, a different code, string literals, dead ends; generated chains whose origin is known.
- Differential run against main's `calculationErrorsNote` over generated workbooks with no shared origins: identical text.
