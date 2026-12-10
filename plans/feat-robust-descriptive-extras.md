# MAD, SEM, IQR, ENTROPY and VARIATION (#1409)

scipy.stats summaries that DESCRIBE leaves out and that take several formulas today.

- `src/engine/functions/robust-statistics-math.ts` (pure): `medianAbsoluteDeviation(values, scale)` (scipy's
  `median_abs_deviation`, scale 1 or "normal" = 1 / Φ⁻¹(¾)), `standardError` (`sem`, ddof 1), `interquartileRange`
  (`iqr`, linear interpolation as PERCENTILE.INC), `entropy(p, q, base)` (`entropy`: p and q normalised, KL
  divergence with q), `coefficientOfVariation` (`variation`, population std over the mean).
- `src/engine/functions/robust-statistics.ts`: the handlers. The data is read as AVERAGE reads it (blanks and
  text in a range skipped); ENTROPY's p and q are paired by position as CORREL pairs them.

Errors follow the Excel neighbour of each: MAD and IQR without numbers `#NUM!` (MEDIAN, QUARTILE); SEM below
two values and VARIATION without numbers or with a mean of 0 `#DIV/0!` (STDEV.S, AVERAGE); ENTROPY with a
negative weight, a q of 0 where p is not, or a base that is not positive or is 1 `#NUM!`, weights summing to 0
`#DIV/0!`, p and q of other sizes `#N/A`; a MAD scale that is not positive `#NUM!`, another word `#VALUE!`.

Tests: `tests/engine/test_robustStatistics.ts` against `tests/engine/fixtures/robust-statistics-reference.json`,
written by `tests/tools/generate_robust_statistics_reference.py` (scipy 1.18.1) over generated data with blanks
and text; the issue's examples; the errors; and generated properties with a printed seed.
