# fix: lookup approximate text ordering ignores case (#199)

`findMatchIndex` used `localeCompare` for approximate lookup ordering, so the
case-sensitive order disagreed with exact lookup matching (#167) and Excel. And
XLOOKUP/XMATCH match modes -1 / 1 only took numbers as candidates, so a text never
found its next smaller or larger neighbour.

- `compareLookupValues` (lookup-math.ts): numbers as numbers, two texts with
  `compareText` (case ignored), FALSE before TRUE, mixed types by their text as before.
- `isNearerOnSide` (lookup-math.ts): whether an item is on the asked side of the
  target and nearer than the best found so far. Candidates are a value beside one of its own
  kind (number, text or logical); a tie keeps the first found, as the old
  `bestDiff` loop did.

Mixed types are deliberately left as they were (Excel orders numbers < text <
booleans); that is a separate question.

Verification: `tests/engine/test_lookupTextOrder.ts` (fails on main). The XLOOKUP
loop was run old vs new over generated number/boolean lists (seeded): no difference for a
number target; a logical target now finds its next FALSE / TRUE, which it never did.
