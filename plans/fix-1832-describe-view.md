# fix: describeForModel string bound and budget message (part of #1832)

Items left as non-blocking on #1832 from the review of #1844, and one found in review of this change.

## Problems

- A string from the description is cut at a fixed length and then escaped. Escaping can make each character several (a line separator becomes six). So three exclusion reasons could fill the whole view before any field.
- `BudgetTooSmallError` says the freshness status needs the minimum, also when it is the stop marker that does not fit.
- Restricted-output tests did not cover CSV settings, field types or other extension ids.

## Change

- `quoted` escapes character by character and cuts where the escaped form reaches the limit, so every shown string has a fixed bound. Strings that escaping does not lengthen are shown as before.
- The error message and class comment name the status and the stop marker.

## Out of scope

Paging across parts, where a cut view resumes, and long exclusion lists. They need a design decision and are #1864. A first version of this change numbered fields and capped exclusions; review found that it skips parts and makes exclusions unreachable, so it was taken out.

## Tests

`tests/core/test_describeForModel.ts`, "cases left from its reviews":
- a title of line separators is cut where its escaped form reaches the limit;
- the error message names the stop marker, and `needed` is the status plus the marker;
- a restricted view shows no CSV settings, field type, unit or other extension id, and counts the other extension.

The old and new `quoted` were run side by side on generated strings. They differ only where the old output's escaped form was longer than the limit.
