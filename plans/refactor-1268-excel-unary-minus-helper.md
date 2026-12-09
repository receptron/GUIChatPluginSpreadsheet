# refactor: one test-side helper for Excel's unary minus (#1268)

Part of #680.

## Why

Excel's unary minus — a value its zero test reads as zero (0 up to below 2^-1026) comes back
unchanged, every other value is negated (formulon `subnormal_flush_ops`) — is written three times
in the generated references: `signedArithmetic.ts`, `cancellingFormulas.ts` and
`test_arithmeticOrder.ts`. A fourth copy, or a correction to one, would drift.

## Change

`tests/engine/excelUnaryMinus.ts` holds the zero-test threshold, the zero test and the unary minus,
written from the recorded Excel answers (no engine import). The three references import it; each
keeps its own handling of errors around it.

`tests/engine/test_excelUnaryMinus.ts` keeps what the throwaway differential harness established:
the recorded Excel answers, and agreement with the engine's `unaryMinus` over generated inputs
around the zero test (ulps around 2^-1026, the smallest normal and the smallest subnormal, both
signs, ±0, ±Infinity, NaN, random subnormal and normal values).

## Proof (behaviour-preserving)

- Differential: the three old functions, copied verbatim, beside the helper over generated inputs
  (the band around 2^-1026 by ulps, ±0, subnormals of both signs, normal values, NaN, ±Infinity),
  comparing with `Object.is`.
- The three affected suites on fixed seeds, old tree vs new tree: identical pass/fail.
