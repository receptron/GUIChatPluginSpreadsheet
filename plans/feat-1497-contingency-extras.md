# feat: contingency extras — G-test, residuals, ANOVA2 effect sizes (#1497)

Part of #1480.

## Goal

1. `CHISQ.CONTINGENCY(observed, [correction], [lambda_], [residuals])`:
   - lambda_ is scipy 1.18.1's `chi2_contingency(..., lambda_=)` power divergence: "pearson" (default),
     "log-likelihood" (G-test), "freeman-tukey", "mod-log-likelihood", "neyman", "cressie-read".
   - residuals TRUE appends statsmodels 0.15.0 `Table(observed, shift_zeros=False)` resid_pearson and
     standardized_resids (adjusted residuals) under their labels, after expected_freq.
2. `ANOVA2(table, [rows_per_sample], [effect_sizes])`: effect_sizes TRUE adds a "partial eta squared"
   column, SS_effect / (SS_effect + SS_error), from the same sums as anova_lm.

## Backward compatibility

Both new arguments are optional and default to today's output. The Pearson term is the same
expression the statistic used before, summed in the same order. An old-vs-new harness over generated
tables and calls (old code copied verbatim) must show identical spills.

## Design

- `power-divergence-math.ts`: the per-cell term for each λ, as scipy writes power_divergence (λ = 1, 0, −1
  written out; xlogy semantics for zero counts).
- `contingency-math.ts`: `chiSquareContingency(observed, correction, term = Pearson)`. An infinite statistic
  is `#NUM!` (as before); NaN, possible only for a zero count under a negative λ, is `#DIV/0!`.
  `contingencySummary` takes extra rows, padded like the rest.
- `contingency-residuals-math.ts`: the two residual tables.
- `anova-math.ts`: `twoFactorTable(table, perSample, effectSizes = false)`.

## Verification

- `tests/tools/generate_contingency_extras_reference.py` (uv, scipy 1.18.1, statsmodels 0.15.0, seeded)
  writes `tests/engine/fixtures/contingency-extras-reference.json`. `tests/engine/test_contingencyExtras.ts`
  compares within 1e-9.
- Seeded properties (`CONTINGENCY_EXTRAS_SEED`): Σ resid_pearson² = Pearson's statistic; adjusted residuals
  are at least Pearson's in size, with the same sign; every λ comes close to Pearson's for nearly independent tables.
