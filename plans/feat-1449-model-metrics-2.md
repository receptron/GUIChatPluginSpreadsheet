# Model metrics, round 2 (#1449)

Multi-class scores, agreement, probability scores and the curves behind ROC.AUC, as scikit-learn's
`sklearn.metrics` computes them.

- `src/engine/functions/multiclass-metrics-math.ts` (pure), over CONFUSION.MATRIX's counts (labels
  sorted as SORT sorts them):
  - precision, recall and F1 averaged `"macro"`, `"weighted"` (by actual support) or `"micro"`, a
    class with a zero denominator scoring 0 (scikit-learn's `zero_division` default);
  - balanced accuracy (the mean recall of the classes that occur in actual) and Matthews' correlation
    (0 where a side has one class, as scikit-learn);
  - Cohen's kappa, unweighted, `"linear"` or `"quadratic"` (weights by the distance between the
    labels' places in the sorted order); no chance disagreement is `#DIV/0!` (scikit-learn's NaN).
- `src/engine/functions/probability-metrics-math.ts` (pure): log loss (probabilities clipped to
  machine epsilon as scikit-learn does), Brier score, average precision, and the ROC
  (`drop_intermediate`) and precision-recall curve points of `_binary_clf_curve`.
- CLASSIFICATION.SCORE gets `"balanced_accuracy"` and `"mcc"` and a fourth argument, average:
  `"binary"` (the default: 0/1 labels, 1 positive, as before), `"macro"`, `"weighted"`, `"micro"`.
- New: COHEN.KAPPA(rater1, rater2, [weights]), LOG.LOSS(actual, prob), BRIER.SCORE(actual, prob),
  AVERAGE.PRECISION(actual, scores), CLASSIFICATION.CURVE(actual, scores, ["roc"|"pr"]) (spills
  fpr, tpr, threshold or precision, recall, threshold under a header; the threshold scikit-learn
  writes as inf, and the PR curve's last point, which has none, are blank).
- Pairs are read as the existing metrics read them (metric-pairs-math.ts).

Tests: `tests/engine/test_modelMetrics2.ts` against `tests/engine/fixtures/model-metrics-2-reference.json`,
which `tests/tools/generate_model_metrics_reference.py` now writes after the first round's fixture
(scikit-learn 1.9.0, numpy 2.5.2; the first fixture regenerates unchanged) over the issue's examples
and generated label sets (a class never predicted, probabilities of exactly 0 and 1 and outside 0..1,
ties); properties over seeded inputs (micro scores are accuracy; macro recall is balanced accuracy
when every class occurs; MCC and kappa within −1..1 and 1 for a rater against itself; ROC.AUC is the
trapezoid area under CLASSIFICATION.CURVE's ROC points). The fixture check both rounds share moves to
`tests/engine/modelMetricsFixture.ts`. CLASSIFICATION.SCORE's earlier arguments and ROC.AUC are
checked old against new over generated sheets.
