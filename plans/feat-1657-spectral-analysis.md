# feat: spectral analysis — WELCH, CSD, COHERENCE, WINDOW, RFFT, FFTFREQ, RFFTFREQ, HILBERT, CORRELATE (#1657)

Part of #1675.

## Goal

What scipy.signal 1.18.1 and numpy 2.5.2 answer, none of them an Excel function:

- `WELCH(x, [fs], [nperseg], [noverlap], [window], [detrend], [scaling])` — `signal.welch`: frequency
  and averaged power, two columns.
- `CSD(x, y, …same…)` — `signal.csd`: frequency and cross power as complex text.
- `COHERENCE(x, y, [fs], [nperseg], [noverlap], [window], [detrend])` — `signal.coherence`.
- `WINDOW(window, N, [fftbins])` — `signal.get_window` (periodic by default, as scipy).
- `RFFT(x, [split])` — `numpy.fft.rfft`, laid out as FFT lays its answer out.
- `FFTFREQ(n, [d])`, `RFFTFREQ(n, [d])` — `numpy.fft.fftfreq` / `rfftfreq`.
- `HILBERT(x, [part], [split])` — `signal.hilbert`; part "analytic" (complex) or "envelope" (`np.abs`).
- `CORRELATE(a, b, [mode])` — `signal.correlate` beside its lags (`signal.correlation_lags`).

## Reuse

- `fourierTransform` (fft-math.ts) for every transform: any length, power of two or not.
- `windowValues` and the window spellings (window-math.ts, from #1650); FIRWIN's window argument
  reader moves to its own file and takes the default (hamming for FIRWIN, hann here).
- `detrended`, `DETRENDS`, `SCALINGS` (periodogram-math.ts); FFT's layout of complex answers (fourier.ts).

## Files

- `src/engine/functions/welch-math.ts` — segments, cross spectral density, coherence (pure).
- `src/engine/functions/spectral-math.ts` — rfft half, fftfreq / rfftfreq, analytic signal, correlation
  with lags (pure).
- `src/engine/functions/window-arg.ts` — the window argument shared with FIRWIN.
- `src/engine/functions/spectral.ts` — handlers, category Engineering.
- `tests/tools/generate_spectral_reference.py` → `tests/engine/fixtures/spectral-reference.json`.
- `tests/engine/test_spectralReference.ts` — every fixture case through formulas, to 1e-10.
- `tests/engine/test_spectral.ts` — argument cases both ways, seeded properties (`SPECTRAL_SEED`).

## Decisions

- nperseg left out is min(256, n), as scipy ends up using; an explicit nperseg larger than the series is
  `#NUM!` (scipy warns and shrinks it). nperseg and noverlap are truncated to whole numbers as scipy's
  `int()`; nperseg below 1, noverlap at or above nperseg, or fs at or below 0 is `#NUM!`. noverlap left
  out is nperseg // 2.
- Segments are scipy 1.18.1's: wholly inside the series, starting every nperseg − noverlap points;
  each detrended ("constant" by default, "linear", "none"), windowed, one-sided, averaged by the mean.
- x and y of different lengths are `#N/A` (scipy zero-pads the shorter).
- A window is a name in any case or a number read as Kaiser's β; another word is `#VALUE!`.
- COHERENCE at a bin where Pxx or Pyy is 0 is `#DIV/0!` in that cell (scipy answers nan).
- CORRELATE's lag beside each value is the lag that value is. For mode "same" with an odd-length a
  and an even-length b, `correlation_lags` labels the values one off from what `correlate` computed;
  the engine labels them as computed, and the fixture marks those cases.
- Work caps (`#NUM!` past them): WELCH's segments × nperseg, and WINDOW's length.
