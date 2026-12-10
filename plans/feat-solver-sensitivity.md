# feat: Solver sensitivity report (#1488)

Part of #1480.

## Goal

A `solve` entry may ask for `"sensitivity": true`. For a linear model without int or bin cells and a
goal of max or min, the reply then adds, after "Every constraint is met.", what Excel's Answer and
Sensitivity reports say about the optimum:

- each constraint row: binding or its slack, and its shadow price (the objective's change per unit
  the row's right side rises);
- each changing cell: its reduced cost (the objective's change per unit the cell is forced up from
  the bound it sits at).

Without the field the reply is byte-identical to main.

## Ground truth

scipy 1.18.1 `linprog(method="highs")`: `ineqlin.marginals`, `eqlin.marginals`, `lower.marginals`,
`ineqlin.residual`. `tests/tools/generate_solver_reference.py` records them for every continuous
linear case (plus new generated ones, own seed, so the existing cases do not change), turned into
Excel's sign convention (objective units: a max problem's binding `<=` row has a price of 0 or
more, a min problem's reduced cost is 0 or more). Prices are compared exactly where the optimum is
not degenerate (duals unique); elsewhere strong duality and complementary slackness are checked.

## Design

- `solver/simplex.ts`: the optimal result also carries each row's price and each column's reduced
  cost, read from the final tableau (slack, surplus or artificial column of each row; a row flipped
  to a non-negative right side has its price negated). Pivots and answers are unchanged.
- `solver/sensitivity.ts` (pure): the program's prices mapped back to the model's rows and
  variables, in the objective's own sense (min negates), a free variable read from its first column.
- `solveSensitivityText.ts` (pure): the sentence, from the rows, the sides the workbook calculated
  at the optimum, and the prices.
- Not given (with the reason, as Excel does): int/bin models, the goal "value", nonlinear models.

## Out of scope

Allowable increase and decrease (ranging); Excel's nonlinear (GRG) report of Lagrange multipliers.
Simple bounds written as constraints keep their own row and price rather than being folded into the
reduced cost as Excel's report shows them; the scipy reference states bounds the same way.

## Proof

- Old-vs-new differential: replies without the field byte-identical over the reference cases, the
  sheet tests and generated workbooks.
- Property test with a printed seed: strong duality (objective = prices · right sides + reduced
  costs · bounds) and sign conditions on generated programs.
