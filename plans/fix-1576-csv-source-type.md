# CSV load refuses a wrongly typed file or text beside a valid one (#1576)

A sheet's `csv` takes exactly one of `file` and `text`, as a string. The check compared only whether each
one is a string, so `{ "file": 5, "text": "a,b" }` (or `file: null`, `file: false`) loaded the text and
ignored the wrong field. The JSON load refuses such a call since #1534; CSV should do the same.

## Rule

A new pure file `src/core/sourceFields.ts` holds the rule both loads share: of `file` and `text`, exactly
one is present (not `undefined`), and that one is a string. `csvRequestOf` (CSV) and `jsonProblem` (JSON)
both call it, so the two loads cannot drift apart again. The sentence each load says is unchanged.

## Tests

- `tests/core/test_sourceFields.ts`: the rule over each pairing of absent, string and non-string values
  (number, null, boolean, object, array), in both directions.
- `tests/core/test_csvImport.ts`: through `sheetsFromCsv`, a wrongly typed `file` beside a valid `text`
  and a wrongly typed `text` beside a valid `file` are refused; valid calls load as before.
- The JSON check is moved, not changed: the old expression and the new function are compared over
  generated pairs before the old one is deleted.
