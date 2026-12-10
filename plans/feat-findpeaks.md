# feat: FINDPEAKS (#1458)

## Goal

`FINDPEAKS(values, [height], [distance], [prominence])` = `scipy.signal.find_peaks(x, height=,
distance=, prominence=)` (scipy 1.18.1): the local maxima of a series, filtered by minimum height,
minimum distance between peaks (the higher kept) and minimum prominence. It spills one row per peak:
its 1-based position, its value, and its prominence (scipy's `peak_prominences`).

## Rules

- values is a series, as ZSCORE and the time-series functions read it: one row or one column, a blank
  or text `#VALUE!`, an error the answer.
- Local maxima as scipy's `_local_maxima_1d`: a point above the one before and above the next
  different one after; a flat top reports its middle, rounded down; the first and last points are
  never peaks, so fewer than 3 points have none.
- Filters in scipy's order: height (value ≥ height), then distance, then prominence (≥).
- distance: from the highest peak down, each kept peak removes the others closer than
  ceil(distance). Among equal heights the later peak goes first, as numpy's stable sort orders them;
  scipy's sort is stable only up to 16 candidates, and beyond that its tie order depends on the sort
  algorithm, so the engine keeps the stable rule. distance below 1 is `#NUM!` (scipy raises).
- prominence: the peak's value less the higher of the lowest points on each side before a higher
  point (no window).
- No peak left: `#CALC!`, as FILTER answers an empty result.

## Files

- `src/engine/functions/findpeaks-math.ts`: the rules.
- `src/engine/functions/findpeaks.ts`: argument reading and registration (spills).
- `src/engine/functions/index.ts`: import. README: a paragraph and the name in the list.

## Verification

- `tests/tools/generate_findpeaks_reference.py` (scipy 1.18.1, `uv run`) writes
  `tests/engine/fixtures/findpeaks-reference.json`: the issue's examples, plateaus, ends, short and
  flat series, tied peaks under distance, and generated series (waves with noise, small integers,
  plateaus, random walks) with random filters. Where ties exceed scipy's stable-sort size, the
  expected answer is scipy's own distance selection given a priority that breaks ties by position.
- `tests/engine/test_findpeaksReference.ts`: positions, values and prominences exactly.
- `tests/engine/test_findpeaks.ts`: the issue's examples, the arguments, and seeded properties.
- SYSTEM_PROMPT is frozen: the sentence goes on #1274.
