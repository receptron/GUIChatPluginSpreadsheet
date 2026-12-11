# feat: TABLE.COMPARE with a numeric tolerance (#1541)

Part of #1522.

## Problem

`TABLE.COMPARE` compares values exactly, so reconciling two exports that round differently reports every rounding
difference (`100 → 100.004`). It has no tolerance argument.

## Ground truth

numpy 2.5.2 `np.isclose(old, new, rtol, atol)`: `|old - new| <= atol + rtol * |new|` (asymmetric: `new` scales rtol).
pandas 3.0.5 `merge(indicator=True)` and `DataFrame.compare` for the rest, as the existing reference.

## Design

- `TABLE.COMPARE(old, new, key, [has_header], [atol], [rtol])`; either left out is 0, both left out compares exactly
  (the existing behaviour, code path unchanged).
- The rule is pure in `table-compare-tolerance.ts` (`unchanged`); only two numbers can be close; text, logicals and
  blanks compare exactly. A negative tolerance is `#NUM!`, text `#VALUE!`.

## Verification

- A committed generator (`tests/tools/generate_table_compare_tolerance_reference.py`) asks pandas and numpy over
  noisy numeric versions; the engine matches every case exactly.
- Unit tests both ways and properties with a printed seed (wider tolerance never reports more; zero equals none).
