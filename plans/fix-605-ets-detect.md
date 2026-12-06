# fix: FORECAST.ETS detects the season's length as Excel does (#605, part 1)

## Problem

On formulon's recorded noisy series (`forecast_ets_auto_detect_noisy_series`) FORECAST.ETS answered 34.155
where Excel answers 33.8297434775792. The detector took the highest autocorrelation peak above 1.96/√n, a
textbook rule that is not Excel's: Excel finds period 2 here, the textbook rule found none.

## Change

- `src/engine/functions/etsDetect.ts`: port of formulon's `src/eval/ets_detect.cpp`, step for step: least-squares
  detrend and standardise, a tapered periodogram of the residuals for the short-period candidate, a periodogram of
  the standardised series for longer candidates, each scored by the autocorrelation's narrow or broad peak around
  its lag, then an amplitude comparison when both stages pick a short period. `detectedSeasonality` answers 0
  where formulon answers 1 (none), the convention the callers already use.
- `forecast-ets.ts` imports it; `forecast-ets-math.ts` (the old rule) and `fft-math.ts` (used only by it) are removed.
- Math.sin / Math.cos stand in for formulon's own sine and cosine.

## Verification

- formulon oracle harness (`golden-check.ts` over formulon's `forecast_ets.golden.json` and
  `argument_shapes_batch8.golden.json`, pattern `FORECAST\.ETS`): the noisy case passes and nothing regresses;
  what still fails is the array-target cases.
- Differential: formulon's `ets_detect.cpp` compiled into a driver, fed generated series (sine, spike and saw
  seasons; trends; noise; integer rounding; lengths across the FFT, direct-DFT and windowed paths) beside
  `detectedSeasonality`, with whole results compared over several seeds.
- `tests/engine/test_etsDetect.ts`: periods formulon answers, none for degenerate input, and generated
  properties (the answer is 0 or a whole length within half the series; scaling by a power of two leaves it).

## Out of scope

Array and range targets (the rest of #605), a separate PR.
