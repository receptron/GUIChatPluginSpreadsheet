# fix: database functions read a call's blank elements as blank cells (#984)

Part of #680 (blank-element follow-ups: database functions' criteria with blank elements/cells).

## Defect

A D-function's database or criteria given as a call was read with its blank elements as 0
(`getRangeGrid` evaluates the call at the boundary). So a blank criterion meant "equals 0", which made
`DSUM(A1:B5,"v",EXPAND({"k"},2,1,))` 10 rather than the total. A blank record field was 0, so
`DCOUNTA(TAKE(A1:B5,5),"k",VSTACK("k","<>"))` counted the blank records. The same tables given as ranges
were read with blank cells.

## Rule

A blank element stands for a blank cell (blankElement.ts). Excel documents that a blank criteria cell sets
no condition, and the formulon reference skips a blank criterion as an omitted predicate. No recorded golden
passes a call as the database or criteria, so this follows the documented blank-cell rule.

## Change

- `database.ts` `gridOf`: a call's table is read keeping blank elements. Each one becomes "", the blank cell a
  reference's grid holds, for both the database and the criteria.
- `database-math.ts` `valueTest`: a blank element sets no condition, as "" does. It used to be read as 0; the
  table read no longer passes one, so this keeps the pure rule right for any caller.

Left as it was: producers that don't keep a range's blank cells themselves (VSTACK, IF, SORTBY of a range).

## Proof

- Census old vs new over all four targets.
- Old/new differential (generated databases and criteria × ten D-functions × fields × database and criteria
  forms): every changed answer equals the same function with each blank-keeping producer replaced by the
  range it takes. No answer changed where neither argument is a blank-keeping producer.
- Permanent tests `test_databaseBlankElements.ts`:
  - Fixed cases.
  - valueTest over a blank element.
  - A generated check (seed printed): each function over TAKE of the ranges answers as over the ranges.
- Mutation: each decision inverted fails the new tests.
