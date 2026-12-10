# feat: simulate draws from the fitted families, PERT/beta and a data range (#1484, part 1)

Part of #1480. The `simulate` request draws from normal, uniform, triangular, lognormal and discrete
only. DIST.FIT (#1451) fits gamma, weibull_min and expon, but simulate cannot draw from them, and there
is no way to draw from observed data. This PR adds those families; correlated inputs follow in their own
PR under the same issue, since they are a separate field and step that can be reverted on its own.

## Ground truth

numpy 2.5.2 `RandomState(seed)`, draw for draw, on the one stream the simulation already shares between
inputs (`legacy-distributions.c`, `mtrand.pyx`):

| distribution | fields | numpy |
|---|---|---|
| `gamma` | `a`, `scale` (default 1), `loc` (default 0) | `rs.gamma(a, scale) + loc` |
| `weibull` | `c`, `scale` (default 1), `loc` (default 0) | `rs.weibull(c) * scale + loc` |
| `expon` | `scale` (default 1), `loc` (default 0) | `rs.exponential(scale) + loc` |
| `beta` | `a`, `b`, `loc` (default 0), `scale` (default 1) | `loc + scale * rs.beta(a, b)` |
| `pert` | `low`, `mode`, `high` | `low + (high - low) * rs.beta(1 + 4(mode-low)/(high-low), 1 + 4(high-mode)/(high-low))` |
| `empirical` | `source`, a range | `rs.choice(values)`, the range's numbers in reading order |

The shape and scale names follow DIST.FIT's spill (scipy's `a`, `c`, `loc`, `scale`), so a fit feeds
simulate without renaming. Parameter checks are numpy's: gamma's `a` and `scale`, weibull's `c` and
expon's `scale` at least 0; beta's `a` and `b` above 0; `loc` and the beta's `scale` finite. PERT needs
`low < high` and `mode` within them.

## Design

- `simulationFamilies.ts` (pure): numpy's legacy standard exponential, standard gamma (Marsaglia-Tsang
  with the legacy gauss, and the a < 1 rejection), and beta (Johnk for a, b ≤ 1, else two gammas).
- `simulationDraws.ts`: the stream gains numpy's raw 32-bit word, which `choice` without `p` draws through
  `randint`'s masked rejection (`boundedIndex`, already ported for pandas' `sample`).
- `simulationFamilyFields.ts` (pure): reading the new families' fields, with optional fields.
- `simulationSource.ts` (pure over the calculated workbook): the numbers of the `source` range, read once
  from the workbook as it stands; a range with no number, or not found, refuses the simulation.

## Proof

- `generate_simulation_reference.py` gains a second section, drawn by its own seeded generator after
  the existing ones, so the existing cases stay byte for byte: mixes of old and new families on one
  stream (a normal's kept value crossing into a gamma), shapes below, at and above 1, empirical data of
  one value and many.
- Old-vs-new harness over generated requests of the old families: every draw and every reply text equal.
- Abnormal inputs both ways in `test_askedSimulations.ts`, a range source in `test_simulationCells.ts`,
  and a property: empirical draws are always members of the data.
