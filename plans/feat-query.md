# feat: QUERY, as Google Sheets has it (#394)

## Goal

`QUERY(data, query, [headers])` runs a query in Google's Visualization API Query Language over a table and spills the answer, as in Google Sheets. Excel has nothing like it. An agent fluent in SQL gets filtering, grouping, pivoting, sorting and paging in one call.

## Design

The work is split into pure modules under `src/engine/query/`, and none of them reads the sheet:

- `queryTokens.ts` splits the query into words, numbers, quoted text, backquoted ids and symbols. Any character outside the language fails.
- `queryParse.ts` turns the tokens into a `ParsedQuery`.
  - The clauses must come in Google's order: select, where, group by, pivot, order by, limit, offset, label.
  - Anything else fails, including `format`, `options` and arithmetic.
- `queryTable.ts` prepares the data:
  - It splits off the header rows. When `headers` is left out it guesses them: there is one when the first row is text and some column below it is not.
  - It gives each column the type most of its cells have. A cell of another type is null, as Google documents.
- `queryConditions.ts` handles `where`:
  - Types are checked once, before any row is read: a comparison across types fails, as in Sheets.
  - Each row is then evaluated with SQL's rule for null: a comparison with null is false.
- `queryRun.ts` runs the steps in order: filter, group (sorted by key), pivot, order by (nulls first, stable), offset, limit. It then builds the header row: the label, else the column's header, else `sum Header` for an aggregate.
- `functions/query.ts` is the handler.
  - **Column ids:** the letters of a range argument, starting at its first column; `Col1…` for anything else.
  - **Errors:** a failure inside the modules is a `QueryFailure`, and the handler turns it into `#VALUE!`. Any other exception passes through unchanged.
  - **Empty answer:** an answer with no rows and no header row is `#N/A`, as in Sheets ("Query completed with an empty output").

## Not supported (README lists them)

- Arithmetic and scalar functions in any clause.
- `format`, `options`, and the `datetime` and `timeofday` literals.
- More than one pivot column.
- An aggregate in `order by` of a pivot query.

## Tests

`tests/engine/test_query.ts` covers:

- **Each clause**, including headers (given, guessed, absent), the column ids, mixed-type columns, null handling, `like` and `matches`, and pivot.
- **Malformed and ill-typed queries**, which give `#VALUE!` and never throw.
- **Generated properties**, with a printed seed:
  - The row count of `select * where A > k` equals COUNTIF.
  - `order by` returns a permutation of the rows, in order.
  - The group sums equal SUMIF.
  - `limit` and `offset` return a slice.
