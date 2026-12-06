# fix: VLOOKUP/HLOOKUP search before reading the index; MATCH's match type and a written table (#811)

Part of #680.

## Rule (from Excel's recordings)

VLOOKUP and HLOOKUP read their arguments in this order:

1. the lookup value: an error is the answer (unchanged);
2. any other argument written in place (not a reference, an array or a call answering a table) that
   calculates to an error, left to right: that error (Excel calculates written arguments before the
   function reads any; IronCalc's `HLOOKUP(M10,C1:G6,1/0)` is `#DIV/0!` for a missing key);
3. range_lookup: an error is the answer as it stands, a referenced one too (unchanged);
4. the table: a value written there is no table: text is `#VALUE!`, a number or logical value finds
   nothing (`#N/A`);
5. the search: a value not found is `#N/A`;
6. only then a referenced column/row index: a cell holding an error is `#REF!`; below 1 `#VALUE!`,
   past the table `#REF!`, as before but now after the search.

MATCH: the lookup value, a written error in a later argument, the match type (a reference to a cell
holding an error is `#REF!`), a value written as the lookup array (as in 4), then the search.

## Change

- `lookupWrittenTable.ts` (new, pure): the answer for a value written where a table goes.
- `referencedError.ts` (from #805): an error read through a reference read as `#REF!` here.
- `lookup.ts`: VLOOKUP and HLOOKUP share one handler in the order above; the table and MATCH's
  lookup array go through the written-table rule; the index and MATCH's match type through the
  reference rule.
- `test_lookupBounds.ts`: the cases that pinned an index outside the table beating a missing key
  (they cited no recording) now expect `#N/A`, as the recorded order gives.

## Proof

- Census old vs new over every golden holding VLOOKUP, HLOOKUP or MATCH: the cases in
  `tests/engine/fixtures/lookup-error-order-excel.json` newly match, none that matched stops.
- Over generated calls (each argument a valid value, an error cell, an error written, text, an
  out-of-range index, a one-cell table, a written scalar table, approximate and exact match,
  wildcards), the new engine equals a model of the order above built from the old engine's pieces;
  the old engine differs from that model.
