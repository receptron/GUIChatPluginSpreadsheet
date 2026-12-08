# OFFSET of a reference a call answers (#1140, part of #680)

## Problem

OFFSET calls are replaced by the reference they name before a formula is evaluated (`referenceCalls.ts`).
Its reference was accepted only when written as one, so `=OFFSET(INDEX(B1:B2,1),1,0)` was `#VALUE!`,
and an offset off the sheet from such a base was `#VALUE!` where the written base gives `#REF!`. Inside a
choosing call the formula is resolved piece by piece, after the evaluator has followed IF, CHOOSE, INDEX
and XLOOKUP arguments to their references, so the same base worked there, except TAKE and DROP.

## Rule

A reference a call answers is read as the reference written in its place. OFFSET's base is followed
to the one reference it names, by the same reading ISREF, ROW and CELL use (`referenceNamedBy`): INDEX,
XLOOKUP, TAKE, DROP, CHOOSE, IF, IFS, SWITCH, LET, OFFSET and INDIRECT. A base naming an error answers
that error; a base naming no reference, or a union, stays `#VALUE!`.

## Change

- `offsetBase.ts` (pure): OFFSET's base as bounds, through an injected `ReferenceOf`.
- `referenceCalls.ts`: `resolvedCall` and `resolveReferenceCalls` take that reading; OFFSET uses it.
- Callers pass it: the evaluator's resolving pass (`boundReferenceOf`), the OFFSET/INDIRECT handlers and
  `referenceNamedBy` (`referenceNamedBy` itself).

## Out of scope

Whether IFERROR/IFNA answer a reference: they answer the same here as ISREF reads them.

## Verification

- Tests both ways: each reference-answering call as OFFSET's base, in and off the sheet, beside the
  written reference; calls answering values, unions and errors.
- Generated formulas: OFFSET over generated bases and offsets, old vs new; every change explained by
  the rule. Property kept as a test: OFFSET of a call base answers what OFFSET of the reference that call
  names answers.
- Census of recorded cases before and after.
