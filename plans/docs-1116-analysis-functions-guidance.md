# Model guidance names the pandas-style analysis functions (#1116, part of #551)

## Change

- `SYSTEM_PROMPT` gains one sentence after the Google Sheets one (#1073): the analysis functions, in three groups, are summary functions (DESCRIBE, VALUECOUNTS, CORRMATRIX, GROUPBY, PIVOTBY), series functions (CUMSUM, CUMPROD, FILLNA, INTERPOLATE, DIFF, PCTCHANGE, ROLLING, SHIFT, RANKS, EMA, ZSCORE, OUTLIERS, AUTOCORREL, DECOMPOSE) and binning functions (CUT, QCUT). The sentence also carries a few example calls, each written as the README documents its arguments.
- `tests/engine/test_documentedFunctions.ts`: a guard beside the Sheets one pins every one of these names in the guidance. The existing test already checks that every listed or called name is registered.
- A test evaluates each example call in the guidance over a small data table and checks that it answers no error, so an example cannot drift from the function's arguments.

## Not changed

Function behaviour. These functions' agreement with pandas is covered by #1074 and #1075.
