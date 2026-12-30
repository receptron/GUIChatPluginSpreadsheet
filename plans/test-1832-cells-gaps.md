# test: cells check cases left from the #1848 review (part of #1832)

## Change

- `accept` refuses a reading its check could not tell about with a message of its own: "its table@1 reading could not be checked against the file's bytes". It used the message for having no check, which speaks of sheets and of files other than CSV, also for a CSV reading.

## Tests (`tests/core/test_table1Cells.ts`)

- `importData` takes a reading its check cannot tell about; `readVerified` with that check reports it unverified, and with the spreadsheet's check fresh.
- A dataset-wide reading naming a sheet the workbook lacks, beside a part reading naming one it has, is absent (and the description invalid).
- Workbook bytes described as `text/csv`, with CSV settings and no sheet: fresh without a check, as before; invalid with the spreadsheet's check, which finds the file is a workbook.
- The existing too-large-to-open CSV case now asserts the new message and that it does not mention sheets.

Each was checked by putting its defect into the code: import refusing an unknown verdict, an unknown verdict read as fresh, the dataset-wide reading not checked, only one sheet compared, the check not asked for a CSV reading, the old message.
