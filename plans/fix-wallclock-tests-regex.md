# The regex runaway tests that assert elapsed wall-clock time (Part of #1383)

`tests/engine/test_regexRunaway.ts` checked three things against a one-second clock. Each is replaced
with a check that counts work, so it neither fails under load nor passes with its bound removed. The
other `tests/engine/` files are in plans/fix-wallclock-tests-engine.md.

| Assertion | What the clock guarded | Load-proof check |
|---|---|---|
| The guard answers a long pattern quickly | The guard's own work is linear in the pattern (its follow sets built once from the right, alternatives compared against those before, a literal its own set) | `backtracksWithoutEnd` takes an optional work counter (default unchanged): one step per node visited and per character a set operation or probe touches. The two long patterns must take at most a fixed number of steps per pattern character. |
| REGEXTEST / REGEXREPLACE / REGEXEXTRACT answer #VALUE! at once | The functions refuse the pattern before running it | `compiledPattern` is null for those patterns, and each formula runs on a text short enough that running the pattern would answer at once with a value that is not #VALUE!. The original long text is kept, last. |
| A generated pattern let through finishes quickly | Patterns the guard lets through do not backtrack catastrophically on texts built to make them | A backtracking matcher in the test (`tests/engine/backtrackingSteps.ts`) for the generated grammar counts its steps, trying alternatives and repeats in RegExp's order with the spec's empty-repeat rule. Each search must stay within (longest text + 1)^(sliding pieces + 1) steps, and must find as many matches as RegExp does (run only once the search is known to end). |

## Rules
- Behaviour unchanged: the counter only counts. Proved by an old-vs-new differential over generated patterns.
- Mutation check: each bound loosened, and each earlier quadratic form put back, turns the test red.
- No coverage cut: every pattern, text and seed the old tests ran is still run.
