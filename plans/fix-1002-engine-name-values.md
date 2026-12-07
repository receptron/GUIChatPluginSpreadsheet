# An engine name typed without a call reads as an unknown name (#1002)

Part of #680. ARRAY.BLANK, LAMBDA.OMITTED, LAMBDA.APPLY, LET.VALUE and LAMBDA.CALLED are names the engine
writes for itself. #995 reads a typed call of one as #NAME?, as Excel reads a call of a name no function
has. A name typed alone still reached the engine's function: `MAP({1,2},LET.VALUE)` answered #REF!,
`BYROW({1;2},LAMBDA.APPLY)` #SPILL!, where an unknown name (`MAP({1,2},FOO.BAR)`) answers #VALUE!.

## Rule

`typedInternalCalls.ts`, the same pure reading as #995 (renamed `withTypedInternalNamesUnknown`): an
engine name typed alone is written `#NAME?`, the error an unknown name evaluates to; a call is still
written `#NAME?` whole, exactly as before. A name beside `!`, `[` or `]` (a sheet name, a name scoped
to a sheet, a table column) is left as written.

## Recorded cases

No golden holds an engine name, and none passes an unknown name to MAP/BYROW/REDUCE. The recorded
neighbours (`BYROW(B1:D3,A2)` with A2 holding `NA()`, `MAKEARRAY(2,,B1)`, Mac ja-JP / en-US) answer #VALUE!
for a function argument that is an error or not a function, which is what the engine answers for an
unknown name and now for the engine names. Recorded on #680.

## Proof

- The rule leaves every golden formula (Mac en-US, Mac ja-JP, Win ja-JP, IronCalc) as written, so the
  census of old and new cannot differ.
- Old/new differential over generated formulas: every change of the pure rule is an engine name typed
  alone written `#NAME?`; every changed answer comes from such a formula.
- Permanent tests: the rule in both directions, every engine name typed alone in MAP / BYROW / REDUCE /
  LET / alone / ISERROR against an unknown name, and the generated comparison (now with names typed
  alone and in function places) with a printed seed.
- Mutation checks on the new branch, the qualifiers, the space skipping and the wiring.

## Out of scope

`LET(LET.VALUE,1,LET.VALUE)`: Excel accepts LET.VALUE as a name of one's own, the engine refuses it
(#NAME?) before and after this change.
