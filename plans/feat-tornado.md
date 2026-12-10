# feat: tornado sensitivity — rank every input of a result by how far it moves it (#1405)

Part of #1397.

## Problem

`sensitivity` (data tables, #1160 / #1374) answers one or two chosen inputs; `goalSeek`, `scenarioSummary` and
`solve` answer other questions. An agent asked "what drives this result?" has nothing that ranks every input.

## Reference

A tornado diagram, as decision analysis builds one: each uncertain input is moved to a low and a high value in
turn while every other input is held at its base value, the output is read at both ends, and the inputs are
listed by the distance between the two outputs (the swing), the largest at the top.

- Eschenbach, T. G., "Technical note: constructing tornado diagrams with spreadsheets", *The Engineering
  Economist* (2006).
- "Tornado diagram", Wikipedia: low, base and high values per variable; "all other variables are held at
  baseline values"; bars ordered "so that the largest bar appears at the top of the chart".

## Request

`tornado`: at most `TORNADO_REQUESTS` of `{ "cell": "Model!B4", "change": 0.1, "inputs": [{ "cell", "low", "high" }] }`.

## Decisions

- **Which inputs**: the leaf cells the result rests on, found by the walk of `precedents` (#1402): cells read
  alone and the cells of ranges read whole, each once, in the order found. Only cells holding a number are
  moved; cells holding text, a logical or nothing are counted, not moved.
- **Ends**: value × (1 − d) and × (1 + d), written `v − v·d` and `v + v·d` so round values keep round ends;
  `d` defaults to 10% (the issue), and must be above 0 and at most 1. An input given in `inputs` takes its own
  low and high instead; a given cell not found by the walk (one INDIRECT or OFFSET picks) is moved too, and
  it must hold a number or be blank, as goal seek's changing cell must.
- **Inputs at 0**: a relative change does not move them, so they are named, with the advice to give them a
  low and high.
- **Swing**: |output at high − output at low|, the distance between the two ends (a non-monotone input whose
  extreme lies between them is not searched: a tornado is one-at-a-time at the two ends by definition). A run
  where either output is not a finite number has no swing and is listed after the ranked ones.
- **Order**: largest swing first; equal swings keep the order the walk found the inputs, a given input in its place there and given cells the walk did not find after them; a cell given twice takes its first low and high.
- **Recalculation**: each end is written into a copy of the workbook and calculated with `valuesAfter`, the
  step data tables and goal seek already take, so a row equals what a two-value data table over that input
  answers. The workbook is not changed.
- **Bounds**: at most `TORNADO_LIMITS.inputs` inputs moved, within `TORNADO_LIMITS.timeMs` (as a data table),
  `TORNADO_LIMITS.listed` rows listed; the rest counted.
- **Shown numbers**: to 15 significant digits, as Excel shows them; the ranking uses the full values.
- The result cell must hold a formula and be a number now.

## Verification

- Pure rules (`tornadoRanking.ts`, `askedTornado.ts`) tested both ways.
- The issue's example exactly; refusals; limits; through `executeSpreadsheet`.
- Generated linear models (printed seed): each swing equals 2·d·|coefficient·value| within rounding of the
  results' size, and rows are ranked. Generated nonlinear models: each row equals a two-value `sensitivity`
  data table over that input.
