# test: pin the confirm cases left from the #1834 review (part of #1832)

## Scope

The non-blocking test gaps recorded on #1832 from review rounds 8 to 13 of #1834 (`confirm`). The implementation already handles each; these tests make a regression fail. No production code changes.

## Cases

- Refusals: a dataset requiring `table@2` over a `table@1` part; an unknown required extension whose payload is present; a malformed answer refused by `confirm` itself; a repeated confirmation still written conditionally; a confirmation on a derived dataset whose input changed; `headerRows` in `set`.
- What survives a correction: a part's annotations, dataset-wide optional extensions, members (a later member change still makes the dataset stale), unknown names already in `confirmed`, an unknown setting inside `csv`.
- Comparisons: a unit differing only in case, missing values split differently, an empty missing-value list, column `AA` beside `A`.
- Writes: to the ref it verified, whatever the caller does to its ref; the token returned is that of the write.
- Unchecked readings: an empty sheet name or a later part naming a sheet on a CSV; a report made from a dataset-wide workbook reading; an unchecked reading whose member changed; an unchecked report whose input changed.
- The long test-registration callback is split into two functions.

## Verification

Each case's defect was put into the code and the new tests failed on it.
