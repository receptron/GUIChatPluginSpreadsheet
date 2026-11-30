# fix: IF, IFERROR and IFNA with one value deciding (#324)

#293 lifted IF over every array in its arguments, so `=IF(FALSE,SORT(A1:A2),1)` spread over SORT's
shape (and, written in A1, recorded a circular reference). Excel evaluates IF element by element
only when the condition is an array; otherwise it answers the chosen branch whole.

`registry.ts`: IF, IFERROR and IFNA (`CHOOSING_FUNCTIONS`) are lifted over every argument only when
their first argument holds an array. Otherwise their handlers answer the chosen argument whole
(`answerArgumentWhole`, through `evaluateValue`), and the evaluator lets that table through
(`answersChosenArgument`). `CALL_NAMES.answersTable` still counts such a call as a possible table when
any argument holds one, so `SUM(IF(c,range,0))` and `IF(...)*2` read it whole.

Verification: a differential of IF / IFERROR / IFNA over generated conditions and values. Every
change has a single-value condition and an array value, and goes from spread to whole. Tests:
`tests/engine/test_ifChosenBranch.ts`.
