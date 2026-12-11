# feat: QUERY arithmetic, scalar functions and the format clause (#1536)

Part of #1522.

## Problem

`select A, C*2`, `select year(D), sum(C) group by year(D)`, `select month(D)+1 …`, `select upper(A)` and
`select A, C format C '#,##0.00'` all answer `#VALUE!`. The parser takes only columns and aggregates.

## Ground truth

Google Visualization API Query Language reference (https://developers.google.com/chart/interactive/docs/querylanguage):
select items "can be column identifiers, or the output of aggregation functions, scalar functions, or operators";
`+ - * /` on numbers, "Division by zero returns null"; `month()` is 0-based, `quarter()` 1-based, `dayOfWeek()` 1 for
Sunday; `dateDiff` uses only the date parts; group by, pivot and where take scalar functions, not aggregations; a
scalar function's default label wraps the column's (`year(StartDate)`). The format clause sets formatted values and
keeps the values.

## Design

- `queryExpressions.ts` (pure): the expression type, type checking, evaluation with a hook for what a part is worth
  (a row's cell, or a group's key and aggregate), the scalar functions and the headers.
- Parser: expressions with `*`/`/` before `+`/`-`; a bracket in `where` is a condition when it reads as one, else an
  expression; `format` after `label`.
- Run: group keys, pivot and order by are expressions; a grouped query reads an item from its keys, aggregations and
  literals.
- A date is a serial number in this engine, so the date functions take number columns; `toDate` gives the date part
  of a serial (Google's millisecond-epoch reading of a number does not apply).
- `now()` is the serial NOW answers.
- `format` keeps the values; showing the pattern in the spill is not possible (a spill carries one format per formula),
  so it is documented as not shown.

## Verification

- Queries of the old grammar: old and new code over generated tables and queries, every answer and refusal equal.
- Date functions against JavaScript's calendar over generated serials; expressions against the clauses they spell
  (`sum/count` = `avg`), with a printed seed.
- Through `=QUERY(...)`, the issue's example.
