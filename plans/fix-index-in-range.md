# fix: INDEX at an end of a range (#380)

## Problem

`SUM(A1:INDEX(A1:A3,3))` was 0: INDEX answered its cell's value, so `A1:<value>` was no range. In Excel INDEX answers a reference and `:` joins references; `A1:INDEX(A:A,COUNTA(A:A))` is the classic growing range.

## Fix

`resolveReferenceCalls` (referenceCalls.ts), which replaces OFFSET and INDIRECT calls by the reference they name (#323), also replaces an INDEX call beside the range operator by the cell it picks, when it reads a written reference and picks one cell (`indexReference`, `resolveIndexRanges`). INDEX's position rules are `resolveIndexArea`'s, as INDEX's handler uses; an error position writes the error. A range left with the same sheet on both ends (`S!A1:S!A2`) is written with it once. INDEX picking a whole row or column, reading an array, or not beside `:` is left as written.

## Tests

`tests/engine/test_indexInRange.ts`: each form, sheets, errors, INDEX elsewhere unchanged, and a generated check against OFFSET (seed printed).
