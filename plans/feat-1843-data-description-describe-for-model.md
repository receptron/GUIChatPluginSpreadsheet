# Data-description trial, step 3 (#1843)

`describeForModel` from receptron/gui-chat-protocol#57 (Revision 25, §9 steps 3 and 7, §8). It stays internal to the plugin; nothing calls it yet.

## Files

- `describeForModel.ts` (pure): `describeForModel(verified, { maxChars, part?, fieldOffset?, fieldLimit? })` returns `{ text, token }`.
- `errors.ts`: `BudgetTooSmallError`.

## Decisions

- **Line-oriented text, status first.** The status is the dataset id and path, its state, the reasons summarised (each kind of warning lists a few paths, then counts the rest), and whether questions may be asked: only when `fresh` (§9 step 3). The token is returned beside the text, never in it.
- **Then the reading.** Dataset lines (format, title, summary, member names, counts of inputs and notes, the latest few notes; a note about one part names that part, and when one part is asked for, other parts' notes are left out), then each part: its `table@1` settings, exclusions, then a window of fields. A dataset-wide `table@1` reading is shown like a part's. For settings and each field (column, role, type, unit, header, description), what is confirmed and what is inferred (present and not confirmed). When the data is stale or missing, confirmations are labelled "confirmed before the change" (§9 step 7); when it could not be verified, "confirmed, not checked now", since no change was established.
- **Strings from outside the module are quoted and cut** to a fixed length: description strings, ids, paths and an unmatched `part` option. They are written as JSON strings, with U+0085, U+2028 and U+2029 escaped as well, so no line break of any kind, and no forged status line, can start a line. A setting's value is shown only as text, a number, a boolean, null or a list of texts. The CSV dialect is shown one setting `table@1` defines at a time. Nothing else is walked, so a deeply nested unknown value cannot overflow the stack.
- **Restricted (`access.modelMayReadValues: false`, §8): only structure.** Part ids, A1 ranges, header rows, field letters, counts, the names of confirmed and inferred properties, and file names and paths, which §8 does not withhold. Format, title, summary, notes, part kinds, sheet names, CSV settings, missing-value texts, roles, units, headers, descriptions, exclusion reasons and other extension ids are left out.
- **Budget.** The whole view is returned when it fits `maxChars`. Otherwise lines are added while they fit with room for a stop marker that says how to page (`part`, `fieldOffset`). In that case the status plus the marker must fit, or `BudgetTooSmallError` is thrown; its `needed` is the least budget that works. A description that cannot be used shows the status only.
- **Options are checked.** `maxChars` must be a positive integer; `fieldOffset` and `fieldLimit` non-negative integers.

## Tests

`tests/core/test_describeForModel.ts`: status and questions fresh and stale; warnings counted; an unusable description; quoting against a forged status; cutting; restricted output holds no string from the description; every budget from the smallest up fits, starts with the status, and ends with the marker exactly when cut; paging by part and field window; option checks. Each rule was broken on purpose and a test failed.
