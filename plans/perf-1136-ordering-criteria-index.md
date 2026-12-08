# An order index for ordering criteria (#1136, part of #559)

## Problem

`SUMIFS(B$1:B$n,A$1:A$n,">"&A{r})` per row (the `columnFormulas` bench shape) lists and tests every row
of the range for every formula: the criteria index (`criteriaIndex.ts`) answers equality only, so an
ordering criteria is a scan, and a criteria formula per row is quadratic in the rows.

## Rule

`src/engine/criteriaOrderIndex.ts` (pure), built once per read of a range of stored texts and numbers
(`valueOnlyRange`, next to the equality index):

- the number cells sorted by value, the row breaking ties; declined when one is not finite;
- the cells holding text other than "" sorted by `compareText`, the row breaking ties.

It answers what `parseCriteria` matches, read by the new `orderingCriteria` (criteriaMatching.ts) from the
same operator, target number and unsettled-text rules:

- `>`, `>=`, `<`, `<=` against a number: a tail or head of the number order (#1045: number cells only);
- the same against text: a tail or head of the text order;
- `<>` against a number: every row but the span of equal numbers;
- an unknown operator (`=>`) or an unsettled text (`">="`, `">TRUE"`): nothing.

Uses:

- `candidateRows` names those rows for every criteria function, as the equality index does; each is still
  tested by the matcher;
- COUNTIF and COUNTIFS with one condition take the count from the span;
- SUMIF and SUMIFS with one condition take the sum from running totals of the value range in the sorted
  order — only when adding in another order cannot round: every number whole, their sizes adding up within
  the exact integers of a double, and no error in the value range. Otherwise they sum the rows as before.

## Proof

- Old/new differential (`calculateWorkbook` JSON compared whole) over the new
  `tests/engine/orderingCriteriaGenerator.ts` and the existing generators.
- Permanent tests: `test_criteriaOrderIndex.ts` (the index against `parseCriteria` over generated cells and
  criteria, counts, sums against the row-order sum, declines in both directions); `test_orderingCriteriaGenerated.ts`
  (each generated criteria formula answers as with its ranges read through `INDEX(…,0,1)`, which no index sees).
- Full suites, single-sheet census old vs new on the four targets, `yarn bench` old vs new, mutation check.

## Left out

Several conditions (each still narrowed by the shortest candidate list), AVERAGEIF(S) / MAXIFS / MINIFS
aggregates from the index, and ranges holding blanks, logicals or errors (not indexed, as for equality).
