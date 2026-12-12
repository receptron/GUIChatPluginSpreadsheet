# Opening an .xlsx keeps notes, conditional formats and data validation (#1530)

Part of #1522.

## Problem

The Download writes a sheet's `notes`, `conditionalFormats` and `validations` into the .xlsx
(`withNotes`, `withConditionalFormatsXml`, `withValidationsXml`). Opening the file again
(`xlsx: {file}`) drops all three and the reply lists them as "not kept". Notes that explain inputs
and rules that mark limits are lost when someone else's model is audited.

## Ground truth

- The Download round trip: the opened sheet's notes, conditional formats and validations, read by
  the plugin's own readers (`readNotes`, `readConditionalFormats`, `readValidations`), equal the ones
  written. This is checked over generated sheets, with a printed seed and an env var to rerun it.
- A workbook openpyxl writes (pinned with `uv run`) with Excel's own rule shapes: notes,
  `cellIs`, `expression`, `containsText`, `top10`, `aboveAverage`, `duplicateValues`, `colorScale`,
  `dataBar`, `iconSet`, and list, whole, decimal, date, textLength and custom validation.
- ECMA-376 Part 1: §18.3.1.18 conditionalFormatting, §18.3.1.10 cfRule, §18.8.17 dxf,
  §18.3.1.32 dataValidation, §18.7 comments.

## Design

Each piece is a pure module that turns the package's markup (or SheetJS's cell comments) into the
spec form a tool call writes. The sheet's existing reader then reads that spec, so nothing new
reaches the card that the card could not already be given.

- `xlsxNoteImport.ts`: a worksheet's cell comments (SheetJS reads both notes and threaded
  comments) become `notes`. Excel's "Author:" first line is taken off when it names the author.
  A thread's replies are joined, each after its author.
- `xlsxValidationImport.ts`: each `<dataValidation>` becomes one rule per range of its `sqref`.
  The other ranges get their relative references moved, as Excel reads them. Rules map as follows:
  - a quoted list becomes `values`; `"TRUE,FALSE"` becomes `checkbox`, as the Download writes one;
  - a range becomes `source`;
  - whole, decimal, date and textLength become bounded rules;
  - custom stays custom;
  - `errorStyle` warning or information becomes `reject: false`;
  - `prompt` becomes `message`.

  Not kept, each with a reason: time, any, a formula this engine cannot read (another workbook,
  a structured reference), and a list longer than a rule here holds.
- `xlsxConditionalFormatImport.ts`: each `<cfRule>` is read in `priority` order, with its
  differential format from styles.xml (`<dxfs>`): fill (`bgColor`, else `fgColor`), font colour,
  bold and italic, all as RGB. Rules map as follows:
  - `cellIs` becomes `cellValue`;
  - `expression` becomes `formula`;
  - `containsText` becomes `containsText`;
  - `beginsWith`, `endsWith`, `notContainsText`, `containsBlanks`, `notContainsBlanks`,
    `containsErrors`, `notContainsErrors` and `timePeriod` become `formula` with the formula Excel
    stores for them;
  - `top10` becomes `top`/`bottom`;
  - `aboveAverage` becomes `aboveAverage`/`belowAverage`;
  - `duplicateValues` and `uniqueValues` keep their kind;
  - `colorScale`, `dataBar` and `iconSet` keep theirs.

  Not kept, each with a reason: a theme or indexed colour, `equalAverage`/`stdDev`, a rule only in
  the `x14` extension, a rule with nothing to draw, and a formula this engine cannot read.
- Bounds on untrusted input: each sheet keeps at most a fixed number of rules of each kind and
  notes, all named constants. The scans use `xmlElements` (linear on malformed markup). Lists and
  formulas are cut at Excel's own limits.
- `xlsxDropped.ts` stops listing "comments and notes", "conditional formatting" and
  "data validation". The reply instead names each rule or note not kept, with why.

## Not in scope

- Styles (#1535), hyperlinks and print settings (#1540), pivot tables (#1539).
- .ods conditional formats and validation (a separate format and markup).
