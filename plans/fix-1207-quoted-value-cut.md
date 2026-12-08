# fix: cut every value a reply quotes back (#1207)

Part of #680.

## Problem

The note about cell-style parts that could not be read quotes each unreadable value whole, so a long
value makes the reply as long as itself. Reproduced through `executeSpreadsheet`: a cell whose style
colour is a long text gives a reply about as long as that text. The same holds for a style key, a
border side or line, a style that is not an object, and an edit's reply, which carries the same note.

## Widened scope

Every place a reply, a note or a thrown validation message quotes what the caller wrote was probed
with a long text in each slot (a scratch harness driving `executeSpreadsheet`, with and without
`files.artifacts`). Unbounded, besides the style note:

- conditional-format problems (range, a rule that is not an object, type, color, colors, rank, …);
- merges that are not ranges;
- pivot fields the source's header row does not have;
- the sheet-name note for a name longer than Excel allows;
- explain / dependents naming a sheet the workbook does not have;
- a sheet that is not `{ name, data }` (its name), csv and xlsx requests (sheet name, file path);
- `calculatedRange` (public API) and the row / column edit helpers (`axisRange`, `axisEdit`);
- the path in an xlsx or csv size / read error.

Already bounded but by three different rules (`cut` in explainText, the formula quote in
calculationErrors, `shown` in sheetProblems), each cutting UTF-16 units — so a cut can split a
surrogate pair — and none saying how much was cut.

## Rule

One pure rule, `cutText` in `src/core/cutText.ts`: a quoted text keeps at most
`QUOTE_CHARACTER_LIMIT` characters (code points, so a surrogate pair is never split), and a cut text
ends in `… [N more characters]`. A JSON-shown value (style, conditional format, merge) is cut as its
JSON text. Formulas in the calculation-error note keep their own longer named limit, through the
same rule. Every site above goes through it.

The data-profile budget reserved room for the sheets it leaves out using a name of the limit's
length; a cut text now carries a count, so the reserve uses the longest text the rule can give.

## Left out

- The title in `Created spreadsheet: <title>`: it is the confirmation of what was saved, not a quote
  of something that could not be read.
- A sheet name used as a place (`S!A1` in a sample): a reference must stay resolvable; a name too
  long for Excel is already named by the sheet-name note.
- Grapheme clusters (a combining mark or a ZWJ emoji sequence can be split between code points).
- Quotes added by open pull requests not yet on main.
- How many problems some notes list (merges refused, sheet names Excel does not allow, pivot
  fields missing): that grows with how many things were written, not with one value; a separate issue.

## Tests

- `tests/core/test_cutText.ts`: both directions — short, exact-limit, empty, BMP, astral (surrogate
  pairs), combining marks, lone surrogates, a custom limit; and a generated-input property: output
  bounded, a prefix of the input on code points, never ends in a high surrogate, the count adds up.
- A long value in each unbounded slot above gives a bounded reply / message.
