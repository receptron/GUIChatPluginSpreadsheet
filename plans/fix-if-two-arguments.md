# fix: IF with two arguments (#289)

IF was registered with `minArgs: 3`, so `=IF(A1>10,"High")` was `#ERROR!`. Excel's value_if_false
is optional: left out, IF answers FALSE. Written empty (`IF(c,1,)`), it answers 0 (#288).

Change: `minArgs: 2`, and a left-out value_if_false answers FALSE. Tests:
`tests/engine/test_ifTwoArguments.ts`.
