# fix: a blank array element compares as a blank cell (#932)

Part of #680. Follows #903 (blank elements read as text), #892, #838.

## Problem

`=INDEX(A1:A3,{2})=""` is FALSE with A2 blank, where Excel gives TRUE, as it does for `=A2=""`.
The same holds for `=SORT(A1:A3)=""` on the blank element and for `=FALSE`.

## Rule

A blank element standing as a whole side of a comparison compares as a blank cell does. Excel's rule,
already in `blankOperands.ts` for a blank reference, is: beside a number it is 0, beside a logical it is
FALSE, beside text it is "" (`withBlankSides`). That rule is reused unchanged.

## Change

- A call whose value is a blank element stays written as its call (`ARRAY.BLANK()`) in the expression
  until the comparison sides are read. `&` standing alone still reads it as "".
- `blankComparisonSides` takes such a side, perhaps in brackets, as blank. A bracketed group holding
  only the call is left as written, as a lone reference is.
- Right after the reference substitution, every remaining written blank element is read as `(0)`, as before.
  A string literal spelling the call is left alone.
- An element of a call taken element by element (`SORT(A1:A3)=""`) is written as that call already
  (#903), so it goes through the same path.

## Left out

- Lookups and criteria (MATCH, XLOOKUP, COUNTIF) matching a blank element: not comparison operators.

## Verification

- census2 old (origin/main) vs new over every golden it runs: none lost.
- Old-vs-new differential over generated producers × comparison readers. Every changed answer must
  be the reader's answer for the blank cell the element stands for.
- Permanent property test: each comparison over a producer answers as over the references its elements
  stand for.
