# Sets and combinatorial enumeration (#1670)

Part of #1675.

## Goal

- Enumeration spills, in Python's itertools order (lexicographic by input position):
  - `COMBINATIONS(items, k)`: `itertools.combinations`, a row per combination, k columns.
  - `PERMUTATIONS(items, [k])`: `itertools.permutations`, k the number of items when left out.
  - `CARTESIAN(list1, [list2], …)`: `itertools.product`, the first list varying slowest, a column per list.
- Set operations, a column: `SETUNION(a, b, [sorted])`, `SETINTERSECT(a, b, [sorted])`, `SETDIFF(a, b, [sorted])` as numpy's `union1d`, `intersect1d` and `setdiff1d`: sorted as SORT sorts (TRUE, the default), or FALSE to keep the order each value is first seen (a then b for the union, a's order for the others).
- Exact counts: `STIRLING2(n, k)`, `BELL(n)`, `CATALAN(n)` as sympy's `stirling(n, k)`, `bell(n)` and `catalan(n)`.

## Rules

- items and the lists are read in row-major order; blank cells are left out; an error cell is the answer; no item at all is `#CALC!`.
- k (and n) are truncated as COMBIN truncates them. k below 1 or above the number of items is `#NUM!`, as COMBIN and PERMUT refuse k past n.
- The number of rows is counted first (COMBIN, PERMUT, the product of the lengths); a result past the sheet (`fitsInSheet`) is `#NUM!` before anything is listed.
- Set operations compare as XMATCH does: text without regard to case (the same collation), a number only by value and never equal to a text, TRUE only TRUE. Each value appears once, as first written. No value left is `#CALC!`.
- STIRLING2, BELL and CATALAN are computed exactly (BigInt). An answer above 2^53 is `#NUM!`; a negative argument is `#NUM!`; STIRLING2 with k above n is 0. STIRLING2 picks its recurrence by whether k or n − k is small, so huge n with k near n still answers.

## Files

- `src/engine/functions/combinatorial-enumeration-math.ts` (pure), `set-operations-math.ts` (pure), `combinatorial-numbers-math.ts` (pure), `combinatorics.ts` (handlers).
- Tests `tests/engine/test_setsCombinatorics.ts`, fixture `tests/engine/fixtures/sets-combinatorics-reference.json` from `tests/tools/generate_sets_combinatorics_reference.py` (Python 3.13 itertools, numpy 2.5.2, sympy 1.14.0).
- README: the function lists and a section. SYSTEM_PROMPT frozen: the sentence goes on #1274.
