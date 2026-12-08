# fix: CUT and QCUT keep one bin whose two edges coincide (#1071)

Part of #551 (item 4). A generated comparison against pandas found one shape where CUT and QCUT disagree: exactly two edges that are equal.

## Rule

pandas (`pandas/core/reshape/tile.py`, `_bins_to_cuts`) raises on repeated edges only when there are more than two: `len(unique_bins) < len(bins) and len(bins) != 2`. Listed edges must also not fall (`is_monotonic_increasing`).

- Edges are accepted when they never fall and either strictly rise or are exactly two. One pure predicate in `binning-math.ts` decides this for both CUT's listed edges and QCUT's quantile edges.
- With two equal edges `a, a`: QCUT's first bin holds its lowest edge, so a value equal to `a` is in bin 0 and every other value is `#N/A`; CUT's `(a, a]` (or `[a, a)`) holds nothing, so every value is `#N/A`.
- Unchanged: three or more edges with a repeat (QCUT `#NUM!`, CUT `#VALUE!`), falling edges (`#VALUE!`), a single edge (`#VALUE!`).

## Reference

`tests/tools/generate_binning_reference.py` draws columns and edges from a printed seed, asks pandas for `cut` / `qcut` codes (`labels=False`), and writes `tests/engine/fixtures/binning-reference.json`; `tests/engine/test_binningReference.ts` (through the shared loader `tests/engine/pandasReference.ts`) compares the engine against every case. A case pandas raises on must be an error in the engine.

## Proof

Old vs new over generated columns and edges: every changed answer is a two-equal-edge case. Mutation check on the predicate.

## Left as it is

A list of a single edge (or fraction) bounds no bin. pandas answers NaN for every value; the engine keeps refusing it (`#VALUE!` for CUT, `#NUM!` for QCUT), since an all-`#N/A` answer would hide the mistake. The generator leaves such lists out and the unit tests pin the refusal.
