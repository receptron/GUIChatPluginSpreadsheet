# feat: data validation — dropdown lists, checkboxes and input rules (#1089)

## Goal

An agent building a what-if model marks which inputs a person may change and with what: a scenario
picked from a list, an option toggled with a checkbox, a rate between 0 and 1. The card's editor offers
the list and the checkbox and refuses (or flags) a value the rule does not allow; the reply names cells
that already break their rule; Download to Excel writes the rules as Excel data validation.

## Shape

Same shape as conditional formats (#1086) and notes (#1088): a per-sheet optional list, read leniently.

- `validations` on a sheet, each `{ range, type, ... , message?, error?, reject?, allowBlank? }`:
  - `list`: `values` (texts or numbers) or `source` (a range, `=$F$2:$F$5` or `=Lists!A1:A5`);
  - `checkbox`: TRUE or FALSE;
  - `wholeNumber`, `decimal`, `date`, `textLength`: `operator` (`between`, `notBetween`, `=`, `<>`, `>`, `>=`, `<`, `<=`), `value`, `value2` (a number, or a formula such as `=$B$1` / `=DATE(2025,1,1)`);
  - `custom`: `formula`, written for the range's top-left cell, as in Excel.
  - `message`: shown in the editor (Excel's input message); `error`: shown when a value is refused;
    `reject` (default true, Excel's "Stop"): false lets the value in and flags it (Excel's "Warning");
    `allowBlank` (default true, Excel's "Ignore blank").
  Schema in `src/core/validationSchema.ts`, referenced from `definition.ts`, plus one system-prompt sentence.
- Reading, `src/core/dataValidation.ts` (pure): an unreadable rule is left out and named in the reply; the
  workbook is never refused over one. A rule overlapping an earlier one is left out and named, since
  Excel keeps one rule per cell. Each rule keeps its place as written, so the reply names it as written.
- Each rule is one formula for the range's top-left cell (`src/core/validationFormula.ts`, pure), moved to
  every other cell as Excel moves it (`ruleFormula.ts`), and answered by the engine like a conditional
  format's formula: a list is `=` against each item (case-insensitive, no wildcards, as Excel), a whole number is a number equal to its
  INT, a text length is LEN. A blank passes when allowBlank and is refused when not (a blank equals 0
  and "" in a comparison); a custom formula decides about a blank itself. An error answer refuses.
- Reply: unreadable rules, and cells whose current value breaks their rule.
- Card: a cell breaking its rule is marked (Excel's "Circle Invalid Data") with the rule's error as tooltip.
  The editor shows a dropdown for a list cell and a checkbox for a checkbox cell (toggling saves TRUE/FALSE,
  so dependents recalculate), shows the rule's message, and checks a typed value before saving: refused
  with the error text when `reject`, saved and flagged otherwise.
- Export: `src/vue/xlsxValidations.ts` (pure XML text) writes `<dataValidations>` after the conditional
  formats; a checkbox becomes a TRUE/FALSE list (Excel's checkbox cell format is not data validation).

- Rows and columns inserted or deleted, and sheets renamed or deleted (from main): a rule's range, formulas
  and list source follow, through the conditional formats' rewrite and shift with a list of formula fields
  that adds `source` (always a reference, with `=` or without). A relative source is read for each cell, for
  the dropdown as for the check.

## Tests

- Reading both ways; generated garbage never throws, each rule kept or named.
- Each rule type over generated values, engine answer vs a direct TypeScript evaluation of the rule.
- Reply notes; card marks; editor decision (pure); export read back from the package XML.
- Range, formula and source shifts on insert and delete, and on sheet rename and delete; conditional formats'
  rewrite and shift unchanged (old and new run side by side over generated rules).
- Browser: demo sample with a list, a checkbox and a number rule.
