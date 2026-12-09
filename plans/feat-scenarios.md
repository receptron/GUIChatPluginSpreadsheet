# Named scenarios and their summary, as Excel's Scenario Manager (#1091)

Part of #1114. The last step of #1091, after the `sensitivity` request (#1160) and data tables in cells (#1269).

## Goal

An agent asks for a Scenario Summary, as Excel's What-If Analysis > Scenario Manager writes one: chosen result cells
with the workbook as it is, then with each named scenario's input values written in. The scenarios come with the
request, or from the sheet, which keeps them as Excel keeps them per sheet. The workbook is never changed by a summary.

## Scope

- A request `scenarioSummary: [{ "sheet": "Model", "cells": ["Model!B5"], "scenarios": { "Best case": { "B2": 0.04 } } }]`.
  `scenarios` (name → {cell: value}) is optional; without it the sheet's own `scenarios` are summarised. Scenarios given
  are read as a sheet's are and the summary is refused whole when one cannot be read.
- The reply, as Excel's report: a "Current values" line with the changing cells and the result cells as they stand,
  then a line per scenario with its name, comment, values and the results. Result cells may be on any sheet. Bounded
  per reply, per summary and by time, as the other what-if requests are.
- Inputs are numbers, text or logicals. `valuesAfter` (shared with goal seek and `sensitivity`) widens from a number to
  any stored value; goal seek and `sensitivity` keep refusing non-numbers at their own request readers.

## Storage decision: stored (small and clean)

- A sheet's optional `scenarios`: `[{ "name": "Best case", "values": { "B2": 0.04 }, "comment": "…" }]`, in its own
  optional field and its own files. Changing cells are cells on that sheet; names unique on the sheet, case ignored;
  Excel's bound of 32 changing cells; scenarios per sheet bounded.
- An entry that cannot be read is left out and named in the reply; the rest are kept.
- Inserting or deleting rows and columns moves the changing cells; a deleted cell's value is dropped.
- Excel download writes the worksheet's `<scenarios>` element; opening an .xlsx reads it back.

## Out of scope

- Showing a scenario (Excel's Show button): the agent writes the values into `data` itself.
- The View does not list scenarios (Excel shows them only in its dialog); merging scenarios between sheets; the
  PivotTable report form; text and logical inputs for `sensitivity` and goal seek.

## Design

- `src/core/scenarios.ts` (pure): read and validate; `scenarioSchema.ts`: the sheet field's schema.
- `src/core/scenarioSummary.ts`: the summary, through `valuesAfter` and `answeredRequests` in `whatIfValues.ts`.
- `src/core/askedRequests.ts`: `askedScenarioSummaries`, turning `scenarios` by name into a sheet's list.
- `src/core/scenarioProblems.ts`, `scenarioShift.ts` (wired in `axisEdit.ts`).
- `src/vue/xlsxScenarios.ts` and `src/core/xlsxScenarioImport.ts`: the worksheet element both ways.

## Tests

- Microsoft's worked example ("Switch between various sets of values by using scenarios"): Gross Profit `=B2-B3`,
  Worst Case and Best Case, given with the request and kept on the sheet.
- Reading: every malformed entry, the bounds, `$` and case of cell names; the request reader.
- Summary: a loan payment worked by hand; text and logical values; result cells on another sheet; the workbook
  unchanged; each refusal; the time limit; the request bound.
- Property (seeded, seed printed): over generated models, each scenario's results, kept on the sheet and given with the
  request, equal the outputs calculated after writing its values into the stored workbook.
- Shift, the tool reply, and the xlsx element both ways including a download opened again.
