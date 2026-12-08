# feat: what-if data tables for agents (#1091)

## Goal

`presentSpreadsheet` takes an optional `sensitivity` list. Each entry names output cells and one or two input cells with a list of values for each. The reply gives each output's value for each input value (one input), or for each pair of values (two inputs, a grid per output), as Excel's What-If Analysis > Data Table does. The workbook is not changed.

## Scope

- In: the tool request, as the issue's first suggested step.
- Out, for later: a cell-level `TABLE()` that writes the table into the sheet, and named scenarios. `=TABLE(...)` stays `#NAME?`.

## Design

- `src/core/whatIfValues.ts`: the shared step. `withValues` writes numbers into copies of the sheets (other sheets and rows shared); `valuesAfter` calculates each named cell's sheet once and reads the cells. Goal seek's own copy (`withValue`) moves here, so goal seek and data tables write values the same way.
- `src/core/sensitivityCells.ts`: the workbook side.
  - Input cells must hold a number or be blank, and differ from each other. Output cells must hold a formula and not be an input cell.
  - Values are finite numbers.
  - A pure `sensitivityTable` gives a structured result (one row per value or pair, the outputs' values); the text is written from it.
  - Bounds as named constants: requests per reply, outputs per request, values per input, and a time limit per request. Past the time limit, the values not calculated are counted in the reply.
- `askedRequests.ts`: `askedSensitivities` reads requests leniently, with a line for each malformed one.
- `plugin.ts`, `definition.ts`, `types.ts`, README: the argument. It runs only when given.

## Tests

- `tests/core/test_sensitivityCells.ts`:
  - one input with several outputs, two inputs as a grid, outputs on other sheets, errors and text as values;
  - Microsoft's data table example (a loan payment over interest rates, and over rates and terms) checked against the payment formula worked independently;
  - every refusal, the bounds and the time limit by an injected clock;
  - a generated property: over random models, each value equals the output calculated after writing that input value into the sheets and calculating the workbook afresh;
  - the reply through `presentSpreadsheet`, the workbook unchanged.
- `tests/core/test_askedRequests.ts`: malformed requests.
- Goal seek's tests run unchanged over the moved copy step.
