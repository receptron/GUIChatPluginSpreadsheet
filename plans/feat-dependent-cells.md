# feat: name the cells that read a cell (#420)

## Goal

`presentSpreadsheet` takes an optional `dependents` list of cells. For each one, the reply names the formula cells that read it, directly and through other formula cells, each with its value and formula. It is the counterpart to `explain` (#417): before changing an input, an agent learns which results the change moves.

## Design

- `src/core/workbookCells.ts`: the workbook calculation and cell lookup `explain` used, moved out unchanged so both features share them.
- `src/core/dependentCells.ts`:
  - It reads every formula cell's references from its text, with `referencedAreas` (#393), and indexes them once: single cells by place, ranges in a list.
  - It walks outward level by level from the asked cell. Each new cell is noted with the cell it was reached through, and each level is in reading order.
  - Sheet names are matched as written, as the engine matches them.
- Bounds, as named constants: cells asked about, cells listed per cell, and cells traced before the walk stops and says so.
- `plugin.ts`, `definition.ts`, `types.ts`: the `dependents` argument. The walk runs only when it is given.

## Tests

`tests/core/test_dependentCells.ts`:
- direct and transitive dependents, ranges, whole columns and rows, other sheets with quoted names, lowercase references, references inside text, cycles, wrongly named cells, every bound, and the reply with `explain` beside it;
- a generated check against an independent walk over the formulas' text.

A differential run of the first walk (every formula scanned per level) against the indexed one, over generated workbooks, compared whole replies before the first walk was removed.
