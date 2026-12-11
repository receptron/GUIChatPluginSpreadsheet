# feat: SAVGOL and CONVOLVE (#1498)

## Goal

- `SAVGOL(values, window_length, polyorder, [deriv], [delta], [mode])` = scipy 1.18.1
  `scipy.signal.savgol_filter(x, window_length, polyorder, deriv=, delta=, mode=)`.
- `CONVOLVE(a, v, [mode])` = numpy 2.5.2 `np.convolve(a, v, mode="full"|"same"|"valid")`.

## Rules

- The series are read as INTERP reads them: one row or one column of numbers, a blank or text
  `#VALUE!`, an error the answer. The answer spills along the (first) series.
- SAVGOL's weights are scipy's `savgol_coeffs`: the minimum-norm least-squares solution for the
  deriv-th derivative of the fitted polynomial at the window's centre (between two points for an
  even window), times deriv!/delta^deriv. The engine solves it with the positions scaled to [-1, 1]
  and orthonormal rows, which leaves the solution unchanged and keeps digits scipy's unscaled
  least squares loses for long windows and high orders.
- The window starts floor((window − 1)/2) points before each point, as scipy's convolve1d places it.
  Modes: "interp" (the default) fits the first and last window//2 points from the polynomial fitted
  to the first or last window; "mirror", "nearest", "constant" (zeros) and "wrap" extend the series
  as scipy.ndimage does.
- window, polyorder and deriv are truncated. window outside 1 … the number of points, polyorder
  outside 0 … window − 1 and a negative deriv are `#NUM!`. scipy allows a window longer than the
  series in the extending modes; the engine refuses it in every mode. delta 0 with a derivative is
  `#DIV/0!`. Another mode is `#VALUE!`.
- CONVOLVE: the full convolution; "same" its centred part as long as the longer series, starting
  floor((shorter − 1)/2) in; "valid" the part where one series lies wholly over the other.

## Files

- `src/engine/functions/savgol-math.ts`: the rules.
- `src/engine/functions/savgol.ts`: argument reading and registration (spills).
- `src/engine/functions/index.ts`: import. README: a paragraph and the names in the list.

## Verification

- `tests/tools/generate_savgol_reference.py` (scipy 1.18.1, numpy 2.5.2, `uv run`) writes
  `tests/engine/fixtures/savgol-reference.json`: worked examples and generated series over every
  mode, even and odd windows, orders, derivatives and deltas, and CONVOLVE in its three modes. Each
  SAVGOL case also carries the filter in rational arithmetic (numpy's pad for the modes), which the
  script checks scipy agrees with; the engine is held to it.
- `tests/engine/test_savgolReference.ts`, `tests/engine/test_savgol.ts` (examples, arguments,
  seeded properties: a polynomial is kept, linearity, convolution's length, symmetry and sum).
- SYSTEM_PROMPT is frozen: the sentence goes on #1274.
