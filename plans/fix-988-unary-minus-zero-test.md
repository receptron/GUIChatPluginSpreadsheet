# fix: unary minus keeps a value that tests as zero (#988)

Part of #680 (candidate from earlier census work; #886 left it out on purpose).

## Defect

`=-EXP(-720)*2^600` answers a negative number; Excel records it positive (formulon `subnormal_flush_ops /
negation_drops_sign_below_threshold`, Mac en-US, Mac ja-JP, Win ja-JP). At the threshold the sign is kept
(`negation_keeps_sign_at_threshold`). The census counted the case as matching only through its absolute
tolerance.

## Rule

Excel's unary minus leaves a value its zero test reads as zero (`0 <= x < 2^-1026`, as SIGN and truthiness
read it since #886) unchanged; every other value, every negative one included, is negated. `src/engine/unaryMinus.ts`.

## Where the engine negates

1. `arithmeticOrder.ts`: the operator-by-operator answer of an arithmetic expression, which the evaluator takes
   over JavaScript's for every expression it can read. Its unary minus uses the rule.
2. `&` operands ran as JavaScript inside the join. An operand that is arithmetic now joins as the number the
   operator-by-operator reading answers (`joinedArithmetic.ts`).

## What the rule breaks unless the written values change too

Values are written into the expression as text before it runs. A negative value whose size tests as zero was
written `-m`, which the new rule reads as unary minus of `m`, keeping `m`. Such a value is now written `(0-m)`
(`numberOperand.ts`): a subtraction keeps the sign. This is applied where the engine writes a number into an
expression: a cell's value (`renderOperand`), a call's answer (evaluator), an element of a table taken element
by element (`arrayEvaluation.ts`), and a LET name written in place (`unionCalls.ts`). Every other number is
written as before.

## Proof

- Census old vs new over every golden holding a subnormal or the operator files (Mac en-US, Mac ja-JP, Win
  ja-JP, IronCalc): the recorded negation case newly matches on each Excel target; nothing else changed.
- Old/new differential: generated expressions with unary minus over values at the threshold (both signs),
  read bare, through SIGN, IF, `&`, a further unary minus, and handed on through LET, IF, CHOOSE, SUM and MAP.
  An independent reading of Excel's rules decides each answer; every changed answer is the rule's, and every
  new answer agrees with it.
- Permanent tests: the three pure rules in both directions, the recorded answers, one formula per writing
  site, and the generator with a printed seed.
- Mutation check: reverting each site makes a test fail.
