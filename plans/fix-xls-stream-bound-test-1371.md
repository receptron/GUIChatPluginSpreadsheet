# fix: test_xlsStream's bound tests assert what SheetJS is given, not elapsed time (#1371)

## Problem

`tests/core/test_xlsStream.ts` checks the .xls import's refusal bounds by elapsed time against a fixed budget. Under machine load the "opens one within it" half of the array-formula test, a legitimately slow SheetJS parse, passes the budget and the test fails although nothing is wrong.

## What the tests must prove

The import (`src/core/xlsStream.ts`) protects SheetJS from files whose reading grows faster than their size. Each attack test must prove one of:

- the file is **refused before SheetJS is given it** (shared-formula chains, array formulas times formula cells past the bound, too many ExternSheet records, ColInfo spans, CONTINUE pieces);
- the records SheetJS would loop over are **renamed so SheetJS skips them** (MergeCells, Palette), or only the workbook stream is given (a bad property stream).

None of these needs a clock. The time a read takes is a calibration of the bound constants, not a property a unit test can check under arbitrary load.

## Change

Source: `src/core/xlsStream.ts` exports `walkProblem` and its `Walk` counts, unchanged, so each bound's exact edge can be tested on the rule itself. A file's counts move in steps of whole records, so a bound loosened by a single lookup or byte cannot be reached by a file small enough for a test.

Tests:

- Replace `timedOpen` with `givenToSheetJs`: what the import hands SheetJS, or its refusal. Refusal tests assert the refusal; renaming tests assert the given stream holds none of the looping record types, then open it.
- Array-formula bound: the test owns the bound (`LOOKUP_BOUND`, not imported), so moving the source constant either way fails. It checks the exact edge: at the bound the file is given to SheetJS; one formula cell or one array formula past it is refused. A small sheet within the bound is opened with SheetJS.
- A generated, seeded property (`XLS_BOUND_SEED`): workbooks of one or two sheets near the bound are readable exactly when every sheet's arrays × formulas is within the bound, and SheetJS's lookups (each formula cell scanning the array formulas its sheet has read before it, counted from the given stream) stay within it.

- `STATED_BOUNDS` pins the four constants; one test feeds `walkProblem` counts at each bound and one past it; a workbook is built at exactly `MAX_CONTINUED_BYTES` and one byte past.

## Evidence required

Mutate each bound in `src/core/xlsStream.ts` (remove it, `>` to `>=`, raise, lower, move by one row of arrays; remove the ExternSheet, ColInfo and CONTINUE bounds; keep MergeCells) and watch the test file go red each time.

## Other wall-clock tests

Listed on #1371; they test other modules (scanners, regex, CFB loops, numeric budgets) and need source-side counters, so they are out of this PR.
