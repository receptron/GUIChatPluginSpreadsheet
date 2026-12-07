# fix: wildcard criteria and lookups skip error cells (#978)

Part of #680 (blank-element follow-ups: `MATCH("*",…)` matching an error cell).

## Defect

`parseCriteria`'s text match read an error cell as its display text, so `"*"`, `"?*"` and `"#N*"` matched
`#N/A`. It serves the COUNTIF family, database criteria and the wildcard path of MATCH/XMATCH/XLOOKUP/
VLOOKUP/HLOOKUP, so `MATCH("*",…)` found the error and `COUNTIF(…,"*")` counted it.

## Rule

No recorded Excel case covers an error cell under a text pattern. Excel documents `"*"` as matching text;
the formulon reference (calibrated on Mac Excel) states that an error cell matches no criteria but an
inequality, and that a text lookup matches text cells only. So: an error cell equals no text and no
number; only `<>`/`!=` match it. Criteria naming an error (`"#N/A"`, `"<>#N/A"`) are read by
`valueCriteria` and are unchanged.

## Change

`matchesTextOrNumber` (criteriaMatching.ts) answers false for an error value; the inequality is its negation,
so it now matches the error.

## Proof

- Census old vs new over all four targets.
- Old-vs-new differential of `parseCriteria` over generated criteria × cells: every changed answer is an error
  cell, and the new answer is "the criteria is an inequality".
- Permanent generated tests (`test_criteriaErrorCells.ts`, seed printed): the inequality property of
  `parseCriteria`, and COUNTIF / wildcard MATCH over a column with errors answering as over its other cells.
- Mutation: the old matcher fails the new tests.
