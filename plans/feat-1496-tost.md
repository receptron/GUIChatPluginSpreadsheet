# feat: TOST equivalence test (#1496)

Part of #1480.

## Goal

`=TOST(range1, range2, low, upp, [type], [detail])` — statsmodels 0.15.0's two one-sided t-tests
(`statsmodels.stats.weightstats.ttost_ind`, `usevar="pooled"` / `"unequal"`, and `ttost_paired`):
H0 the difference of the means (range1 − range2) is ≤ low or ≥ upp. The answer is the larger of the
two one-sided p values.

## Design

- Samples, type (1 paired, 2 pooled — the default — 3 Welch) and errors read as T.TEST reads them:
  blank-aware ranges, the first error cell the answer, paired over rows where both hold a number,
  type truncated and outside 1–3 `#NUM!`.
- `tost-math.ts` (pure): each one-sided test is T.TEST's t taken against the bound — the paired
  differences, or the first sample's mean, shifted by it — with `tTailProbability`'s "greater" / "less".
  A statistic that is not finite is `#DIV/0!`, as T.TEST.
- `detail` TRUE spills pvalue, statistic_low, pvalue_low, statistic_upp, pvalue_upp, df
  (`DETAIL_SPILLS` from testArgs.ts, so the call nests in INDEX).

## Verification

- `tests/tools/generate_tost_reference.py` (uv, statsmodels 0.15.0, seeded) writes
  `tests/engine/fixtures/tost-reference.json`; `tests/engine/test_tost.ts` compares within 1e-9, and the
  plain answer equals the detail's pvalue.
- Seeded property (`TOST_SEED`): TOST equals the larger of the two shifted one-sided T.TESTs, every type.
- Argument errors. New function only: no existing call changes.
