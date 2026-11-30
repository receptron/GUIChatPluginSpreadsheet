# fix: a range written from its far corner (#318)

`formulaRefs.ts`: `parseRangeEndpoints`, which both `expandRange` and `parseRangeBounds` read
through, puts the top-left corner first (`topLeftFirst`). `C1:A1` is `A1:C1` everywhere, as in
Excel, where every reader read no cells (`SUM(C1:A1)` was 0).

Verification: a differential of the old and new parsers over generated ranges. Every range written
top-left first answers the same, and every reversed one covers the same cells as its top-left form.
Tests in `tests/engine/test_reversedRanges.ts`. The real app was also checked.
