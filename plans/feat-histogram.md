# HISTOGRAM with numpy's automatic bins (#1450)

FREQUENCY and CUT take bin edges chosen by hand. numpy's `histogram(x, bins="auto")` chooses them.

## HISTOGRAM(data, [bins], [density])

- data is read as AVERAGE reads it: the numbers of a range or array; text, logicals and blanks in a
  range left out; an error the answer. The numbers keep their reading order, since numpy's sums
  (and so the bin width of "scott" and "doane") depend on it.
- bins is one of:
  - a rule, in any case: "auto" (the default), "fd", "sturges", "scott", "rice", "sqrt", "doane", as
    numpy's `_hist_bin_*` estimators; any other word is `#VALUE!`. The width a rule gives makes
    `ceil(range / width)` equal bins over the data's range, or one bin when the width is 0.
  - a whole number of equal bins over the data's range (`#NUM!` below 1 or not whole, as numpy
    refuses both).
  - a row or column of edges, never falling (`#VALUE!` otherwise, and for fewer than two, text or
    blanks among them); values outside the edges are not counted.
- The range of equal bins is the data's minimum and maximum, widened by 0.5 each side when they are
  equal, and 0 to 1 with no numbers, as numpy's `_get_outer_edges`. The edges are numpy's `linspace`.
- Each bin holds its left edge and not its right one, the last bin both, as numpy.
- density TRUE gives `count / width / total` per bin, as numpy; where numpy's answer is not finite
  (nothing counted, or a bin of zero width) the cell is `#DIV/0!`.
- Spills a header row (`left`, `right`, `count` or `density`) and one row per bin. More bins than a
  sheet holds, edges that do not rise (numpy's "too many bins"), or a range past the largest number
  are `#NUM!`.
- numpy's sums are pairwise (`pairwise_sum` in numpy's loops); the mean and the population standard
  deviation the rules use follow it, so the bin count agrees with numpy where `range / width` falls
  close to a whole number. numpy's "stone" rule is left out (the issue does not list it).

Files:
- `src/engine/functions/numpy-sum.ts` (pure): numpy's pairwise sum, mean and standard deviation.
- `src/engine/functions/histogram-math.ts` (pure): the rules, the edges, the counts and the density.
- `src/engine/functions/histogram.ts`: the handler and registration.

Tests: `tests/engine/test_histogram.ts` (the issue's examples, arguments, the pure rules at their
edges, generated properties with a printed seed) and `tests/engine/test_histogramReference.ts` against
`tests/engine/fixtures/histogram-reference.json`, written by `tests/tools/generate_histogram_reference.py`
(numpy `histogram(x, bins=…, density=…)` and `sum`, run with `uv run`) over generated data with ties, a
single distinct value, outliers, and every rule, counts and edges.
