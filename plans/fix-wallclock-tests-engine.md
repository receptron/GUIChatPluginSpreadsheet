# Engine tests that assert elapsed wall-clock time (Part of #1383)

Five files under `tests/engine/` assert `elapsed < N ms`. Under load such a test fails with no code
change; on a fast machine it passes with its bound removed. Each is replaced with a check that counts
work or pins a rule at its edge, as #1381 did for `tests/core/test_xlsStream.ts`.

## What each clock guarded, and what replaces it

| Test | What the clock guarded | Load-proof check |
|---|---|---|
| `test_gammaRange.ts` | BINOM.DIST.RANGE over millions of trials is two cumulative values, not a sum of millions of terms | `binomialRange` takes its terms injected (default unchanged). The test counts them: a range one short of the bound sums its terms, one at the bound asks for cumulative values only, and the range over millions of trials asks for no single terms. The test owns the bound. |
| `test_customFunctions.ts:272` | Reading what a call returned or threw runs no workbook code past the call's deadline | A clock that ticks once per read (the pattern of the existing fake-clock test). QuickJS reads it once per fixed run of instructions, so time on it is work. A finite long getter costs exactly the call's deadline more than a call that throws at once; the three original fixtures cost no more than that one getter. The finite getter comes first, so a broken deadline fails rather than hangs. |
| `test_fourier.ts` | A transform of any length is n·log n (Bluestein for other lengths) | `fourierTransform` takes an optional butterfly counter. The test works out the expected count itself (power of two: (n/2)·log₂n; else three radix-2 transforms of the smallest power of two at or above 2n − 1) and checks it for every length up to the generated maximum and for the two long series. |
| `test_linearAlgebra.ts` | A large eigen/SVD decomposition stays bounded | The sweep loop both Jacobi methods share moves to `jacobiSweeps.ts`, with an optional sweep counter. The rule is tested at its bound (settles when the bound-th sweep rotates nothing; stops at the bound when it still rotates). The large matrix asserts the sweeps it took, so a decomposition that bypasses the rule or converges slowly fails. |
| `test_regexRunaway.ts` | The guard answers quickly for a long pattern; REGEX functions refuse before running; patterns let through do not backtrack | Separate PR, with its own plan (plans/fix-wallclock-tests-regex.md): it needs a work counter threaded through the guard and a step-counting matcher in the test. |

## Rules
- Behaviour unchanged: each injected parameter defaults to what the code used before. Proved by an
  old-vs-new differential over generated inputs (BINOM.DIST.RANGE, FFT, eigen, SVD).
- Mutation check: each bound loosened or moved in the source turns its test red.
- No coverage cut: every large input the clock tests ran is still run and its answer still checked.
