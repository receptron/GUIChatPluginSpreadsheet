# ROLLING's empty duration window and EWM's adjust=FALSE gap, as pandas 3.1.2 answers them (#1710)

Part of #1675. Ground truth: pandas 3.1.2. Both cases were left out of #1648's fixture
(`tests/tools/generate_series_by_groups_reference.py`); the decision is to follow pandas 3.1.2.

## Confirmed against pandas 3.1.2 before any change

1. **Empty duration window, min_periods 0.** `Series.rolling("2D", closed="left" | "neither", min_periods=0)`
   over a point whose window holds no other point: `sum` and `count` (and `nunique`, `apply(len)`) answer 0;
   `mean`, `max`, `min`, `median`, `std`, `var`, `skew`, `kurt`, `sem`, `first`, `last` answer NaN. pandas 3.0.5
   answers the same. The engine gives the function one blank cell, so SUM and COUNT agree but MAX and MIN
   answer 0, AVERAGE and STDEV `#DIV/0!`, MEDIAN `#NUM!`, where pandas has NaN (`#N/A`).
2. **EWM adjust=FALSE across a gap at com 1** (alpha 0.5, span 3, com 1, halflife 1). pandas 3.0.5's `ewm`
   kernel (`pandas/_libs/window/aggregations.pyx`) set the new weight to `1 - old_wt` when
   `not adjust and com == 1`; 3.1.2 does so only with `times` (`use_deltas and not adjust`, GH#54328), and
   its whatsnew (v3.1.2) lists it as a fixed regression: "`ewm` with `adjust=False` and `ignore_na=False`
   returning incorrect results for data containing NaN when `com=1` ... (GH 31178)". So without times the
   new weight is alpha at every com. `ewmcov` (std, var) is the same in both versions. Without a gap the two
   rules agree (`1 - old_wt` is alpha when no point was missed). EWM takes no times, so the special case goes.

## Change

- `ewm-math.ts`: drop the com-1 special case (`freshFromAged`); the new weight is alpha without adjust.
- Empty duration window: a pure rule in its own file says how an empty window is answered for the function
  argument: SUM, COUNT and COUNTA answer 0, as pandas' sum and count do (COUNTA over one blank cell answered 1); a LAMBDA
  is still called on one blank cell (pandas' `apply` calls its function on the empty window, and the engine
  has no empty range); any other named function is `#N/A`, pandas' NaN. ROLLING's duration path uses it.
- RESAMPLE gives an empty period one blank cell too, and pandas answers NaN there as well; it is out of
  scope here (only the two named shapes may change) and noted for a follow-up.

## Proof

Old-vs-new over generated calls (EWM, EMA, ROLLING count and duration windows, EXPANDING, RESAMPLE, and the
other series functions): every difference must be one of the two shapes, checked by a classifier that
recognises them, and the shapes must actually occur among the generated calls.

## Tests

- The #1648 generator includes both cases again (min_periods 0 duration windows, EWM adjust=FALSE with gaps).
- The EWM and duration-ROLLING reference generators move to pandas 3.1.2 and are regenerated; their tests
  compare empty windows against pandas directly.
- Unit tests in both directions for the empty-window rule and for the EWM weighting, gaps and no gaps.
