# PADJUST: multiple-comparison p-value adjustment (#1232)

An agent that runs one test per column or segment reports false discoveries unless the p-values are
adjusted for the number of tests. `PADJUST(p_values, [method])` answers the adjusted p-values, as
statsmodels' `multipletests(p, method=...)[1]` and R's `p.adjust` do. Not an Excel or Google Sheets
function (checked against Microsoft's alphabetical list and Google's function list).

## Rules

- methods (any case): `"holm"` (the default, as R's `p.adjust`; it controls the family-wise error as
  Bonferroni does and rejects at least as much), `"bonferroni"`, and `"bh"` or `"fdr_bh"`
  (Benjamini-Hochberg, the false discovery rate). Any other text is `#VALUE!`.
- With m p-values sorted ascending, p(1) … p(m):
  - Bonferroni: m·p, capped at 1.
  - Holm: (m − i + 1)·p(i), each raised to the largest before it (so the adjusted values rise with
    p), capped at 1.
  - BH: p(i) / (i/m), each lowered to the smallest after it, capped at 1.
  The arithmetic is statsmodels' (`p / (i/m)`, not `p·m/i`), so the answers agree to the last digits.
- The answer has the shape of p_values (a range, an array or one value), each adjusted value where its
  p-value was.
- A blank cell is no test: it stays blank and is not counted in m, as R's `p.adjust` leaves out NA
  (statsmodels does not take NaN; its answer with one is wrong).
- A p-value outside [0, 1] is `#NUM!`; text or a logical is `#VALUE!`; an error is the answer;
  no p-value at all is `#CALC!`.

## Files

- `src/engine/functions/padjust-math.ts` (pure): the three adjustments over a list of numbers.
- `src/engine/functions/padjust.ts`: the handler and registration.
- `tests/tools/generate_padjust_reference.py` → `tests/engine/fixtures/padjust-reference.json`:
  statsmodels' answers over generated p-values (ties, tiny and boundary values, blanks, rows,
  columns and blocks), every method.
- `tests/engine/test_padjust.ts`: the fixture; the rules both ways; generated properties: each
  adjusted value is at least its p-value and at most 1, Bonferroni ≥ Holm, Holm and BH are in the
  same order as the p-values, BH ≤ Holm, and one p-value is its own adjustment.
- README. The SYSTEM_PROMPT sentence and its guard-list entry go to #1274, which adds them with the others in one batch.
