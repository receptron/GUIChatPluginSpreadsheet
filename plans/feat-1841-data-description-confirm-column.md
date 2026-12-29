# Data-description trial, step 2c-2c (#1841)

Confirming a field's column (receptron/gui-chat-protocol#57, Revision 25, §5 lines 70–71). It builds on 2c-2b (#1839) and stays internal to the plugin.

## Decisions

- **`column` is a field property that can be confirmed, never set.** §5 line 71 lists a field's column among what decides the cells a part reads, which only `accept` changes. So `confirm` records it as confirmed with the interpretation kept, as it does for `range` or `headerRows`, and refuses an answer that sets it.
- **`accept` records it from an answer** (for example, the user confirms a field moved to another column) and keeps it through `keepConfirmed`, like the other properties.
- **Column letters compare without regard to case** when a kept `column` is checked, since fields are matched that way.
- An earlier test listed confirming `column` among malformed answers; that case is removed, since this step makes it valid.

## Tests

- `confirm` records a confirmed column and keeps the interpretation.
- `accept` records a confirmed column from an answer on a moved field.
- `keepConfirmed` keeps a confirmed column whose letters differ only in case, and refuses one never confirmed.
- Setting a column stays refused (existing test).
