# Spill range reference `A1#` and ANCHORARRAY (#618)

## Rule

`A1#` is the range the formula in A1 answered into: A1 alone when it answers one value, the cells its
table spilled into when it answers a table. A typed value, a blank, a reference of more than one cell,
or a table that could not spill (#SPILL!) is `#REF!`. The anchor may be computed: a call that answers a
reference (`OFFSET(A1,1,0)#`, `INDIRECT("A1")#`), a choosing call (`IF(TRUE,A1)#`), a bracketed group,
or a name a LET binds.

## Approach

- `src/engine/spillReference.ts` (pure): each `#` that follows an operand (a name or reference
  character, or `)`) is written as `ANCHORARRAY(<operand>)`. The operand is found with the same rule
  postfix `%` uses (`percentOperandStart`). A `#` after an operator, a `(`, a `,` or a `!` starts an
  error value and is left alone; text inside literals is skipped. Runs on the evaluator's literal
  form, after `internalLiterals`.
- ANCHORARRAY joins OFFSET, INDIRECT and TRIMRANGE as a call that answers a reference
  (`referenceCalls.ts`): it is replaced by the reference before the formula is evaluated, or, under an
  IF or LET, its handler follows the anchor through them as TRIMRANGE's does.
- The calculator answers `spillAreaOf(ref)`. It calculates the anchor first, then reads the area that
  calculation recorded (`reach`, already kept per formula for spill probing). A table that could not
  spill is recorded, so it answers null.
- A formula holding `#` after an operand is read as a spill candidate through the same rewrite.

## Verification

- formulon's oracle `dynamic_array.golden.json` (every `#` case) and IronCalc `spill_operator.xlsx`
  (the `#REF!` cases), in `tests/engine/test_spillReference.ts`.
- Behaviour without a spill `#` is unchanged. Proved by a differential run: the old engine (origin/main)
  and the new one over generated three-sheet workbooks whose formulas hold error values and literals
  with `#` and `@`, compared whole. Harvested: the generator (`tests/engine/formulaGenerator.ts`) and
  the property "a formula without a spill `#` is left as written".
- The real app, driving a workbook that uses `A1#`.
