# Fix #454: an empty cell a choosing call answers reads as empty

## Problem

With D1 empty, `=IF(TRUE,D1)&"!"` is `0!`, where `=D1&"!"` is `!`. The same holds for IFS, IFERROR,
IFNA, CHOOSE and SWITCH, and for every reader that tells an empty cell from 0: `&`, `=""`, LEN,
ISBLANK, COUNTBLANK, ISREF.

## Root

In Excel these functions answer the reference they choose. Here they answer that reference's value,
and an empty cell's value is 0, so the emptiness is lost before any reader sees it. The engine already
reads an empty cell written directly as empty in each of those places.

## Fix

- `src/engine/blankChoice.ts` (new, pure; evaluation and emptiness injected): the empty cell a
  choosing call answers, as its reference, through nested choosing calls. IF, IFS, CHOOSE and SWITCH
  choose with `chosenAnswer` (unionCalls.ts); IFERROR and IFNA by their first argument's value.
  A call none of whose arguments is an empty cell's reference is not evaluated at all.
- `evaluator.ts`:
  - in an expression, such a call is written as the reference, so the existing reading of an empty
    cell applies (`&`, comparisons, arithmetic);
  - as an argument of a function that evaluates all its arguments, it is handed over as the
    reference, so LEN, ISBLANK, COUNTBLANK and the like read it as written directly. The choosing
    functions and LET evaluate their arguments as they need them and are left alone.
- A cell whose whole formula is the call still shows 0, as in Excel.

## Scope

- Only an empty cell changes. A filled cell chosen through these calls still reads as its value,
  which is the same in an expression; as a function argument Excel would read it as a reference
  (`ROW(IF(TRUE,A1))`), which is left for a separate issue.
- LET, INDEX and XLOOKUP also answer references in Excel; not changed here.

## Tests

`tests/engine/test_emptyThroughChoice.ts`: the issue's cases, each reader, nested calls, a cell whose
formula is the call (0), a filled cell unchanged, and a generated property: a choosing call that picks
a reference answers, inside an expression or as an argument, as the reference written directly.
