# fix: an expression over a range reaching past the sheet evaluates each blank element once (#827)

Part of #676.

## Problem

`SUMPRODUCT(--(A1:A1048576="x"),B1:B1048576)` and other expressions over a range reaching far past the
data evaluate one formula per element (`arrayEvaluation.ts`), so time follows the height written.

## Rule

- An element's value depends on its pieces: a range's cell (written as a reference to it), or a value
  from a constant or a call. Where every range piece is a cell blank past the sheet and the other
  pieces are written alike, the element formulas differ only in which blank cell they name.
- That difference cannot change the answer when the text around the operands reads cells only as
  values: operators, literals, single cells, sheet names, and an allow-list of value functions. It can
  when the text holds a function of the reference (ROW, COLUMN, CELL, OFFSET), a volatile function, a
  name or user function, or a reference operator (`:`, a space between references, a comma in grouping
  brackets). Those keep evaluating every element.
- An element with a range's cell inside the sheet is evaluated on its own, as now.
- Only tables of at least `SHARED_ELEMENTS_FROM` elements share; smaller ones keep the exact old path.
- The sharing starts after the whole-cell #SPILL! refusal check, so that path reads what it read before.

## Files

- `src/engine/blankAlikeElements.ts` (pure): the text check and the sharing key.
- `src/engine/arrayEvaluation.ts`: `sharedElements` wraps the element evaluation of a large table.

## Verification

- Old-vs-new differential over generated sparse sheets and generated expressions (comparisons,
  arithmetic, `--`, ISBLANK, IF, N, text, error cells, mixed sizes, refused shapes), whole
  `calculateWorkbook` results compared; old tree = `origin/main`.
- Permanent: pure tests both ways; a generated test comparing each formula over the sheets as written
  with the same sheets padded with blank cells (dense path as oracle); a timing-bounded test for
  full-height shapes.
- Full engine suite, fixtures, and census over goldens mentioning SUMPRODUCT.

## Left out

A full-width expression still builds one cell per place (out of memory); needs a sparse table.
