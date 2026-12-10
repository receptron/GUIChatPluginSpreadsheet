# Model evaluation metrics (#1400)

An agent that fits LOGIT or a forecast cannot score it in one formula. Four functions answer
scikit-learn's common metrics. None is an Excel or Google Sheets name (checked against Microsoft's
alphabetical list and Google's function list); each was `#NAME?` on main.

## Functions

- `CONFUSION.MATRIX(actual, predicted)`: `sklearn.metrics.confusion_matrix`, spilled as the counts
  only, a row per actual label and a column per predicted label, the labels of both sorted.
- `CLASSIFICATION.SCORE(actual, predicted, [metric])`: `"accuracy"` (the default, what a scikit-learn
  classifier's `score` answers), `"precision"`, `"recall"` or `"f1"`, positive class 1 (or TRUE), as
  `accuracy_score`, `precision_score`, `recall_score` and `f1_score`.
- `ROC.AUC(actual, scores)`: `roc_auc_score` for a 0/1 actual, ties counted half (scikit-learn's
  trapezoid over the unique thresholds).
- `REGRESSION.SCORE(actual, predicted, [metric])`: `"r2"` (the default, what a scikit-learn
  regressor's `score` answers, `r2_score`), `"mae"`, `"rmse"` or `"mape"`
  (`mean_absolute_error`, `root_mean_squared_error`, `mean_absolute_percentage_error`, a fraction).

## Rules

- actual and predicted (or scores) are paired by position in reading order; lists of different
  lengths are `#N/A`, as RSQ. A pair with a blank cell is left out (a missing value); an error cell is
  the answer; no pair left is `#CALC!`.
- A label is a number or text (text compared without regard to case, as UNIQUE compares it); TRUE and
  FALSE are the labels 1 and 0. Labels sort as SORT sorts them: numbers, then text.
- precision, recall, f1 and ROC.AUC's actual take the labels 0 and 1 only; any other label is
  `#VALUE!` (scikit-learn raises for most such cases). Scores and regression values must be numbers;
  text or a logical is `#VALUE!`.
- Degenerate inputs are `#DIV/0!` where scikit-learn answers 0 with a warning, nan, or a huge number:
  precision with no predicted positive, recall with no actual positive, f1 with neither (f1 is
  2·TP / (2·TP + FP + FN) as scikit-learn computes it), ROC.AUC with one class, r2 of a constant
  actual (scikit-learn's `force_finite` gives 1 or 0), and mape with an actual of 0 (scikit-learn
  divides by machine epsilon).
- A confusion matrix larger than a sheet holds is `#NUM!`.
- An unknown metric is `#VALUE!`; an error as the metric is the answer.

## Files

- `src/engine/functions/metric-pairs-math.ts` (pure): pairing and reading labels and numbers.
- `src/engine/functions/classification-metrics-math.ts` (pure): confusion matrix, scores, ROC AUC.
- `src/engine/functions/regression-metrics-math.ts` (pure): mae, rmse, mape, r2.
- `src/engine/functions/model-metrics.ts`: handlers and registration.
- `tests/tools/generate_model_metrics_reference.py` → `tests/engine/fixtures/model-metrics-reference.json`:
  scikit-learn 1.9.0 over generated inputs.
- `tests/engine/test_modelMetrics.ts`: the fixture, the rules both ways, and generated properties.
- README. The SYSTEM_PROMPT sentence goes to #1274.
