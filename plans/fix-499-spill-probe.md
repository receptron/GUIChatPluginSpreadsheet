# A spill probe that reads a cell still being calculated (#499)

## The defect

When a read needs cells that a table above and to the left could spill into, `ensureSpillsReaching` (calculator.ts) calculates that formula early. If the formula reads a cell that is still being calculated (the chain that made the read), `resolveFormulaCell` treats the read as a circular reference: it answers 0 and the probed formula keeps the answer built on it.

The traced second pass finds no loop, because a probe is not a read, so the first pass's answers are kept. `=INDEX(A1,1)` in A3, between `A1 =A2`, `A2 =A4` and `A4 4`, answers 0.

## The rule

A probe that reads a cell being calculated outside the probe has no answer yet. Everything the probe changed is undone:

- the cells it calculated, and their answers;
- what it spilled;
- the errors it reported;
- the loop flag it raised.

The formula is calculated again later, in its normal turn, when the cell it reads has its answer. Until the blocking cell finishes, the formula is not probed again.

A probe that closes a loop of its own (a cell of the probe reads itself) is kept, as now.

## A real loop through a spill

A read that went ahead without such a formula's table is remembered: the reading cell and the area read. When that formula later spills onto the area, the reader depended on the table and the table on the reader. That is a loop:

- the loop flag is raised;
- in a traced calculation, the reader is recorded as reading the formula, so the loop pass gives its cells #REF!, as every loop does (#471).

## Where

- `spillProbe.ts` (new, pure):
  - which cells a probe was blocked by;
  - whether a table's cells reach an area read;
  - a journal of undo steps, kept only while a probe runs.
- `calculator.ts`:
  - the probe;
  - undo steps at the writes (`writeCalculated`, the answer of a formula cell, `evaluated`, `spilledCells`);
  - the check when a table is placed.
- `readTrace.ts`: a read noted for a given reader.
- `openSheetTypes.ts`, `rangeReading.ts`: a read passes its area's top-left as well as the corner it reaches.

## Tests

`tests/engine/test_spillProbe.ts`:

- the reported sheet, verbatim, and its variants (OFFSET, LET, INDIRECT, XLOOKUP);
- no circular error reported;
- a real loop through a spill answering #REF! on its cells;
- the pure helpers, both ways;
- a generated check: random chains of formula cells with candidate formulas between them answer what the same sheet answers with every probe-prone formula wrapped so it cannot spill, or the loop answer when there is a loop.

## Left out

- A probe that opens another sheet: that sheet's opened grid is not undone. Only this sheet's state is.
