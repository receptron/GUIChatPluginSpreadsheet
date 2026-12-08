# feat: COVMATRIX, a covariance matrix (#1234)

Part of #1114. `CORRMATRIX(..., "cov")` is `#VALUE!` and nothing answers a covariance matrix, which a portfolio variance needs with MMULT. pandas has `DataFrame.cov`; Excel's Analysis ToolPak has a Covariance tool, but neither Excel nor Google Sheets has a worksheet function of this name (checked against both official function lists).

## Behaviour

`COVMATRIX(range, [sample], [has_header])`, not an Excel function, spills:

- Each pair of columns over the rows where both hold a number (pandas' pairwise-complete rows), divided by n − 1 when sample is TRUE (the default, pandas' `ddof=1`, as COVARIANCE.S) or by n when FALSE (as COVARIANCE.P).
- pandas applies `ddof` only to a table without NaN (it falls back to `ddof=1` otherwise); COVMATRIX applies the population form to every pair. The reference asks pandas pair by pair for that case.
- Fewer than two shared numbers (sample) or none (population) is `#DIV/0!`, pandas' NaN; a sample flag that is not one is `#VALUE!`; an error in the table or an argument is the answer.
- has_header TRUE: the first row names the columns, written above and beside, as CORRMATRIX.

## Design

CORRMATRIX's symmetric pairwise matrix becomes `pairwiseMatrix(columns, statistic, headers)`; CORRMATRIX passes its correlation coefficient and COVMATRIX the existing COVARIANCE.S / COVARIANCE.P rules, so each entry equals what those functions answer for the two columns.

## Proof

- CORRMATRIX answers exactly as before: old-vs-new differential over generated tables and calls.
- pandas reference: `tests/tools/generate_covariance_matrix_reference.py` (committed) writes `tests/engine/fixtures/covmatrix-reference.json`; `tests/engine/test_covMatrixReference.ts` compares every entry.
- Unit tests each rule both ways; generated property: symmetric, diagonal never negative, population form (n − 1)/n of the sample form on tables without blanks.
