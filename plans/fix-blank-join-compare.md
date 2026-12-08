# A blank joined with & before a comparison

## Problem

`=D4&D4=""` with D4 blank answers FALSE; Excel answers TRUE. `&` binds tighter than a comparison, so a blank joins as "" whatever follows the join. Reproduced on the engine: the second D4 is read as 0 because a comparison operator follows it. The same holds for a comparison before the join (`=""=D4&D4`), for every comparison operator, for references through a sheet name, and for a called blank (`IF`, `INDEX`, `OFFSET`) at the joined end.

## Cause

`src/engine/concatOperand.ts` takes a reference as a whole operand of `&` only when the operators on both sides are `&` or the edge of the expression. A comparison operator binds looser than `&`, so it ends the operand as the edge does; the rule treated it as an arithmetic operator.

## Approach

One pure rule in `concatOperand.ts`: an operand stands alone in a join when a `&` is on one side and the other side holds `&`, a comparison operator or the edge. Arithmetic (`+ - * / ^ %`, unary minus) still binds tighter, so a blank there stays 0. Brackets skipped on one side only belong to a group that also holds other text, so on that side the group's own edge is what the operand meets.

## Verification

- Unit tests of the rule in both directions: every comparison operator on either side, chained joins, brackets, sheet names; arithmetic neighbours stay false.
- Engine cases from the issue, through a sheet name and through `IF` / `INDEX` / `OFFSET`.
- Old against new over generated formulas, every changed answer explained by the rule; the generator and the property kept as a permanent test.
- Census of the recorded Excel goldens with `&` before and after: none newly failing.
