# fix: DATE and TIME follow Excel's rules for their parts (#239)

DATE handed its parts to `Date.UTC` as they came: a year from 100 through 1899 stayed that year
(Excel adds 1900; `Date.UTC` itself does so only for 0–99), a year below 0 or from 10000 on gave a
serial instead of #NUM!, and text that is no number read as 0. TIME added up untruncated parts,
answered a negative time, and read text as 0.

- `dateTimeParts.ts`: `dateSerialOf` and `timeFractionOf`, pure, with Microsoft's rules for the
  parts — truncated; a year from 0 through 1899 plus 1900; a year below 0, from 10000 on, or a day
  past 9999-12-31 or before serial 0 is #NUM!; a time part above 32767 or a total below 0 is #NUM!.
- DATE and TIME read their arguments through `numericHandler`, so non-numeric text is #VALUE! and
  an argument's error is the answer.

Verification: `tests/engine/test_dateTimeParts.ts`; its generated check compares `dateSerialOf`
with the calendar serial for whole parts from 1900 on (seeded), the range where the old handler
was already right, so those answers are unchanged.
