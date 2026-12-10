# KDE: Gaussian kernel density estimate (#1456)

A smooth density shows the shape of a distribution without choosing bins. scipy's
`gaussian_kde(data, bw_method=…, weights=…)(x)` computes it.

## KDE(data, x, [bw_method], [weights])

- data is read as AVERAGE reads it (blanks, text and logicals in a range left out, an error the
  answer). With weights, data and weights are read cell by cell and paired by position: a pair whose
  value is not a number is left out; a kept value's weight must be a number (`#VALUE!` otherwise, and
  for data and weights of different sizes); a negative weight is `#NUM!` (numpy refuses it); weights
  summing to 0 are `#DIV/0!`.
- x is a number; an array or range of x answers each, laid out as the x are (KDE joins the functions
  that read one value beside a list in `registry.ts`).
- bw_method is "scott" (the default), "silverman" (any case) or a number, the factor itself, as scipy;
  another word is `#VALUE!`, a factor not above 0 `#NUM!` (scipy would answer a negative density).
- The rule is scipy's: weights normalised to sum to 1 (1/n each by default), the effective size
  `1/Σw²`, Scott's factor `neff^(-1/5)` or Silverman's `(3·neff/4)^(-1/5)`, numpy's weighted covariance
  (`np.cov(aweights=w)`, ddof 1), and the sum of each point's weight times its Gaussian kernel with
  standard deviation `factor·√variance`, in the order scipy's `gaussian_kernel_estimate` adds them.
  scipy divides each point and x by that deviation before subtracting them, which loses the digits
  points close together far from 0 share (a cluster near 1e8 is off in the eighth digit); the
  difference is taken first here, and the fixture's mpmath values show it is the closer one.
  Sums are numpy's pairwise sums (`numpy-sum.ts`, shared with HISTOGRAM).
- Fewer than two values, or no spread (scipy raises), is `#DIV/0!`.

Files:
- `src/engine/functions/kde-math.ts` (pure): the weights, the factor, the variance and the density.
- `src/engine/functions/kde.ts`: the handler and registration.

Tests: `tests/engine/test_kde.ts` (the issue's examples, arguments, the pure rule, generated
properties with a printed seed: the density integrates to 1 by the trapezoid rule; scaling the weights
together, or equal weights, changes nothing) and `tests/engine/test_kdeReference.ts` against
`tests/engine/fixtures/kde-reference.json`, written by `tests/tools/generate_kde_reference.py`
(scipy 1.18.1, `uv run`), with each density also computed to 40 digits by mpmath so that a difference
from scipy is judged against the exact value.
