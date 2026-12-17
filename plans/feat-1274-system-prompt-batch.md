# SYSTEM_PROMPT guidance, last batch (Closes #1274)

The SYSTEM_PROMPT freeze is lifted for this one PR. It adds every guidance sentence posted on #1274 after the
batch-3 comment (#1385), each as a line of `SYSTEM_PROMPT_SENTENCES` in src/core/definition.ts.

## Rules applied

- A sentence goes in only if its feature is on main: every function name is checked by the registry guard test
  (`the model guidance only calls registered functions`), each request field or edit op against the tool schema
  in src/core/*Schema.ts and src/core/definition.ts, and argument order against agentcalc's docs/functions.md.
- Sentences about one family are merged into one sentence; a later comment that replaces an earlier one wins.
- Each function family is written as a `… functions (A, B, C)` list, so the guard test reads the names, and gets
  at least one example; tests/core/test_documentedFunctions.ts gains a guard list per area (each name listed,
  each example answering without an error over EXAMPLE_TABLE).
- Wording is shortened to what a model needs to pick the function and its arguments; the full behaviour stays
  in the tool schema and agentcalc's docs. Examples are rewritten to ranges that answer over EXAMPLE_TABLE.

## Kept (merged where listed together)

Edit ops and requests
- #1499 fill, #1505 sort, #1538 move, #1549 pasteValues: one sentence.
- #1543 setSheet with #1692 hidden sheets and groupRows / groupColumns.
- #1691 replace, duplicateSheet, moveSheet, removeDuplicates, splitColumn, trimWhitespace.
- #1545 rows joining a table get its calculated columns.
- #1544 export with #1699's JSON export; #1546 values.
- #1419 precedents; #1469 structure; #1473 insights; #1422 tornado; #1503 solve sensitivity.
- #1420 profile with #1551 (total rows inside the data) and #1557 (one value spelled several ways).
- #1429 audit with #1510's further findings.
- #1463 simulate with #1500 (more families) and #1506 (correlations).

Loading and sheets
- #1555 csv comment / skipFooter with #1699 fwf; #1556 json.
- #1565 pivots, #1548 names, #1558 conditional formats, #1561 hyperlinks, #1567 styles, #1692 hidden sheets and
  outline levels: one sentence on what an opened .xlsx keeps.
- #1780 cell style parts; #1741 rich text runs; #1563 number format text section and negative zero.
- #1508 icon sets; #1517 pivot shares and date groups with #1805 base-field shows.

Functions
- #1560 QUERY expressions.
- #1707 group keys for ROLLING, EXPANDING, EWM, FILLNA, INTERPOLATE, ZSCORE, RESAMPLE: folded into the existing
  by-group sentence.
- #1438 MERGE options, #1516 APPEND, #1702 MERGE.INTERVAL, #1440 SAMPLE, #1460 TABLE.COMPARE with #1550 tolerance.
- #1423 summaries; #1434 QUANTILE and RANKS pct, #1461 HISTOGRAM, #1470 KDE; #1474 DIST.FIT / KS.1SAMP with
  #1688 DIST and #1711's families.
- #1421 BINOM.TEST / PROPORTION.CI; #1425 power; #1504 test statistics; #1689 more hypothesis tests.
- #1507 ODDSRATIO / RELATIVERISK with #1521 CHISQ.CONTINGENCY options.
- #1464 ANOVA.TABLE / ANOVA2 with #1521 partial eta squared and #1634 ANOVA.RM / MANOVA.
- #1514 TOST, #1512 PERMUTATION.TEST; #1686 reliability; #1635 Bayesian.
- #1610 PADJUST methods: replaces the batch-2 PADJUST sentence.
- #1466 KAPLANMEIER / LOGRANK.TEST with #1630 COXPH.
- Regression: #1501 OLS.PREDICT, #1509 OLS.INFLUENCE, #1431 POISSON.REG / WLS, #1518 GLM, #1625 RLM / QUANTREG,
  #1475 THEILSLOPES / SIEGELSLOPES; #1676 cluster and HAC errors; #1589 RIDGE / LASSO / ELASTICNET;
  #1628 MNLOGIT / ORDLOGIT, #1636 MIXEDLM, #1678 IV2SLS / PANELOLS; #1433 CURVEFIT with #1612 polynomials.
- Machine learning: #1418 with #1449 scoring; #1704 classifiers; #1620 clustering with #1681 cluster scores;
  #1611 PCA / FACTOR.ANALYSIS with #1804's IMPUTE.
- #1477 WINSORIZE / BOXCOX / YEOJOHNSON; #1426 EWM, #1502 LOWESS, #1511 SAVGOL / CONVOLVE, #1478 FINDPEAKS.
- Time series: #1435 AUTOREG, #1627 ARIMA, #1701 ETS / HOLTWINTERS / THETA, #1629 VECTOR.AUTOREG, #1631 GARCH;
  #1459 KPSS.TEST / GRANGER.TEST, #1629 COINT.TEST / JOHANSEN.TEST, #1715 STL / MSTL, #1716 CHANGEPOINTS.
- Numerical: #1613 INTEGRATE / ROOT / DERIVATIVE, #1680 SIMPSON / CUMTRAPZ / INTEGRATE2, #1623 DERIV.TEXT / TAYLOR,
  #1622 ODE.SOLVE; #1626 MINIMIZE family with #1696 LINPROG / MILP; #1621 INTERP2 with #1682 interpolation;
  #1677 filters with #1679 spectra; #1617 matrices with #1804's matrix functions; #1647 special functions with
  #1804's; #1601 number theory; #1722 combinatorics; #1690 random draws.
- Domains: #1695 risk measures; #1703 options; #1706 geometry; #1644 graphs; #1697 HOLIDAYS with #1693 US states;
  #1705 Unicode text.

## Dropped, with the reason

- Comment 7682633549 (pivot running totals, "once the next agentcalc release lands"): #1805 posted the same
  feature's sentence after it shipped; that one is used.
- #1356's PADJUST sentence (already in SYSTEM_PROMPT): #1610 replaces it.
- #1688's family list: #1711 says it replaces it.
- #1418's sentence: #1449 covers the same functions and more; merged into one.
- #1507's "OR 6.65 [1.08, 55.7]": a figure from one data set, not guidance.
- #1691's "each names the cells it left as they were": duplicateSheet and moveSheet leave nothing to name.
- #1545's "and format": the calculated column copies the formula; the schema says nothing of its format.
- #1543's "a field an edit op does not read is refused", #1426's blank-cell note and the other detail already in
  the tool schema or agentcalc's docs: left there to keep the prompt short.
- No proposal was withdrawn, and every proposed function and request is on main.

## Verification

`yarn format`, `yarn lint`, `yarn build`, `yarn typecheck`, `yarn test`, `yarn test:engine`, and a grep of the diff
for `new Array(`.
