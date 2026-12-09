# DUMMIES: one-hot columns for a categorical variable (#1231)

pandas' `get_dummies` as a spreadsheet function, so a regression on a category (region, plan,
channel) takes one formula: OLS, LOGIT, VIF and LINEST read numbers only.

`DUMMIES(column, [drop_first], [has_header])` — not an Excel or Google Sheets function (checked
against Microsoft's alphabetical list and Google's function list).

## Rules (pandas `get_dummies(..., dtype=int)`)

- One 0/1 column per level, the levels in ascending order as SORT orders them (numbers, then text,
  then logicals), which is pandas' order for numbers and text (numbers before text, each sorted).
- `drop_first` (FALSE when left out) leaves out the first level, as pandas does, so the columns
  with a constant are not collinear.
- A header row on top: the level itself (pandas' column label for a Series); with `has_header` TRUE
  the first cell is the variable's name and each header is `name_level` (pandas' prefix and `_`).
  So `OLS(y, DUMMIES(x, TRUE, TRUE), TRUE, TRUE)` reads the dummies' names as its variables' names.
- A blank cell is a missing value: its row is all 0 (pandas' `dummy_na=False`).
- Text levels are compared without regard to case, as UNIQUE and VALUECOUNTS compare them, the first
  spelling kept (pandas, case-sensitive, would make two levels; the engine's identity is kept).
- An error in the column (or its name) is the answer, as VALUECOUNTS answers it; pandas has no error
  values.
- No level left (every cell blank, or one level with `drop_first`) is `#CALC!`, Excel's empty-array
  error, where pandas answers a frame with no columns.
- The argument is one column; a range several columns wide is `#VALUE!`.

## Files

- `src/engine/functions/dummies-math.ts` (pure): levels, header text, the 0/1 table.
- `src/engine/functions/dummies.ts`: the handler and registration.
- `tests/tools/generate_dummies_reference.py` → `tests/engine/fixtures/dummies-reference.json`:
  pandas' answers over generated columns (text, numbers, mixed, blanks; drop_first both ways; with
  and without a header).
- `tests/engine/test_dummies.ts`: the fixture, the rules above both ways, a generated property
  (each row sums to 1, or 0 for a blank, before drop_first), and OLS fed directly by DUMMIES matching
  OLS over the same 0/1 columns written out by hand.
- README. The SYSTEM_PROMPT sentence and its guard-list entry go to #1274, which adds them with the others in one batch.
