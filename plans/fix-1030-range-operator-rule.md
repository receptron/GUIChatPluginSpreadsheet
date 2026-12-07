# Range operator: one rule for what is a range (#1030, part of #680)

## The rule

Excel's range operator `:` reads the operands of a range chain left to right, and **the first operand that is not a
reference decides the answer**:

- an error is the answer (`A1:#N/A` is #N/A);
- any other value makes the range #VALUE!: a number, text, a logical, an array, or a calculation
  (`A1:5`, `A1:"x"`, `A1:(B2+1)`, `(A1+0):B2`, `C3:B3:(5)`); a bracketed calculation is evaluated first, so its own
  error is the answer when it has one (`A1:(1/0)` is #DIV/0!).

When every operand is a reference (a cell, two rows or two columns, perhaps sheet-qualified or a span of sheets,
perhaps in brackets) the answer is the area they bound. A call or a name is known only once evaluated, so it decides
nothing until then: a call answering a reference is that reference, one answering a value is a value.

This is the documented operator; no recorded golden holds a non-reference operand (#1009's decision), so no recorded
answer may change.

## One classifier

`src/engine/rangeOperands.ts` (pure, over formula tokens) finds every range chain and says what each operand is:
`reference`, `literal`, `error`, `calculation`, `call` or `name`, whether it names a sheet, and what a written end is.
Rows and columns pair as Excel's areas do (`1:3` is two rows; a lone `5` beside a cell is a number).

The places that decided this from text by themselves now ask it:

| Place | Before | Now |
|---|---|---|
| `rangeOperandValues.ts` (evaluator) | its own regexes for numbers, logicals, bracketed values, row ranges | `decidedRange`: the first chain outside a call's arguments whose deciding operand is a value or error |
| `rangeOperandBrackets.ts` (formula reading) | its own chain walk and "one reference" test | a bracketed operand the classifier calls a reference loses its brackets unless the chain names a sheet |
| `cellReferenceArgument.ts` (aggregates) | its own cell / sheet-prefix regexes | `wholeReference`, every end a cell, no brackets |
| NPV / IRR / MIRR | `arg.includes(":")` sends the argument to the range reader | `readsAsRange` (`functions/cashFlowArgument.ts`): a whole reference, a union or a table; anything else is evaluated |
| `answersTable` (registry) | any array operand made a table, `A1:5` included | a chain with an operand that is no reference (a value, an error, or a call still to answer) is evaluated, not read as a table |

The evaluator asks at three moments, all the same question: when a formula is entered (so a function that reads its
argument without evaluating it, such as ROWS, still meets the rule), before each call is evaluated (a value to the
call's left decides first), and once the calls are written in (a call's answer is now an operand), before an error
written among the operands is taken, since the range is read first.

Before the formula is read, a choosing call (IF, CHOOSE, …) or an INDEX beside `:` is written in as the reference it
answers, an area as well as a cell (`A1:IF(TRUE,B2:C3)` reads `A1:B2:C3`); INDEX over a whole row or column still
follows only one cell, so no whole line is built cell by cell. Once written in, the chain is all references and is read
as a range wherever it stands.

During evaluation, a call standing beside `:` is written in as the reference it answers (OFFSET, INDEX, and IF / CHOOSE / … through
`chosenAnswer`) and the formula is read afresh; one answering a value is evaluated as before. While a range waits on
such a call, the formula is not read as an expression over arrays, which would read the call's value instead.
`chosenArgument.ts`'s own reference reader takes a reference call only when the text is that one call
(`OFFSET(C3,0,0):IF(TRUE,5)` is a range of two operands, not an OFFSET).

## Changed answers (each by the rule)

- `(A1+0):B2`, `A1:(B2+1)`: #VALUE! (were read as a time).
- `ROWS(C3:B3:(5))`, `ROWS(C3:B3:5)`, `ROWS((A1+0):B2)`: #VALUE! (were 1).
- `IRR(A1:5)`, `IRR(IF(TRUE,5):B2)`, `MIRR(A1:5,…)`: #VALUE! (were #NUM! / #DIV/0! from reading nothing).
- `NPV(0.1,IF(TRUE,5):B2)` stays 0, now for the right reason: the argument evaluates to #VALUE!, and NPV leaves an
  error value written as an argument out (its documented rule, unchanged here).
- An aggregate given `1:Sheet2!B2` evaluates it (a lone `1` is a number): #VALUE!.
- Bracket dropping no longer keeps brackets because another operand is a value (`(A1):(5)` reads `A1:(5)`); the answer
  is the same, since the value decides either way.

## Left out

- (c) a reference-answering call beside a sheet-qualified end (`SUM(OFFSET(A1,0,0):Sheet1!B2)`,
  `SUM(IF(TRUE,A1):Sheet2!B2)`): the classifier sees both operands as references; what is wrong is that the call's
  answer is written in without its sheet, so `A1:Sheet1!B2` is misread afterwards. That is the substitution's sheet,
  not this rule, and is a separate change that can be reverted on its own.

## Verification

- Census old vs new on Mac en-US, Mac ja-JP, Win ja-JP and IronCalc: no recorded case lost.
- Old/new differential over generated range expressions (references, calls answering references or values, literals,
  brackets, calculations, sheets, chains; in SUM, ROWS, COUNTA, NPV, IRR, MIRR, INDEX, top level and arithmetic):
  every changed answer is one the rule gives.
- Permanent generated test (`tests/engine/test_rangeOperands.ts` over `tests/engine/rangeOperatorGenerator.ts`,
  seed printed, `RANGE_OPERATOR_SEED=<seed>` reruns one): the engine's answer equals the rule's prediction for each
  generated chain.
- Mutation checks: each decision in `rangeOperands.ts` inverted in turn, the suite run without the new test file.
