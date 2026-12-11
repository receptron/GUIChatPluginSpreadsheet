# PADJUST: the remaining multipletests methods (#1606)

PADJUST adjusts p-values by Holm, Bonferroni and Benjamini-Hochberg. statsmodels 0.15.0's
`multipletests` has six more that a sheet reaches for: Šidák, Holm-Šidák, Simes-Hochberg, Hommel,
Benjamini-Yekutieli and the two-stage Benjamini-Hochberg.

- `src/engine/functions/padjust-math.ts` (pure): one sorted-order rule per method, in statsmodels'
  arithmetic (`-expm1(n·log1p(-p))` for Šidák, the harmonic sum for BY, Hommel's closed loop, the
  two-stage count of first-stage rejections at alpha), each capped at 1. The method names are
  statsmodels' full names (`"sidak"`, `"holm-sidak"`, `"simes-hochberg"`, `"hommel"`, `"fdr_by"`,
  `"fdr_tsbh"`), plus `"by"` beside the existing `"bh"` and R's `"hochberg"`.
- `src/engine/functions/padjust.ts`: a third argument, alpha (0.05 by default, as statsmodels), which
  only the two-stage method reads, because its adjusted values are specific to alpha. Outside (0, 1)
  it is `#NUM!`, text `#VALUE!`.

Tests: `tests/tools/generate_padjust_reference.py` writes cases for every method (and alphas for the
two-stage one) from `multipletests`; `tests/engine/test_padjust.ts` compares at a relative 1e-12, keeps
the argument rules both ways, and checks generated p-values against properties each method holds
(within [p, 1], order kept, Bonferroni ≥ Šidák, Holm ≥ Holm-Šidák ≥ … ≥ Hommel, BY ≥ BH ≥ two-stage).

The `SYSTEM_PROMPT` sentence is posted on #1274 instead (frozen).
