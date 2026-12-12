# MIXEDLM and MIXEDLM.RANDOM (#1603)

Part of #1583. Ground truth: statsmodels 0.15.0, `MixedLM(y, add_constant(X), groups, exog_re=Z).fit(reml=...)`.

## The earlier decline (#1444) and how this answers it

#1444 declined mixed models as "heavy iterative fits". The fit cannot be matched to many digits, because statsmodels stops at its optimiser's gradient tolerance, where the likelihood is flat. The tests therefore do not compare iterates. They pin what is unique:

- **The objective at the optimum.** The engine's (restricted) log-likelihood must be at least statsmodels' value at statsmodels' Ψ, and no more than a small gap above statsmodels' reported value.
  - statsmodels' value is recomputed from each group's V directly (`llf_direct`), because statsmodels goes through log|Ψ|, which loses digits when Ψ is nearly singular.
- **The parameters to a stated tolerance.** The fixed effects, their standard errors, the variance components, their standard errors, the scale and the predicted random effects are each compared at that tolerance.
- **The curvature is exact.** The Hessian over (β, Ψ) is statsmodels' analytic `MixedLM.hessian`, derived term for term. A numpy prototype agreed with it to rounding. So the standard errors differ from statsmodels' only by the optimum's difference.

## Functions

- `MIXEDLM(known_y, known_x, groups, [random_x], [reml], [has_header])`:
  - The model: y on a constant and the x columns, with a random intercept per group, plus random slopes on the random_x columns. REML by default; `reml` FALSE fits by maximum likelihood.
  - Output: statsmodels' summary layout.
    - The fixed effects: Coef., Std.Err., z, P>|z| and the 95% interval.
    - The random-effects covariance, scaled, with its Std.Err., named as statsmodels' formula interface names it (`Group Var`, `Group x z1 Cov`, `z1 Var`, …).
    - Then the scale, the log-likelihood, the observations and the groups.
- `MIXEDLM.RANDOM(…)`, with the same arguments: the predicted random effects (BLUPs) Ψ Zᵀ V⁻¹ r. A header of the effects comes first, then a row per group in sorted order.

## Rules

- **Reading**:
  - y is one column. The x and random_x columns and the groups column have its height; otherwise #N/A. A y of more than one column is #VALUE!.
  - A row with a blank anywhere is left out. Text or a logical among the numbers is #VALUE!. The first error cell is the answer.
  - Groups are numbers or text, sorted as SORT sorts them.
- **Fit** (`mixedlm-fit-math.ts`):
  - BFGS (the existing `minimizeBfgs`) over the Cholesky factor L of Ψ = LLᵀ, starting from Ψ = I, as statsmodels starts.
  - Then Newton over L with the exact Hessian. That Hessian is the chain rule from the analytic Hessian over Ψ plus the constant second derivatives of Ψ in L, and it reaches a maximum on the boundary of Ψ's cone as sharply as one inside.
  - BFGS not converging is #NUM!.
- **Scale**: the fit is of y / max|y|, so the quadratic form neither overflows nor underflows. The tables scale it back: β, the residuals and the standard deviations by that unit, the variances by its square (#NUM! past the largest number), and the log-likelihood falls by fac · log unit.
- **Error order**: error cells in the data (header rows included, argument order), then has_header, then shape, then reml.
- **Likelihood** (`mixedlm-likelihood-math.ts`): statsmodels' `loglike` formula with the scale profiled out and β at its generalised least squares estimate. Each group's V = I + ZΨZᵀ is inverted directly.
- **Curvature** (`mixedlm-curvature-math.ts`): the gradient and Hessian over Ψ's entries, and the full Hessian over (β, Ψ).
  - Fixed-effect standard errors are √diag((−H)⁻¹). The covariance entries' standard errors are √(scale · diag((−H)⁻¹)), as statsmodels' summary computes them.
  - A variance that does not exist is #NUM!.
- **Errors**:
  - A single group is #DIV/0!.
  - A variance at the boundary is answered as (practically) 0, as statsmodels reports it with a warning.

## Ground truth and tests

- `tests/tools/generate_mixedlm_reference.py` writes `tests/engine/fixtures/mixedlm-reference.json`. The cases cover:
  - random intercepts with zero, one or two random slopes;
  - REML and ML;
  - number and text groups;
  - cases with no group effect, where statsmodels warns of a boundary optimum.

  Cases where statsmodels warns of anything else are skipped.

- `tests/engine/test_mixedLm.ts` covers:
  - the reference cases, compared as above;
  - the argument rules, both ways;
  - the pure pieces;
  - generated properties with a printed seed (`MIXEDLM_SEED`):
    - no other variance gives a higher likelihood, and the gradient vanishes inside;
    - scaling y scales β and leaves Ψ unchanged.
