# Batch 3 of the deferred SYSTEM_PROMPT sentences (Part of #1274)

## Scope

The one sentence batch 2 (#1369) left on #1274: #1366's FFT, IFFT and PERIODOGRAM, plus any sentence posted after
the batch-2 comment (none was).

## Approach

- Check the sentence against main by reading `src/engine/functions/fourier.ts`, its math files and README section,
  and running the functions over `EXAMPLE_TABLE`. Reword what is wrong:
  - PERIODOGRAM spills two columns (frequency, power), one row per frequency, not "frequency and power rows".
  - The proposed `=PERIODOGRAM(B2:B200, fs)` has a placeholder argument and, over a range longer than the data,
    answers `#VALUE!` (a blank cell in the series); the example uses the table's range and a real fs.
  - Write the names as a "functions (…)" list so the guard reads them.
- Add the sentence as its own line right after the numpy calculus sentence; both describe sampled data computed as
  numpy does, and FFT's sentence would make that line hard to read if folded into it.
- Add FFT, IFFT and PERIODOGRAM to `NUMERICAL_FUNCTIONS` in `tests/engine/test_documentedFunctions.ts` (#1366 never
  added them to a guard list, as the freeze required), so they must stay listed and each example must answer.

## Not in scope

- Behaviour changes or README edits.
