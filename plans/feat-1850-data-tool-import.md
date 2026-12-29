# Data descriptions from the tool: import, show and list (#1850)

Step 6 of the data description trial (receptron/gui-chat-protocol#57, Revision 25). Until now nothing in the plugin called the library; this wires its read side and the import into the existing tool.

## Decisions

- **One optional `data` argument on `presentSpreadsheet`**, not a new tool (the owner's choice): `{"import": file}`, `{"show": {id, path, part?, fieldOffset?}}` or `{"list": dir, cursor?}`, exactly one. It is answered alone, before any workbook is made, as `help` is; with `sheets`, `xlsx`, `path` or `edits` beside it the call is refused, naming them.
- **Import copies the file into `artifacts/data`** with `importData` (a free name when taken; the source is left as it is), checked with `checkTable1Cells`, and the reply is `describeForModel` of the new dataset, which names its id and path.
- **The first reading is built by a pure function** (`csvDataDraft`): decoded and split as the CSV import reads files (its encoding detection and delimiter choice: tab for a `.tsv`, otherwise detected on the first record, skipping the empty lines before it, which are not records, without changing the text, counted by a scan whose stack does not grow with them, a lone carriage return a line break as the parser reads it); records counted as §7 counts them (the one leading byte-order mark ignored, by the parser alone); a header row only when every field of the first record is text and some column below holds another type; each column's header as written (spaces kept), a type its values share (number, text, date, boolean) and the role that type suggests (value, label, time); a date is a real calendar date (leap years, month lengths, years below 100, a valid time); a long field is read as a number only when it is spelled as a plain number, checked first in linear time (the CSV import's number reading is quadratic in a field's length when it fails), and is otherwise text; one visit per field the file holds, so a ragged file costs what it holds; no more columns than a sheet holds (a wider file is refused before its columns are described); nothing confirmed. `.tsv` files are `text/tab-separated-values`.
- **Show and list read only**: `readVerified` with the check then `describeForModel`, and one page of `listDescriptions`, both bounded by the library. The reply starts with the dataset's ref in full, since the description text cuts long strings and a cut path could not be shown again; so the reply stays bounded, `list` refuses a folder longer than it accepts, and `show`, `import` and the cursor a path longer than a dataset in such a folder can have, so every ref and cursor a listing gives can be used again on a host whose file names are at most 255 characters, as common file systems keep them (the README says so); the length is checked before the path's segments; a `part` must be a part id. The imported bytes are copied (not a Buffer view) as soon as they are read, since a host may reuse its read buffer and `import` an overlong file name. `import` checks for the conditional write before reading or drafting anything.
- **Questions only on fresh data** (§5, §9): the instructions ask the model to have the user confirm the reading only when the state is `fresh`; otherwise they say to report the state and not rely on the reading.
- **A file that is already a dataset is not imported again**: a copy would drop its description, its restrictions among it (§8); the reply points to `show` with its ref. A user file that only shares the description's name does not count; a description that cannot be used is refused and left as it is.
- **No unsafe fallback** (§5): on a host whose `files.artifacts` has no `writeIf`, `import` fails with `DescriptionsReadOnlyError` and writes nothing; `show` and `list` work there. The README says what a host must provide.
- **Prompt**: one short `SYSTEM_PROMPT` sentence and a new help topic `data`; the always-shown prompt stays within its cap.
- **Honest about what is missing**: recording the user's answers is not wired yet, so the reply's instructions and the topic say the reading stays inferred.

## Not in this step

- `confirm`, `accept` and `updateDescription` from the tool: the token has to travel with the pending question outside the model's text (§5).
- `ToolResult.dataRefs` and `FileOps.writeIf` in gui-chat-protocol, and a host's `writeIf`.

## Verification

- `tests/core/test_csvDataDraft.ts`: readings in both directions (headers, types, roles, delimiters, encodings, byte-order marks, empty lines, ragged rows, no record) and generated tables whose draft the description guards accept.
- `tests/core/test_dataTool.ts`: import, show and list through `pluginCore.execute` on an in-memory host with `writeIf`; a second import under a free name; a host without `writeIf` (refused, nothing written, list still works); no `files.artifacts`; `data` beside a workbook; bad files and malformed requests.
