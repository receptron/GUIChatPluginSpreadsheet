# feat: MODE.MULT (#260)

MODE.MULT was #NAME?. It answers every value that occurs most often, where MODE answers one.

- `computeModes` (statistical-math.ts, beside `computeMode`): the values occurring most often,
  at least twice, in the order each first occurs; #N/A when none repeats. The two share the
  repeat threshold, and MODE's answer is always the first of MODE.MULT's.
- `MODE.MULT` (statistical.ts) reads values as MODE does and answers a column, registered as
  spilling.

Verification: `tests/engine/test_modeMult.ts`.
