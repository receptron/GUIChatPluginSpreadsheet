# feat: Monte Carlo simulation in the reply (#1445)

Part of #1444.

## Problem

Data tables, scenarios and tornado move inputs one at a time to fixed values. Nothing answers "how likely is
this result to fall below X?". On main, `src/core` has no request that draws inputs from distributions.

## Request

`simulate`: at most `SIMULATE_REQUESTS` of

```json
{ "cells": ["Model!B5"], "inputs": [{ "cell": "Inputs!B1", "distribution": "normal", "mean": 1000, "sd": 100 }],
  "trials": 10000, "seed": 42, "percentiles": [5, 50, 95], "below": [2000], "above": [5000] }
```

Distributions: `normal(mean, sd)`, `uniform(low, high)`, `triangular(low, mode, high)`, `lognormal(mean, sigma)`
of the underlying normal, `discrete(values, probabilities)`.

## Ground truth

numpy's legacy `RandomState(seed)` (numpy 2.5.2) and `scipy.stats.spearmanr` (scipy 1.18.1), from the committed
script `tests/tools/generate_simulation_reference.py` run with `uv run`.

- Draw order as the issue states: one stream; for each input in the order given, all `trials` draws of it
  (`normal`, `triangular`, `uniform`, `lognormal`, `choice(values, n, p=probabilities)`); trial i uses draw i of each.
- The stream reuses `mt19937.ts` (SAMPLE's). Doubles are numpy's 53-bit `next_double`; normal draws are the
  legacy polar method with its cached second value, carried across inputs as numpy carries it.
- Summary: mean and sample sd (ddof 1) with numpy's pairwise summation; percentiles by numpy's default
  `linear` method (its `_lerp`); share strictly below / above each threshold; Spearman as scipy (average ranks,
  Pearson of the ranks).

## Decisions

- **Recalculation**: each trial writes every input's draw into a copy with `valuesAfter` (tornado's path) and
  reads the result cells. The workbook is not changed.
- **Bounds, counted not timed**: at most `SIMULATION_LIMITS.trials` asked; the trials run are further cut so that
  trials × cells each trial's copy holds (inputs written) stays within `SIMULATION_LIMITS.cellCalculations`. All asked draws are still
  taken, so the trials that ran are numpy's first trials of the full-size run. The reply says how many ran.
- **Default seed** is fixed and stated in the reply, so the same request gives the same answer; another seed is
  the way to check stability.
- **Refused**: an input holding a formula or text (as tornado and goal seek refuse it), the result as an input,
  an input given twice, a result cell without a formula, sd or sigma below 0, low above high, mode outside
  [low, high], probabilities negative, of another length than the values, or whose sum is further from 1 than
  numpy's tolerance (`sqrt(eps)`, Kahan sum).
- **Constants**: sd 0, sigma 0 and low = high give a constant input; their draws are still taken so the inputs
  after them keep numpy's stream (numpy refuses triangular with low = high; here it is a constant).
- **Errors in trials**: a result that is not a finite number in a trial is counted by its value and left out of
  that result's statistics.
- **Spearman**: inputs listed strongest |rho| first, ties in the order given; a constant input or result has no
  correlation and is listed last as such.
- **Reply bounds**: at most `SIMULATION_LIMITS.cells` results, `inputs` inputs, `percentiles` percentiles and
  `thresholds` thresholds each way; numbers shown to 15 significant digits as tornado shows them.
- `SYSTEM_PROMPT` is frozen (#1274): the sentence goes there as a comment.

## Files

- `src/core/simulationDraws.ts` — the legacy stream and the five distributions (pure).
- `src/core/simulationStats.ts` — pairwise sum, mean, sd, percentile, shares, ranks, Spearman (pure).
- `src/core/askedSimulations.ts` — reading the request, one line for each part that cannot be read (pure).
- `src/core/simulationCells.ts` — running a simulation on a copy and the reply text.
- Wiring: `plugin.ts`, `types.ts`, the tool schema in `definition.ts`, README.

## Verification

- Draws against numpy for generated seeds, sizes, parameters and input orders (odd sizes, so the cached
  normal crosses inputs); summaries against numpy / scipy on the same trials; the issue's example end to end.
- Generated linear models: the sample mean within a few standard errors of the analytic mean (printed seed).
- Request parsing both ways: every field malformed, empty, wrong type, boundary.
