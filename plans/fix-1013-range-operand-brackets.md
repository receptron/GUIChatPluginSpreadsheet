# A bracketed reference beside the range operator reads as the reference (#1013)

Part of #680. Excel reads `(A1):B2` and `A1:(B2)` as `A1:B2`, `(A1:B2):C3` as the smallest range holding
both, and `SUM((A1):(B2))` as `SUM(A1:B2)`. On main these answer #VALUE!, 0, or the text `(1):5`.

## Rule

One pure file, `rangeOperandBrackets.ts`: in a formula body, a bracket pair holding nothing but one
reference with no sheet name, standing right beside a `:`, loses its brackets, repeatedly, so
`((A1)):B2` reads too. The pair is left when:

- its `(` belongs to a call (a name right before it);
- the reference or the other operand of that `:` names a sheet: the bracket keeps an unqualified end on
  the formula's own sheet, which `Sheet2!A1:B2` written without it would not;
- it stands inside text.

`readAsExcel` applies it right after spaces beside `:` are closed, so the range chain bounding
(`A1:B2:C3`) and every later reading see the plain range.

## Recorded cases

No golden records a bracketed operand of `:`. The choice follows Excel's documented range operator and is
recorded on #680.

## Proof

- Census old vs new over Mac en-US, Mac ja-JP, Win ja-JP and IronCalc: no case lost.
- Old/new differential over generated ranges with bracketed ends: every changed answer is a bracketed
  reference end now answering as the plain range. Generator and property kept as a permanent test with
  a printed seed.
- Mutation checks on each condition and the wiring.

## Out of scope

A sheet-qualified bracketed operand (`(Sheet2!A1):B2`), a bracketed call (`(OFFSET(A1,0,0)):B2`), and an
unknown name in brackets: they answer as on main.
