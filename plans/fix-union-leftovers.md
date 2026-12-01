# The rest of a union's readings, as Excel answers (#363)

## Problem

After #419, a union of references was read only by the value-list functions, INDEX's area_num and AREAS. Everywhere else it answered as the text `"1,10"` or a stray number:
- `=ROWS((A1:A2,B1))` was 2;
- `=SUMPRODUCT((A1:A2,B1))` was 0;
- `=(A1,B1)` was `"1,10"`;
- a union that LET, IF or CHOOSE answers (`=COUNT(LET(x,(A1,B1),x))`, `=SUM(IF(TRUE,(A1,B1)))`) was 0 or `#VALUE!`.

## Design

- **Evaluator:** a formula that is nothing but a union (perhaps in brackets) is `#VALUE!`. Every function that evaluates a union as one value (SUMPRODUCT, LEN, a cell's whole formula) answers `#VALUE!`, as Excel does.
- **ROWS and COLUMNS:** a union is `#REF!`.
- **`unionCalls.ts`** (pure, with `evaluate` injected): `unionAnsweredBy` gives the union a LET, IF or CHOOSE call answers. For LET, the names are written into its calculation. For IF and CHOOSE, the branch their condition or index picks is used. Only the condition or the index is evaluated.
- **`unionArguments.ts`:** the one-pass rewrite also reads a whole reader argument that is a call, through an injected `answer`, and writes its union as areas. The evaluator passes `unionAnsweredBy` with its own evaluation.

## Tests

`tests/engine/test_unionAnswers.ts`:
- the readings above, and the readers that already took a union, unchanged;
- `unionAnsweredBy` evaluating only the condition;
- a generated check: a reader over `IF(c, union, other)` answers as over the branch `c` picks.
