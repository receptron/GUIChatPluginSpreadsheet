# MNLOGIT, MNLOGIT.PREDICT and ORDLOGIT (#1597)

Part of #1583. Ground truth: statsmodels 0.15.0, `MNLogit` and `OrderedModel`.

## Functions

- `MNLOGIT(known_y, known_x, [has_header], [part])`: multinomial logit over a constant and the x columns.
  - Classes are sorted as SORT and CONFUSION.MATRIX sort labels (numbers first, text without regard to case). The first class is the reference.
  - Output: per other class, a block headed `y=class` in LOGIT's layout. Then the pseudo R², log-likelihood, LL-Null, LLR p-value, observations and degrees of freedom.
  - `part`: `"summary"` (the default) or `"coef"`. `"coef"` spills the coefficients alone, a column per class, as statsmodels' `params`.
- `MNLOGIT.PREDICT(known_y, known_x, [new_x])`: a header row of the classes, then each point's probabilities. When `new_x` is left out, the known x are used.
- `ORDLOGIT(known_y, known_x, [distr], [has_header], [order])`: ordered logit (default) or probit, with no constant.
  - `order` lists the classes from lowest to highest. Text needs it.
  - Output: the x coefficients, then the thresholds as statsmodels parameterises them: the first cut point, then the logarithm of each increment. They are named `lower/upper`. The same summary rows as MNLOGIT follow.

## Rules

- **Reading** (`class-data-math.ts`):
  - y is one column with a column of x per variable, or one row with a row of x per variable. Any other shape is #REF!.
  - A row with a blank y or x is left out.
  - Text or a logical among the x is #VALUE!. TRUE and FALSE in y read as 1 and 0.
  - The first error cell is the answer.
- **Ordinal order**:
  - Numbers are ordered as numbers.
  - Text without `order` is #VALUE!. So is a label missing from `order`, and an `order` that repeats a label.
  - Order entries absent from the data are skipped.
- **Errors**:
  - A single class is #DIV/0!.
  - Separation, where Newton does not settle or settles unidentified (LOGIT's inflation test), is #NUM!.
  - A statistic with no finite value is #DIV/0!.
- **Fit**: Newton's method with step halving (`newton-math.ts`), shared by both models.
  - MNLOGIT starts from zeros, as statsmodels does.
  - ORDLOGIT works over (β, cut points), starting from statsmodels' start (β = 0, cut points at the quantiles of the cumulative shares). It reaches the exact maximum, then carries the covariance to statsmodels' parameters by the Jacobian.
  - statsmodels' default for OrderedModel is Nelder-Mead, which stops short. The fixture refines with BFGS at a tight gradient tolerance. Its score and Hessian are numerical, so coefficients and errors are compared at that precision, and the log-likelihood tightly.
- **LL-Null**: the closed form Σ n_k ln(n_k/n) for both models. statsmodels' MNLogit fits the null model iteratively and stops a hair short of it, so its LLR p-value is compared at a looser tolerance.

## Ground truth and tests

- `tests/tools/generate_class_regression_reference.py` writes `tests/engine/fixtures/class-regression-reference.json`: MNLogit and OrderedModel cases with numbers or text labels, two to four classes, and logit and probit.
- `tests/engine/test_classRegression.ts` covers:
  - the reference cases;
  - two-class cross-checks against LOGIT and LOGIT.PREDICT;
  - the argument rules, both ways;
  - the pure readers;
  - generated properties with a printed seed (`CLASS_REGRESSION_SEED`): MNLOGIT's log-likelihood does not depend on the reference class, and reversing ORDLOGIT's order negates the coefficients and keeps the log-likelihood.

## Shared pieces

- `tested-coefficients-math.ts` gains `testedBlocks`, a table of several blocks each with its own header row.
- `sortedLabels`, `labelOf` and `logistic` are now exported from the files that already had them.
