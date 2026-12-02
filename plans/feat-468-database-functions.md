# feat: database functions (part of #468)

## Goal

Add Excel's database functions: DAVERAGE, DCOUNT, DCOUNTA, DGET, DMAX, DMIN, DPRODUCT, DSTDEV, DSTDEVP, DSUM, DVAR and DVARP. Each is `D…(database, field, criteria)`, following Microsoft's pages.

## Rules

- **Database:** a range whose first row holds the labels and whose other rows are the records.
- **Field:** a label written as text, matched without case, or a 1-based column number. A label that isn't there, or a number outside the columns, is `#VALUE!`. DCOUNT and DCOUNTA may leave it out, and then count the records that match.
- **Criteria:** a range whose first row holds labels.
  - Each row below the labels is one alternative; a record matches when it meets every cell of any row (OR across rows, AND across columns).
  - A blank cell sets no condition, so a blank row matches every record.
  - A label may repeat, giving two conditions on one field (`Height >10`, `Height <16`).
  - A label that names a field compares that field's value with the cell's value:
    - a number or logical value matches equal values;
    - text that begins with a comparison operator (`>10`, `<>Apple`, `=Apple`) compares as SUMIFS does;
    - other text matches values that begin with it, as Excel documents (`Apple` also matches `Applesauce`).
  - Computed criteria: a cell under a blank label, or a label that names no field, holding a formula. The formula is calculated once for each record, its relative row references moved down from the first record. A record matches when it answers TRUE (or a number other than 0).
- **Answers:**
  - DSUM, DAVERAGE, DMAX, DMIN, DPRODUCT, DSTDEV(P) and DVAR(P) read the numbers in the field of the matching records.
  - DCOUNT counts the numbers; DCOUNTA counts the cells that are not blank.
  - DGET answers the one matching value: `#VALUE!` when nothing matches, `#NUM!` when several do.
  - An error in the field of a matching record is the answer.

## Reuse

- `parseCriteria` (the SUMIFS family's matcher) for every value comparison. Only the begins-with reading of plain text is the database functions' own.
- The statistics helpers: `computeAverage`, `sampleVariance`, `sampleStdev`, `populationVariance`, `populationStdev`.

## Files

- `src/engine/functions/database-math.ts`: pure rules (the field's column, the criteria matcher, the matching records).
- `src/engine/functions/database.ts`: handlers and registration.
- `src/engine/functions/criteriaShift.ts`: moves a formula's relative row references, for computed criteria.
- `tests/engine/test_databaseFunctions.ts`.
- README: a Database section.

## Tests

- Microsoft's documented examples.
- Error cases: missing field, a DGET with no match or with several.
- Generated properties:
  - DSUM, DCOUNT and DAVERAGE equal SUMIFS, COUNTIFS and AVERAGEIFS for a single criteria row of `=value` / `>n` conditions.
  - A criteria range of several rows answers the sum over the union of each row's matches.
