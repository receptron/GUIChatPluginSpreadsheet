# Power analysis and sample size (#1403)

Before an A/B test or survey the question is how many observations are needed; afterwards, how much
power the test had. Two functions answer statsmodels' power calculations. Neither is an Excel or
Google Sheets name (checked against Microsoft's and Google's function lists); both were `#NAME?` on
main.

## Functions

- `POWER.TTEST(effect_size, [nobs], [alpha], [power], [ratio], [alternative])`: the two-sample
  t-test's power as `TTestIndPower().solve_power`. Exactly one of effect_size, nobs (group 1's n) and
  power is left out, and that one is answered. alpha 0.05, ratio (group 2's n over group 1's) 1 and
  alternative `"two-sided"` by default; `"larger"` and `"smaller"` are the one-sided tests.
- `POWER.PROPORTIONS(p1, p2, [nobs], [alpha], [power])`: the same for two proportions,
  `NormalIndPower().solve_power(proportion_effectsize(p1, p2), ...)`: Cohen's h = 2 asin √p1 −
  2 asin √p2, a two-sided z-test with equal groups. Exactly one of nobs and power is left out.

## Rules

- Power as statsmodels computes it: two-sided power includes the far tail. The t-test's is the
  noncentral t's mass past the critical values (ν = n₁ + n₂ − 2, δ = d √(n₁n₂/(n₁+n₂))); the
  proportions' the normal's.
- The noncentral t CDF is new to the engine (`noncentral-t-math.ts`): the Benton and Krishnamoorthy
  series of incomplete betas, summed outward from the Poisson mode, checked against scipy's nctdtr.
- n is searched from 2 per group up, as statsmodels' solver starts; when 2 per group already reaches
  the power, the answer is `#NUM!` (statsmodels answers nan). The effect size is searched from 0 out
  on the alternative's side (negative for `"smaller"`).
- statsmodels stops its root finder at an x tolerance of 1e-5; the engine bisects to neighbouring
  doubles, so a solved n or effect size can differ from statsmodels' within that tolerance, and the
  engine's reproduces the power to the last digits.
- Errors: not exactly one value left out `#VALUE!`; alpha or a given power outside (0, 1), ratio ≤ 0,
  nobs ≤ 0, n too small for any degrees of freedom, p outside [0, 1] `#NUM!`; solving n with no effect
  or an effect on the wrong side of a one-sided test, or solving for a power at or below alpha
  `#NUM!`; an unknown alternative `#VALUE!`; an error argument is the answer.

## Files

- `src/engine/functions/noncentral-t-math.ts` (pure): the noncentral t CDF.
- `src/engine/functions/power-analysis-math.ts` (pure): power of the t-test and of the normal test,
  Cohen's h.
- `src/engine/functions/power-solve-math.ts` (pure): solving for the value left out.
- `src/engine/functions/power-analysis.ts`: handlers and registration.
- `tests/tools/generate_power_reference.py` → `tests/engine/fixtures/power-reference.json`;
  `tests/tools/generate_noncentral_t_reference.py` → `tests/engine/fixtures/noncentral-t-reference.json`.
- `tests/engine/test_powerAnalysis.ts`, `tests/engine/test_noncentralT.ts`.
- README. The SYSTEM_PROMPT sentence goes to #1274.
