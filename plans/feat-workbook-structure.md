# feat: workbook structure in the reply (#1454)

Part of #1444.

## Problem

An agent handed an unfamiliar workbook asks `precedents` and `dependents` one cell at a time. Excel's
Spreadsheet Inquire answers the whole-workbook question (Windows enterprise only); Sheets has nothing.

## Request

`structure`: `true` (every sheet) or a list of sheet names, read by the same parser as `profile` and
`audit` (`askedSheets`). The workbook is not changed.

## Rule

Each non-blank stored cell of a sheet asked for falls in exactly one category, by the reader index
`dependents` walks (`formulaReaders`, the same index `dependentsOf` uses):

- input: a value (not a formula) some formula reads;
- calculation: a formula some other formula reads (a spill anchor counts as read when a cell of its
  spilled table is read);
- output: a formula no other formula reads;
- unused constant: a number, logical or error value no formula reads;
- label: text no formula reads.

Each category is written as rectangles (`cellBlocks`), capped, the rest counted. Inputs carry their
cell notes. Links between sheets: for each ordered pair, how many formulas on one sheet name the
other; the sheets in an order from inputs to outputs when the links allow one (a topological order,
ties by tab order), otherwise the sheets that read each other are named. Formula cells on a circular
reference (strongly connected cells of the formula graph, or a formula reading itself) are named.
Formulas calling INDIRECT or OFFSET are named: what they read is known only when calculated, so cells
only they read show as unused or outputs (as `precedents` names them rather than calculating them).

## Files

- `src/core/cellBlocks.ts` (pure): cells to rectangles.
- `src/core/sheetOrder.ts` (pure): links to an order, or the sheets left on a loop; cycles in a graph.
- `src/core/workbookStructure.ts`: the classification over a calculated workbook.
- `src/core/workbookStructureNote.ts`: the reply text, capped.
- `src/core/structureRequest.ts`: the request.
- `src/core/plugin.ts`, `src/core/definition.ts` (tool schema only, not SYSTEM_PROMPT), README.

## Verification

- Unit tests for each pure file, normal and abnormal inputs; property tests with printed seeds.
- Generated workbooks: the categories partition the non-blank cells; every output and unused constant
  has no dependents by `dependentsOf`; every input and calculation has some.
- The issue's hand-computed example.
- Old vs new reply over bundled samples and generated workbooks: identical when `structure` is not asked.
