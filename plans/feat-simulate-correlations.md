# feat: correlated simulation inputs (#1484, part 2)

Part of #1480; closes #1484 with #1500. Simulate drew every input independently; correlation was only
reported between inputs and results. A request may now give `"correlations": [{"cells": [a, b], "rho": r}]`.

## Method

Iman and Conover (1982), the rank method risk tools use: each correlated input keeps exactly the draws numpy's
`RandomState(seed)` gave it, and only their order across trials changes.

1. Scores: van der Waerden's normal scores, arranged by each input's own draws' ranks. Nothing more is taken from
   the stream, so a run stays reproducible and inputs without correlations are untouched.
2. Target: the matrix of the asked rhos over the named inputs, each turned into the scores' Pearson correlation
   that gives that Spearman correlation for normal scores, 2 sin(πρ/6); 0 for pairs not given.
3. T = S · (Q⁻¹)ᵀ · Pᵀ with P, Q the Cholesky factors of the target and of the scores' own correlation; each
   input's sorted draws are placed by the ranks of its column of T.

Refused: a cell that is not an input, a pair of one input, a pair given twice, pairs whose matrix is not positive
definite, and fewer trials than the scores can be factored with.

## Ground truth

The issue's: the Spearman correlation of the draws within tolerance of the target. A seeded generated test
draws random consistent targets over several families and trial counts and checks |drawn − asked| shrinks as
1/√n; each input's draws stay numpy's as a multiset (numpy's draws themselves are pinned by #1500's fixture).
Requests without correlations give the same reply as before (old-vs-new harness).
