# feat: option pricing — BLACKSCHOLES, IMPLIEDVOL, BINOMIAL.OPTION (#1669)

Part of #1675.

## Goal

Black-Scholes-Merton prices, Greeks and implied volatility, and a Cox-Ross-Rubinstein binomial price for
American options, matching QuantLib 1.44 (none of them Excel or Sheets functions):

- `BLACKSCHOLES(type, S, K, T, r, σ, [q], [output])` — `AnalyticEuropeanEngine`: output `"price"` (default),
  `"delta"`, `"gamma"`, `"vega"`, `"theta"`, `"rho"`, in QuantLib's units (theta per year, vega per unit of
  volatility, rho per unit of rate). Pinned to 1e-10.
- `IMPLIEDVOL(type, price, S, K, T, r, [q])` — `VanillaOption.impliedVolatility`: Brent's method on the
  volatility; pinned to QuantLib's answer where the volatility is identifiable from the price, and the
  engine's answer reprices the quoted price everywhere.
- `BINOMIAL.OPTION(type, S, K, T, r, σ, [q], [steps], [exercise])` — `BinomialVanillaEngine(process, "crr",
  steps)`: QuantLib's CRR tree (log jumps ±σ√dt, up probability ½ + (r − q − σ²/2)dt / (2σ√dt)), American by
  default, `"european"` also accepted. Pinned to 1e-10.

type is `"call"` or `"put"` in any case; q defaults to 0; steps to 100.

## Reuse

- `normalCdf` / `normalDensity` (distribution-math.ts) for N and φ.
- `brentRoot` (brent-math.ts, scipy's brentq step for step) for IMPLIEDVOL.
- `wordArg` for the type, output and exercise words; `numberArg` / `optionalNumberArg` for the terms.
- The three names join the elementwise lists, so a range of strikes or expiries spills a price per cell.
- The tree reports its work to a `WorkMeter`, as the other searches do.

## Errors

- S, K, T or σ at or below 0, or any term not finite: `#NUM!`.
- IMPLIEDVOL: a price at or outside the no-arbitrage bounds (call: above max(S e^(−qT) − K e^(−rT), 0) and
  below S e^(−qT); put: above max(K e^(−rT) − S e^(−qT), 0) and below K e^(−rT)) `#NUM!`; a price whose
  volatility lies outside the searched range `#NUM!`.
- BINOMIAL.OPTION: steps not a whole number from 2 (QuantLib's minimum) to a named cap `#NUM!`; an up
  probability outside [0, 1] (too few steps for the drift) `#NUM!`, as QuantLib refuses it.
- Another type, output or exercise word: `#VALUE!`.

## QuantLib artefact (not copied)

QuantLib 1.44's American tree drops the payoff at expiry when the time grid's last point (T / n)·n falls
below T in floating point, and then prices the American option below the European one. The engine keeps
the payoff; the generator marks such cases and the test pins the engine to QuantLib only where QuantLib
keeps it, and checks the marked ones stay at or above both QuantLib's and the European price.

## Files

- `src/engine/functions/black-scholes-math.ts`, `src/engine/functions/binomial-option-math.ts` — pure rules.
- `src/engine/functions/option-pricing.ts` — argument reading and registration.
- `tests/tools/generate_option_pricing_reference.py` → `tests/engine/fixtures/option-pricing-reference.json`.
- `tests/engine/test_optionPricing.ts` — fixture, argument rules both ways, seeded properties (`OPTION_PRICING_SEED`):
  put-call parity, Greeks against finite differences, IMPLIEDVOL inverting BLACKSCHOLES, American ≥ European.
