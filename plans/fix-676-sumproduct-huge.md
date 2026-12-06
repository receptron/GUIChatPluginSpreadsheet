# fix: SUMPRODUCT and SUMX2MY2/SUMX2PY2/SUMXMY2 over a range covering most of the sheet (#746, part of #676)

## Problem

`=SUMPRODUCT(Sheet2!A1:XFD1048576,Sheet2!A1:XFD1048576)` and `=SUMXMY2(Sheet2!A1:XFD1048576,…)` list
every cell of the range and run out of memory.

## Rule

A place of a range past the sheet (as written and as calculated) is blank (#684, #744).
`getSparseRangeValues` reads such a range as its cells inside the sheet, each at its place, with the
range's width.

- **SUMPRODUCT**: when some argument is a range reaching past the sheet, every argument is read as a
  `SparseGrid` (a table read whole keeps every place). Shapes are compared from size and width
  (`#VALUE!`), then the first error cell in argument order, then the products are summed over the places
  some table keeps a cell at, row by row. A place no table keeps adds a product of +0, which leaves a
  sum unchanged, so the answer is the old one bit for bit (the same products, added in the same order).
- **SUMX2MY2 / SUMX2PY2 / SUMXMY2**: the first error cell in either array, then sizes compared (`#N/A`),
  then `numericPairs` over the places the first array keeps a cell at. A pair with a blank side is never
  numeric, so the pairs and their order are unchanged.

Pure rules: `src/engine/sparseProducts.ts` (no reads), tested in `tests/engine/test_sparseProducts.ts`.

## Left out

An argument that is an expression over a huge range (`SUMPRODUCT((A1:A1048576>0)*B1:B1048576)`): its
table is built as before. A comparison over blanks is not 0 uniformly (`blank>0` is FALSE, `blank=0`
is TRUE), so reading it sparsely needs an element-wise evaluator over sparse tables.

## Verification

- Old-vs-new differential over generated workbooks (`gridReadGenerator.ts` extended with SUMPRODUCT
  and the pairing functions), whole results compared.
- Permanent: `test_gridReadsGenerated.ts` (sparse == padded), `test_hugeGridReads.ts` (time-bounded).
- Census over every oracle golden mentioning a touched function.
