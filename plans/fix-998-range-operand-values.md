# A non-reference operand of the range operator answers #VALUE! (#998)

Part of #680. Excel's `:` needs a reference on each side. On main a value there is joined to the
other side's value as text, so `SUM(A1:IF(TRUE,5))` reads `1:5` as the time 1:05, and
`IF(TRUE,1):IF(TRUE,2)` reads `1:2` the same way.

## Rule

One pure file, `rangeOperandValues.ts`:

- `besideRangeOperator` (moved out of `referenceCalls.ts` unchanged) says whether a span of the text
  has a range operator next to it, past spaces.
- `valueBesideRangeOperator(expr, spans)` finds a `:` outside string literals and outside every
  reference span whose operand on one side is a value (number, bracket, text, logical) and on neither
  side a name. A name side is left alone, so an unknown name still answers #NAME?.

The evaluator uses them at the two places the text is rewritten:

1. In the call loop, a call still standing beside a range operator (one no earlier pass resolved to a
   reference: OFFSET, INDIRECT, INDEX, the choosing calls, XLOOKUP, LET) answers #VALUE!, or its
   error when it fails, as Excel reads an operand left to right.
2. Before references are replaced by their values, a value beside a range operator answers #VALUE!.

## Recorded cases

No golden records a non-reference endpoint (only reference-answering IFS/SWITCH/CHOOSE/OFFSET/INDIRECT
endpoints, which keep matching). The choice follows Excel's documented range operator and is recorded
on #680.

## Proof

- Census old vs new over Mac en-US, Mac ja-JP, Win ja-JP and IronCalc: no case lost.
- Old/new differential over generated formulas `<ref>:<endpoint>` and `<endpoint>:<ref>` with endpoint
  calls answering references, values, errors and blanks: every changed answer is a value operand that
  now answers #VALUE!. The generator and the property stay as a permanent test with a printed seed.
- Mutation checks on the rule and both call sites.

## Out of scope

A bracketed reference as an operand (`(A1):B2`, `A1:(B2)`), which Excel reads as a range and the
engine answers #REF! / #VALUE! for.
