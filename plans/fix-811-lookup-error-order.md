# fix: VLOOKUP/HLOOKUP search before reading the index; MATCH's match type and a written table (#811)

Part of #680.

## Rule (from Excel's recordings)

VLOOKUP and HLOOKUP read their arguments in this order:

1. the lookup value: an error is the answer (unchanged);
2. the table: a reference, an array or a call answering a table is searched; a value written there
   is no table: text is `#VALUE!`, an error is itself, a number or logical value finds nothing (`#N/A`);
3. range_lookup: an error is the answer as it stands (unchanged);
4. the search: a value not found is `#N/A`;
5. only then the column/row index: a reference to a cell holding an error is `#REF!`, an error
   written in place is itself, below 1 `#VALUE!`, past the table `#REF!` (as before, but now after
   the search).

MATCH: the lookup value first, then the lookup array (a written value as in 2), then the match type,
where a reference to a cell holding an error is `#REF!`.

## Change

- `lookupWrittenTable.ts` (new, pure): the answer for a value written where a table goes.
- `referencedError.ts` (from #805): an error read through a reference read as `#REF!` here.
- `lookup.ts`: VLOOKUP/HLOOKUP read the index after the search; the table and MATCH's lookup array
  go through the written-table rule; the index and MATCH's match type through the reference rule.

## Proof

- Census old vs new over every golden holding VLOOKUP, HLOOKUP or MATCH: the cases in
  `tests/engine/fixtures/lookup-error-order-excel.json` newly match, none that matched stops.
- Differential over generated calls, each argument a valid value, an error cell, an error written,
  text, an out-of-range index, a one-cell table, a written scalar table, approximate and exact match
  and wildcards: every changed answer is explained by the order above.
