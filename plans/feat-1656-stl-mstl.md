# STL and MSTL (#1656)

Part of #1675. This reopens the STL part of #1444's "Not planned" row. STL is a fixed number of LOESS passes with no likelihood search, so it can be pinned tightly.

Ground truth: statsmodels 0.15.0, `tsa.seasonal.STL(...).fit()` (`_stl.pyx`) and `tsa.seasonal.MSTL(...).fit()` (`mstl.py`), with scipy 1.18.1 and numpy 2.5.2. DECOMPOSE is not touched.

## Functions

- `STL(values, period, [robust], [seasonal], [trend], [low_pass], [inner_iter], [outer_iter])`: `STL(values, period, seasonal, trend, low_pass, robust).fit(inner_iter, outer_iter)`.
  - The defaults are statsmodels':
    - `seasonal` 7;
    - `trend` the smallest odd integer ≥ 1.5·period / (1 − 1.5/seasonal);
    - `low_pass` the smallest odd integer > period;
    - `inner_iter` 2 if robust else 5;
    - `outer_iter` 15 if robust else 0.
  - The LOESS degrees are 1 and the jumps are 1, statsmodels' defaults; they are not arguments.
- `MSTL(values, periods, [windows], [iterate], [lmbda], [robust])`: `MSTL(values, periods, windows, lmbda, iterate, stl_kwargs={"robust": robust}).fit()`.
  - `windows` defaults to 11, 15, 19, … by sorted period. `iterate` defaults to 2 (1 with a single period).
  - `lmbda` is a number or `"auto"` (Box-Cox by maximum likelihood, as scipy's `boxcox`). It reuses `boxcox` and `boxcoxLambda` from the power-transform code.
  - statsmodels sorts the periods (with their windows) and drops any period ≥ n/2. The engine does the same, and with every period dropped it answers #NUM!.
  - statsmodels reads `lmbda` with `elif self.lmbda:`, so a lambda of 0 applies no transform. The engine keeps that.
- **Output:** a header row, then a row per point.
  - STL: `trend`, `seasonal`, `resid`, `weights`.
  - MSTL: `trend`, one `seasonal_<period>` column per kept period in ascending order, `resid`, `weights` (the last STL pass's robust weights).
  - A series in a row spills transposed, as DECOMPOSE does.

## Rules

- **Reading:** read as DECOMPOSE reads, with `seriesArg` from time-series.ts. A blank point or text that is not a number is #VALUE!, and an error cell is that error.
- **Errors**, #NUM! for each of:
  - a period that is not a whole number ≥ 2;
  - a series shorter than two periods (STL);
  - `seasonal`, `trend` or `low_pass` that is even or below 3 (statsmodels raises for these);
  - `trend` or `low_pass` not above the period;
  - `inner_iter` below 1 or `outer_iter` below 0, or either not a whole number;
  - an MSTL `windows` list of another length than `periods`;
  - an MSTL `iterate` below 1;
  - a Box-Cox `lmbda` over a value ≤ 0.
- **Size:** a series past ARIMA's point limit is #NUM! (reusing `enoughPoints`).
- **The port** (`stl-math.ts`) follows `_stl.pyx` step by step: `_est`, `_ess` (jump 1), `_ss`, `_fts`/`_ma`, `_rwts` (the median from two order statistics), `_onestp` and `fit`'s outer loop. Each step returns fresh arrays rather than sharing statsmodels' work rows; statsmodels' sharing never reads a row it is writing, so the answers are the same.
- **MSTL** (`mstl-math.ts`) follows `fit`: the Box-Cox transform, then `iterate` passes in which each period's STL runs on the series with the other seasons removed.

## Ground truth and tests

- `tests/tools/generate_stl_reference.py` writes `tests/engine/fixtures/stl-reference.json`. It covers:
  - STL over periods from 2 up, robust and not, given `seasonal`/`trend`/`low_pass`/iterations, series exactly two periods long, and series with outliers;
  - MSTL with one and several periods, a period dropped for being ≥ n/2, given windows, `iterate`, and a numeric and `"auto"` lambda.
- Every component is pinned at 1e-9 (relative to max(1, |value|)), as the issue asks.
- Argument rules are tested both ways. Generated properties print their seed and rerun via `STL_SEED`:
  - the parts add back to the series;
  - the weights lie in [0, 1], and are all 1 when not robust;
  - a pure seasonal pattern with a constant has no residual worth speaking of;
  - MSTL with one period equals STL with the same window.
- README (Supported Functions list plus prose) and registration in `src/engine/functions/index.ts`. The names stay out of the documented-functions guard lists. SYSTEM_PROMPT is frozen; its sentence goes on #1274.
