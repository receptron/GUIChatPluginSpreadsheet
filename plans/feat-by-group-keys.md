# Group keys (`by`) for ROLLING, EXPANDING, EWM, FILLNA, INTERPOLATE, RESAMPLE and ZSCORE (#1648)

Part of #1675. Ground truth: pandas 3.1.2, `groupby(key, sort=False, dropna=False)` with `rolling`, `expanding`,
`ewm`, `ffill` / `bfill` / `fillna`, `transform(interpolate)`, `transform(zscore)` and `resample`, from a committed
generator under `tests/tools/`.

## Argument

Each function takes `by` (group keys, one per point: a column beside a column series, or a range of several key
columns for a compound key), as SHIFT, DIFF, PCTCHANGE, CUMSUM and RANKS take it:

| Function                                                                    | Position of `by` |
| --------------------------------------------------------------------------- | ---------------- |
| `ROLLING(values, window, function, [min_periods], [dates], [closed], [by])` | 7th              |
| `EXPANDING(values, function, [min_periods], [by])`                          | 4th              |
| `EWM(values, decay, [kind], [function], [adjust], [min_periods], [by])`     | 7th              |
| `FILLNA(values, value_or_method, [by])`                                     | 3rd              |
| `INTERPOLATE(values, [by])`                                                 | 2nd              |
| `ZSCORE(values, [by])`                                                      | 2nd              |
| `RESAMPLE(dates, values, rule, function, [by])`                             | 5th              |

- The transforms answer one value per point, in input order; each group is computed as the whole series is, so
  windows never cross a group boundary and `min_periods` counts within the group. A count-window ROLLING still
  refuses dates or closed; it now accepts the 7th argument with those two left blank.
- RESAMPLE with `by` spills the key column(s) before the period label: per group (in order of first appearance),
  a row per period from the group's first date to its last.
- Keys compare as the existing `by` functions compare them; a blank key is a group of its own. A `by` of another
  length is `#VALUE!`, as SHIFT answers it today (the issue says `#N/A`; the existing answer is kept).

## One shared place

`series-groups.ts` gains one function that reads `by`, groups the points and runs a rule over each group's point
indices, putting the answers back in input order (left out: the rule over every point, unchanged). The six
transform handlers each express their rule over a list of point indices and call it; RESAMPLE uses the same
grouping for its rows.

## Proof that calls without `by` are unchanged

An old-vs-new differential: a generated set of formulas over generated sheets (each function, its existing
arguments, errors and blanks included) evaluated by an `origin/main` checkout and by this branch, whole answers
compared.

## Tests

- pandas fixture over generated grouped series for each function.
- Rules in both directions (blank keys, one group, compound keys, wrong-length `by`, errors among keys).
- A generated property with a printed seed: each grouped answer equals the ungrouped function run on the group's
  points alone.
