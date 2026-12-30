# test: assertions left from the reviews of #1860 and #1865 (part of #1832)

- `tests/core/test_dataDescriptionConfirm.ts`:
  - the preservation test also asserts the correction took (the unit became USD);
  - the repeated-confirmation race asserts the write was conditional on the first confirmation's token, so the conflict comes from the race and not from a wrong token.
- `tests/core/test_table1Cells.ts`:
  - the cannot-tell import asserts `importData` and `readVerified` each asked the check;
  - the mixed-reading case also covers a part's sheet absent beside a dataset-wide one present.

Each was checked by putting its defect into the code: a correction's values ignored, the write conditional on another token, `importData` not asking the check, only the first reading's sheet compared.
