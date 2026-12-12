# feat: digital filters — BUTTER, CHEBY1, FIRWIN, LFILTER, FILTFILT, MEDFILT, DETREND (#1650)

Part of #1675.

## Goal

Design and apply digital filters as scipy.signal 1.18.1 does, none of them an Excel function:

- `BUTTER(N, Wn, [btype], [fs])` and `CHEBY1(N, rp, Wn, [btype], [fs])`: the filter as second-order
  sections (`output="sos"`), one row of six coefficients per section.
- `FIRWIN(numtaps, cutoff, [window], [pass_zero], [fs])`: the FIR taps, window method.
- `LFILTER(sos, x)` / `LFILTER(b, a, x)`: `sosfilt` / `lfilter`, zero initial state.
- `FILTFILT(sos, x)` / `FILTFILT(b, a, x)`: `sosfiltfilt` / `filtfilt`, scipy's defaults (odd
  padding, pad length from the filter's taps).
- `MEDFILT(x, [kernel_size])`: `medfilt`, zero-padded ends.
- `DETREND(x, [type])`: `detrend`, "linear" (the default) or "constant".

## Steps

1. Pure rules, each in its own file under `src/engine/functions/`:
   - `window-math.ts`: scipy's windows (symmetric or periodic), shared later by the spectral functions.
   - `iir-design-math.ts`: the Butterworth and Chebyshev I prototypes, the low-pass to
     low/high/band-pass/band-stop transforms and the bilinear transform with prewarping.
   - `sos-pairing-math.ts`: `zpk2sos` with scipy's "nearest" pairing, so sections and their order match.
   - `fir-design-math.ts`: `firwin`.
   - `filter-run-math.ts`: `lfilter`, `sosfilt`, their steady-state initial conditions, and the
     forward-backward runs with odd extension.
   - `median-filter-math.ts`: `medfilt`. DETREND reuses `detrended` from `periodogram-math.ts`.
2. `digital-filters.ts`: handlers and registration (category Engineering, beside FFT).
3. Ground truth: `tests/tools/generate_digital_filters_reference.py` (uv; scipy 1.18.1, numpy 2.5.2
   pinned) writes `tests/engine/fixtures/digital-filters-reference.json`. Coefficients pinned to 1e-12,
   filtered series to 1e-10 (relative to the largest magnitude).
4. Tests: the fixture through formulas; argument rules both ways; seeded properties (a filter's DC
   gain, FILTFILT of a constant is that constant, MEDFILT of a monotone series keeps its inner points).
5. README: the Engineering list and a section saying the series must be evenly sampled.

## Decisions

- Two arguments mean second-order sections (six columns, a₀ of each section 1); three mean scipy's
  `(b, a, x)`. A FIR filter is `LFILTER(taps, 1, x)`, as `lfilter(b, [1], x)`.
- Errors follow scipy: a cutoff outside (0, 1) (or (0, fs/2) with fs), a non-integer or negative
  order, a ripple of 0 or less, an even MEDFILT kernel, a highpass FIRWIN with an even number of taps,
  a₀ = 0, an SOS whose a₀ is not 1, and a filter with a pole at z = 1 (FILTFILT) are `#NUM!`; a series
  no longer than FILTFILT's pad length is `#N/A`; blank or text points are `#VALUE!`; an unknown
  btype or window name `#VALUE!`.
- A window may be given as a number, the Kaiser β, as scipy's `get_window` reads a float.
- An order above a named cap is `#NUM!`: past it the poles crowd so close that rounding dominates.
- More FIRWIN taps than a named cap is `#NUM!`, so one argument cannot ask for unbounded
  work; scipy has no such limit.
