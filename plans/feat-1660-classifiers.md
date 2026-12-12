# Classifiers that fit in closed form: LDA, QDA, NAIVEBAYES, KNN, KNN.REGRESS (#1660)

Part of #1675.

## Goal

LOGIT and MNLOGIT fit classes by iteration; the textbook classifiers that fit without randomness are missing. Add,
as scikit-learn 1.10.0 fits them:

- `LDA(known_x, known_y, [new_x], [output])`: `LinearDiscriminantAnalysis(solver="svd")`. output `"predict"` (the
  default) the labels, `"proba"` `predict_proba`, `"transform"` `transform` (the discriminant projection).
- `QDA(known_x, known_y, [new_x], [output])`: `QuadraticDiscriminantAnalysis()`; `"predict"` or `"proba"`.
- `NAIVEBAYES(known_x, known_y, [new_x], [output])`: `GaussianNB()` (var_smoothing 1e-9); `"predict"` or `"proba"`.
- `KNN(known_x, known_y, [new_x], k, [weights], [output])`: `KNeighborsClassifier(n_neighbors=k, weights)`,
  weights `"uniform"` (the default) or `"distance"`; `"predict"` or `"proba"`.
- `KNN.REGRESS(known_x, known_y, [new_x], k, [weights])`: `KNeighborsRegressor`, the neighbours' (weighted) mean.

Argument order follows the issue's examples and scikit-learn's `fit(X, y)`: x first, then the labels.

## Why KNN is built now (it reopens #1397 / #158)

#158 declined clustering and PCA (and #1397 listed KNN with them) because they had no Excel equivalent, a
built-in function could not answer a table before spills existed (#148), and QuickJS table functions or the
MulmoTerminal analysis skill could carry them instead. Those reasons no longer hold: spills exist and every
classifier here answers a table; round 7 already built k-means and PCA (#1586, #1587) under the user's 2026-12-12
decision that "as much as possible" overrides the earlier declines; and round 8's whole scope goes beyond Excel.
KNN also meets the bar the declined items were held to: it is deterministic. Distances are exact, ties in distance
are taken in training order (scikit-learn's brute-force order), and a tie in votes goes to the first class in
sorted order (numpy's argmax over `classes_`), so its answers can be pinned exactly. Decision trees stay declined.

## Reading

- The data are read as MNLOGIT reads them (`classData`): y one column with a column of x per variable, or one
  row with a row of x per variable (another shape `#REF!`); a row with a blank y or x is left out; text or a
  logical among the x is `#VALUE!`; an error cell is the answer. Labels are numbers or text (TRUE/FALSE as 1/0).
- Classes are sorted as CONFUSION.MATRIX and MNLOGIT sort labels (`sortedCodes`).
- new_x: a row per point (a column per point when y is a row), as MNLOGIT.PREDICT reads it (`pointsOf`); left
  out, the training rows. A point of another width is `#REF!`, a blank or text cell `#VALUE!`.
- KNN.REGRESS's y must be numbers (`#VALUE!` otherwise).

## Answers

- `"predict"`: one label per point, a column (a row when y is a row); `#NUM!` for a point whose probabilities are not
  finite (scikit-learn answers NaN there, as when a value overflows).
- `"proba"`: a header row of the classes, then each point's probabilities (MNLOGIT.PREDICT's layout).
- `"transform"`: a header `LD1`, `LD2`, … then each point's projection on the directions the between-class SVD keeps
  (at most min(classes − 1, features); scikit-learn answers fewer columns when the class means span fewer, and an
  empty array when they span none, which is `#NUM!` here as a spill cannot be empty).
  An SVD direction's sign is arbitrary (LAPACK's in scikit-learn, the engine's own sign rule here), so each column
  may be the negative of scikit-learn's; tests compare up to that sign.

## Fitting (scikit-learn's algorithms, step for step)

- LDA (`_solve_svd`): priors are class shares; the within-class centred rows, scaled per column by their standard
  deviation (1 where it is 0) and by 1/√n (scikit-learn 1.10.0), are whitened by an SVD keeping singular values above 1e-4; the
  between-class means are taken through the whitening and a second SVD keeps values above 1e-4 times its largest;
  coef, intercept and the projection follow. One class is `#DIV/0!`; no more rows than classes is `#NUM!`
  (scikit-learn raises).
- QDA: each class's covariance from the SVD of its centred rows over √n_k (scikit-learn 1.10.0 divides by n_k). One row in a class is `#NUM!`. A variance at or below 1e-4 (a
  class with no more rows than features, or collinear) is `#NUM!`: scikit-learn 1.10.0 raises a LinAlgError
  ("covariance matrix of class … is not full rank").
- NAIVEBAYES: per-class means and population variances, plus 1e-9 times the largest feature variance over all rows.
  Every feature constant (nothing to smooth by) is `#NUM!`.
- KNN: Euclidean distance; uniform weights 1, distance weights 1/d, except that when any neighbour is at distance 0
  those at 0 alone weigh 1 (scikit-learn's rule). k must be a whole number from 1 to the training rows (`#NUM!`
  otherwise; scikit-learn raises for k above the rows).
- Probabilities from log-scores by the softmax shifted by the largest score; the predicted class is the first with
  the largest probability.

## Tests

- `tests/tools/generate_classifiers_reference.py` (scikit-learn 1.10.0, numpy 2.5.2, scipy 1.18.1) writes
  `tests/engine/fixtures/classifiers-reference.json` from Gaussian blobs of two to four classes in one to four
  features; KNN points whose k-th and (k+1)-th distances tie are left out, and so are points whose top two
  probabilities tie.
- Pinned: probabilities to 1e-10, labels identical, LDA's transform to 1e-10 up to each column's sign, KNN.REGRESS
  to 1e-10 relative.
- Argument rules both ways; the singular-QDA, one-class, k bounds and zero-distance cases; properties over generated
  data with a printed seed (probabilities sum to 1 and lie in [0, 1]; the label is the argmax; relabelling classes by
  a monotone map changes nothing but the labels; k = training rows with uniform weights gives the class shares).

## Files

- `src/engine/functions/discriminant-math.ts` (LDA, QDA, class moments), `naive-bayes-math.ts`,
  `nearest-neighbours-math.ts`, `class-scores-math.ts` (softmax, argmax): pure.
- `src/engine/functions/classifiers.ts`: handlers and registration.
- README: the Statistical list and a section beside MNLOGIT. SYSTEM_PROMPT is frozen: the sentence goes on #1274.
