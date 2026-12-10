# SAMPLE: a reproducible random subset of a table's rows (#1411)

Part of #1397.

## Goal

`SAMPLE(table, n_or_frac, [seed], [replace], [has_header])` spills n rows (or a fraction of the rows)
drawn without replacement (or with), as pandas' `DataFrame.sample(n, frac, replace, random_state)`,
the header kept above them.

## Design

- **The same rows as pandas.** pandas draws with `np.random.RandomState(seed).choice(rows, size,
  replace)`: without replacement the first `size` entries of a permutation (Fisher-Yates from the last
  row down, each index from numpy's masked rejection on MT19937's 32-bit words), with replacement
  `randint(0, rows)` (the same masked rejection). Both are small and fully specified, so the engine
  reproduces numpy's legacy MT19937 stream and returns pandas' rows in pandas' order for the same
  seed, rather than only its semantics. Pure, in `mt19937.ts`.
- **n_or_frac**: a whole number is n; a number that is not whole is frac, and the size is
  `round(frac * rows)` with Python's ties-to-even, as pandas rounds it (frac 1 cannot be written; use the
  row count). Negative, n above the rows without replace, or frac above 1 without replace is `#NUM!`
  (pandas raises); text `#VALUE!`; an error that error.
- **seed**: a whole number from 0 to 4294967295 (numpy's range), truncated, else `#NUM!`, as
  BOOTSTRAP.CI reads its seed. Left out, it is drawn from the cell's stream as RAND draws, so the rows
  hold still from one calculation to the next.
- **replace / has_header**: logicals, FALSE when left out (has_header as DROPNA's).
- No rows drawn is the header alone, or `#CALC!` without one (DROPNA's rule). A sample past the sheet
  is `#NUM!`, sized before any row is built.

Rules in `sample-math.ts` and `mt19937.ts` (pure); argument reading in `sample.ts`.

## Verification

- `tests/tools/generate_sample_reference.py` asks pandas 3.0.5 / numpy 2.5.2 for `df.sample(n=…)`,
  `frac=…`, `replace=…`, `random_state=…` over generated tables and seeds (0, 2^32-1, small and large row
  counts, frac ties), and the refusals; `tests/engine/test_sampleReference.ts` compares rows exactly.
- Properties with a printed seed: n distinct rows of the table, the same rows for the same seed,
  different rows for different seeds, uniform inclusion frequency over many seeds (chi-square).
