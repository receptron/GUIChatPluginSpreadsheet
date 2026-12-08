# IMLOG, IMTANH and IMCOTH (Google Sheets complex functions) — #1113

Part of #680.

## Goal

Three Google Sheets complex-number functions that answer `#NAME?` on main, built on the existing
complex helpers so they read and write complex text as the other IM* functions do.

## Rules

- `IMTANH(z)` = tanh z, computed as −i·tan(iz) through the existing `tan`, so its accuracy and
  limits carry over: ±1 far out on the real axis, `#NUM!` where the imaginary part is past the
  circular limit (as IMSINH), `#NUM!` at a pole.
- `IMCOTH(z)` = coth z = i·cot(iz) through the existing `cot`; `IMCOTH(0)` is `#NUM!`.
- Where `cot`'s denominator cosh 2y − cos 2x would cancel (both terms near 1), it is taken as the equal 2(sinh² y + sin² x): the difference lost
  digits near 0, which made IMCOTH (and the existing IMCOT) inexact there. IMCOT near 0 changes with it.
- `IMLOG(z, base)` = ln z / ln base, written with z's suffix. Google: "base must be a positive real
  number". The base is read as the other engineering number arguments are; zero or negative is
  `#NUM!`; base 1 is `#DIV/0!`, as LOG's base 1 is (ln 1 = 0). `IMLOG(0, b)` is `#NUM!` as IMLN(0) is.
- All three apply to each element of an array, as the other IM* functions do.

## Verification

- Google's documented examples (support.google.com/docs/answer/9366486, 9366655, 9366256).
- Reference fixture from Python `cmath` (`tests/tools/generate_complex_sheets_reference.py`, seeded),
  including z very close to 0 and IMCOT.
- Generated z with a printed seed: IMTANH against (e^2z − 1)/(e^2z + 1) worked out in the test,
  IMTANH = IMSINH/IMCOSH, IMCOTH = 1/IMTANH, IMLOG(z, b) = IMLN(z)/LN(b).
- Mutation check over the new rules.
- README and the model guidance list the three names; the documented-functions guard checks it.
