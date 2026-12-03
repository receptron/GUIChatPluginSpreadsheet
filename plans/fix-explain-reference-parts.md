# fix: explain shows no part for a union or a reference across sheets (#525)

## Problem

`explain` lists, for a formula that is one call, the call's arguments that are calculations, each
with the value it has alone. A plain reference is left out (its cells are already under "It reads"),
but a union in brackets and a reference across several sheets were listed, each `= #VALUE!`, which
is what they give alone:

    Out!A1 = 11, from =SUM(Jan:Feb!A1). ... Its parts: Jan:Feb!A1 = #VALUE!.

An agent reading it is told SUM's argument is an error while SUM answers 11.

## Rule

An argument that is only a reference is no part of its own, whatever form it is written in: a
cell or range, the same in brackets (`(A1)`), a union (`(A1:A2,B1)`), a reference across sheets
(`Jan:Feb!A1`, `'Jan:Feb'!A1`).

## Where

- `src/engine/threeDReferences.ts`: `isSheetSpanReference(text)`, pure, the same pattern the
  rewrite reads, anchored to the whole text.
- `src/core/formulaParts.ts`: `isCalculation` leaves out what `unionPieces` reads as references and
  what `isSheetSpanReference` matches.

## Verification

- `tests/core/test_formulaParts.ts`: each reference form left out, calculations around them still
  shown (`SUM(Jan:Feb!A1)*2` at the top level, `IF(A1>0,(A1,A2),(A1)+1)`), `isSheetSpanReference`
  both ways, and a generated check that the parts do not depend on the form a reference argument is
  written in (`PARTS_SEED`).
- Main against the branch over generated formulas: only arguments that are references in one of
  these forms stop being listed.
