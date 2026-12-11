# feat: PERMUTATION.TEST with any statistic (#1492)

Part of #1480. `=PERMUTATION.TEST(A1:A8,B1:B8)` answered `#NAME?`; BOOTSTRAP.CI gives an interval, but there
was no randomization p value for a LAMBDA statistic.

## Ground truth

scipy 1.18.1 `scipy.stats.permutation_test((x, y), statistic, permutation_type="independent")`:
- exact when the splits number at most `n_resamples` (every `itertools.combinations` split, the chosen indices
  in order for the first group and the rest in order for the second), p = count / splits;
- otherwise random splits, p = (count + 1) / (resamples + 1);
- `less` counts null ≤ observed + γ, `greater` null ≥ observed − γ, two-sided twice the smaller, clipped to 1;
  γ = 100·eps·|observed|;
- each sample needs two observations.

## Design

`PERMUTATION.TEST(range1, range2, [statistic], [alternative], [resamples], [seed])` spills
`statistic`/`pvalue` as KS.1SAMP does. The statistic is a two-parameter LAMBDA (`pairAggregatorFor`, as
ROLLING2), the difference of means when left out. resamples defaults to scipy's 9999 and is capped at 50000 as
BOOTSTRAP.CI's; the random splits are Fisher-Yates shuffles from the same seeded stream BOOTSTRAP.CI uses.
The rules live in `permutation-math.ts` (pure).

Left out: scipy's `pairings` and `samples` permutation types, and more than two samples.

## Proof

`tests/tools/generate_permutation_reference.py` writes exact cases (2 to 9 values a side) for three
statistics and all alternatives, matched bit for bit through the rules and, for the smaller ones, through the
sheet; random cases (15 to 40 values) are compared within a few standard errors of scipy's p over many
splits. Arguments are covered both ways, and a seeded property checks random splits keep the pooled data.
