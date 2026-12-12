# Reliability and agreement (#1662)

Part of #1675.

## Goal

Five functions over a table whose rows are the subjects (or units, or rated objects) and whose columns are the items (or raters):

- `CRONBACH.ALPHA(items, [detail], [confidence])`: pingouin 0.7.0 `cronbach_alpha`, k/(k − 1)·(1 − Σ item variances / variance of the total). detail TRUE spills alpha, the confidence interval's two ends (confidence 0.95 by default) and n, k, as TOST's detail spills.
- `ICC(data, [type])`: pingouin `intraclass_corr`. With type (`"ICC1"`, `"ICC2"`, `"ICC3"`, `"ICC1k"`, `"ICC2k"`, `"ICC3k"`, or pingouin's own names `"ICC(1,1)"`, `"ICC(A,1)"`, `"ICC(C,1)"`, `"ICC(1,k)"`, `"ICC(A,k)"`, `"ICC(C,k)"`), the coefficient; without, pingouin's whole table under a header: Type, ICC, F, df1, df2, pval, CI95 lower and upper.
- `FLEISS.KAPPA(ratings, [method], [counts])`: statsmodels 0.15.0 `fleiss_kappa`, method `"fleiss"` (default) or `"randolph"`. ratings are a label per subject and rater (statsmodels' `aggregate_raters` builds the counts), or, with counts TRUE, the subjects × categories count table itself.
- `KRIPPENDORFF.ALPHA(data, [level])`: krippendorff 0.9.0 `alpha`, level `"nominal"` (default), `"ordinal"`, `"interval"`, `"ratio"`. data is units in rows and raters in columns: the transpose of the library's `reliability_data`. A blank is a missing rating.
- `KENDALL.W(data, [detail])`: Kendall's coefficient of concordance W = χ² / (m(n − 1)), χ² scipy 1.18.1's `friedmanchisquare` (tie-corrected) with each rater a block and each row a treatment, m raters and n rows. detail TRUE spills W, χ², df and p.

## Reading and edge cases

- Missing ratings: KRIPPENDORFF.ALPHA uses every rating present. The others drop a row with a blank or non-number cell (listwise, as pingouin's ICC does with nan_policy="omit"); FLEISS.KAPPA's labels may be text, so it drops a row with a blank.
- pingouin's `cronbach_alpha` defaults to pairwise deletion; the issue asks for listwise, so the reference uses `nan_policy="listwise"`. pingouin then still takes n for the interval from the table before deletion; the engine uses the rows kept. pingouin rounds the interval; the reference recomputes it unrounded by pingouin's formula.
- Fewer than two items, raters or subjects is `#N/A`. Zero variance (Cronbach's total, ICC's mean squares, Fleiss' and Krippendorff's expected disagreement) is `#DIV/0!`. KENDALL.W needs three rows (scipy refuses fewer): `#N/A`; every rater tying everything is `#DIV/0!`.
- Labels compare as UNIQUE compares cells (text without case). Krippendorff's ordinal, interval and ratio levels take numbers only (`#VALUE!` for text), as the library needs a value order.
- An answer past the largest number is `#NUM!`; an error cell is the answer.

## Files

- Pure rules: `reliability-math.ts` (Cronbach, ICC's mean squares and table), `rater-agreement-math.ts` (Fleiss, Krippendorff, Kendall's W), each with what they need; a table reader `rating-table-math.ts`.
- Handlers: `reliability.ts`.
- Tests: `tests/engine/test_reliability.ts`, fixture `tests/engine/fixtures/reliability-reference.json` from `tests/tools/generate_reliability_reference.py` (pingouin 0.7.0, statsmodels 0.15.0, krippendorff 0.9.0, scipy 1.18.1, numpy 2.5.2).
- README: the Statistical list and a section. SYSTEM_PROMPT is frozen: the sentence goes on #1274.
