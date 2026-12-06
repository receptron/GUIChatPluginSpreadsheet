# fix: FORECAST.ETS and FORECAST.ETS.CONFINT take an array or range of targets (#605, part 2)

## Problem

`=INDEX(FORECAST.ETS({13,14.5}, values, timeline, 0), 2)` answered `#VALUE!`; Excel answers the forecast at
14.5. The same for a range of targets and for FORECAST.ETS.CONFINT. Excel evaluates target_date element by
element and keeps the array's shape (formulon `at_each_target` in `forecast_ets_lazy.cpp`).

## Change

`src/engine/registry.ts`: FORECAST.ETS and FORECAST.ETS.CONFINT join `PARTLY_ELEMENTWISE` at argument 0, the
engine's existing per-element evaluation for one-value arguments (as VLOOKUP's lookup value). Each element runs
the scalar call, which reads its target before the series, so a target error wins over a failure of the rest of
the call, element by element, as in formulon. The fit is cached, so the series is fitted once.

FORECAST.ETS.CONFINT read its confidence before its target, so a bad target with a bad confidence answered the
confidence's #NUM! where formulon answers the target's error. It now reads the target first (`forecast-ets.ts`).

## Verification

- formulon oracle harness (pattern `FORECAST\.ETS`): the four array/range cases pass.
- Engine tests: each element equals the scalar call; COLUMNS/ROWS keep the shape; a range of targets; error order.
  They fail without the registry entry.
- Three recorded cases added to `tests/engine/fixtures/forecast-ets-excel.json`.
