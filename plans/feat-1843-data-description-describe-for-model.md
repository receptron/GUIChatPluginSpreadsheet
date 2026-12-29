# Data-description trial, step 3 (#1843)

`describeForModel` from receptron/gui-chat-protocol#57 (Revision 25, §9 steps 3 and 7, §8). It stays internal to the plugin; nothing calls it yet.

## Files

- `describeForModel.ts` (pure): `describeForModel(verified, { maxChars, part?, fieldOffset?, fieldLimit? })` returns `{ text, token }`.
- `errors.ts`: `BudgetTooSmallError`.

## Decisions

- **Line-oriented text, status first.** The status is the dataset id and path, its state, the reasons summarised (each kind of warning lists a few paths, then counts the rest), and whether questions may be asked: only when `fresh` (§9 step 3). The token is returned beside the text, never in it.
- **Then the reading.** Dataset lines (format, title, summary, member names, counts of inputs and notes, the latest few notes), then each part: its `table@1` settings, exclusions, then a window of fields. For settings and each field, what is confirmed and what is inferred (present and not confirmed). When the data is not fresh, confirmations are labelled "confirmed before the change" (§9 step 7).
- **Strings from the description are quoted and cut** to a fixed length. A string is shown as JSON, anything else as JSON text, so a line break or a forged status line inside a title stays on its own line.
- **Restricted (`access.modelMayReadValues: false`, §8): only structure.** Part ids, A1 ranges, header rows, field letters, counts, the names of confirmed and inferred properties, and file names and paths, which §8 does not withhold. Format, title, summary, notes, part kinds, sheet names, CSV settings, missing-value texts, roles, units, headers, descriptions, exclusion reasons and other extension ids are left out.
- **Budget.** Lines are added while they fit in `maxChars`, keeping room for a stop marker that says how to page (`part`, `fieldOffset`). The status plus the marker must fit, or `BudgetTooSmallError` is thrown. A description that cannot be used shows the status only.
- **Options are checked.** `maxChars` must be a positive integer; `fieldOffset` and `fieldLimit` non-negative integers.

## Tests

`tests/core/test_describeForModel.ts`: status and questions fresh and stale; warnings counted; an unusable description; quoting against a forged status; cutting; restricted output holds no string from the description; every budget from the smallest up fits, starts with the status, and ends with the marker exactly when cut; paging by part and field window; option checks. Each rule was broken on purpose and a test failed.
