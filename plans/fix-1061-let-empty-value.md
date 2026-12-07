# LET: a value written empty stands for a blank (#1061)

Part of #680. Related: #645.

## Recorded behaviour (Mac ja-JP, let.golden.json)

`LET(x,,x)` is 0, `LET(x,,ISBLANK(x))` TRUE, `LET(x,,y,2,x+y)` 2. The engine bound the empty text.

## Change

A pure rule, `src/engine/letEmptyValue.ts` (`emptyValueText`): a value written empty (or only spaces)
binds the blank element (`ARRAY.BLANK()`, blankElement.ts). It is 0 where a number is read and shows as 0,
ISBLANK reads it as blank, and it is "" where text is read, as a blank cell is. `bindingFor` in
`let-lambda.ts` asks it first.

## Decisions (unrecorded, the recommended option)

- Text reading: `LET(x,,x&"a")` is `a`, as for a blank cell (the engine answered `a` before too).
- LAMBDA arguments left out keep their own binding (`LAMBDA.OMITTED()`); only LET values change.

## Proof

Unit tests of the rule both ways, the recorded cases as a fixture, a generated check that a LET with an
empty value answers as the same LET bound to an empty cell for readers where the two agree (seed printed),
old/new differential over generated LETs, mutation checks, and the census before and after.
