# fix: a typed call of an engine name answers #NAME? (#989)

Part of #680 (candidate from earlier census work).

## Defect

The engine writes calls of its own functions while it rewrites a formula: `ARRAY.BLANK()`, `LAMBDA.OMITTED()`,
`LAMBDA.APPLY(...)`, `LET.VALUE(n)`, `LAMBDA.CALLED(...)`. A formula that types one runs it: `=ARRAY.BLANK()` is 0,
`=LAMBDA.APPLY(LAMBDA(x,x+1),2)` is 3, `=LET.VALUE(1)` is `#REF!`. Excel has no such functions and answers `#NAME?`,
as the engine already does for any unknown name.

## Recorded decision this supersedes

#680 recorded (#903) that a typed `=ARRAY.BLANK()` answers 0, as the other engine calls did when typed, and that
rejecting typed engine names would be a separate change covering all of them. This is that change; it takes the
recommended option (Excel's answer) and is recorded on #680.

## Rule

`src/engine/typedInternalCalls.ts`, pure: in the formula as typed, before the engine's own rewriting, each call of an
engine name (any case) is written `#NAME?`, the whole call with its arguments, as Excel reads a call of an unknown name.
So it is caught by IFERROR/ISERROR, skipped in an IF branch not taken, and never reached through a LET name spelt
like a renamed call. The engine names are the existing `ENGINE_NAMES` (`boundNames.ts`), read through `isEngineName`.

A formula without a `.` holds no engine name and is returned untouched without being cut into tokens.

## Proof

- No golden formula (Mac en-US, Mac ja-JP, Win ja-JP, IronCalc) contains such a call: the rule leaves every one as
  written, so the census of old and new cannot differ.
- Old/new differential over generated formulas mixing typed engine calls (any case, any arguments) with ordinary
  formulas that make the engine write those calls itself (LET, LAMBDA, MAP, ISOMITTED, blank elements, text holding
  the names), inside IFERROR, IF, ISERROR, `&`, LET, SUM: every changed answer is a formula typing an engine call, and
  each such formula answers as the same formula calling an unknown name.
- Permanent tests: the rule in both directions, the invariant its shortcut relies on, formulas for every name, the
  engine's own use still working, and the generated comparison with a printed seed.
- Mutation check on the rule, the name set and the wiring.
