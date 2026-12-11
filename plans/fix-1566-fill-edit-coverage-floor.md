# fix: fill-edit differential's coverage floor fails for some seeds (#1566)

## Problem

"the fill op against the View's fill" in `tests/core/test_fillEdit.ts` ends with
`compared.cases > CASES / 2`. `FILL_EDIT_SEED=349098` fills exactly half the cases and fails, on main too.
The cell-for-cell comparison passes for that seed.

## Diagnosis

The fill code is not at fault: the floor is a statement about the generator. A case fills when its
selection spans a second row (fill down) or column (fill right). `randomRange` draws the span uniformly
below the edge, so the share that fills is about three in five, and over the generated cases half lies
a few standard deviations below the expected count: within reach of chance, so a small share of seeds
fail.

## Change

Keep the generator and the comparison. Move the floor to a third of the cases (a named constant with
its reason): far below what chance yields, yet failed by a generator whose selections stop filling,
and for most seeds by one that stops filling in one direction (a probabilistic floor, not a
guarantee per direction).

## Verification

- `FILL_EDIT_SEED=349098` passes.
- A sweep copies the generator verbatim and counts filled cases per seed over a wide range, old floor
  vs new; a mutated generator (fill-down selections never spanning a second row) shows the new floor
  fails it for most seeds.
- Full gate: format, lint, build, typecheck, test, test:engine, quality.
