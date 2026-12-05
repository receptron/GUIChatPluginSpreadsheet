# feat: CUT and QCUT from pandas (#582)

Item 4 of the tracking issue #551: binning a numeric column, as pandas' `cut` and `qcut`.

- `CUT(values, bins, [labels], [right])`: `bins` is a whole number of equal-width bins (numpy `linspace` over min..max, the outer edge widened by a thousandth of the range, as pandas does; a constant column widened by a thousandth of its value, 0.001 around 0), or a row/column of rising edges. Right-closed unless `right` is FALSE.
- `QCUT(values, q, [labels])`: edges are the quantiles (`percentileInclusive`, pandas' linear method) at k/q, or at the given fractions; the lowest edge belongs to the first bin. Coinciding edges are `#NUM!` (pandas raises).
- `labels`: left out, the interval as text with edges written in full (`(0.994, 3]`, the first QCUT bin `[1, 4.5]`); FALSE, the 0-based code (`labels=False`); a row/column with one label per bin.
- A blank or a value in no bin is `#N/A`; text among the values is `#VALUE!`; the first error is the answer. Answers spill along the values' row or column.

Files: `src/engine/functions/binning-math.ts` (pure rules), `binning.ts` (arguments, registration), `tests/engine/test_binning.ts` (pandas answers with the command in the header, both directions, generated properties), README.
