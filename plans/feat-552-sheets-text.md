# feat: SPLIT, JOIN and REGEXMATCH from Google Sheets (#552)

Part of #551. Each answered `#NAME?`.

## Rules (Google's function pages)

- `SPLIT(text, delimiter, [split_by_each=TRUE], [remove_empty_text=TRUE])`: one row. split_by_each splits at each character of the delimiter, FALSE at the whole string. remove_empty_text drops empty pieces. A piece that is a plain number (spaces around it allowed) is that number, as Sheets reads typed input; anything else stays text. An empty delimiter is `#VALUE!`; no piece left is `#CALC!`, as TEXTSPLIT answers.
- `JOIN(delimiter, value_or_array1, …)`: arrays must be one row or one column (`#VALUE!` otherwise); a blank cell of a range is empty text; a delimiter left out is empty.
- `REGEXMATCH(text, regular_expression)`: TRUE when any part matches, with REGEXTEST's pattern reading (`compiledPattern`), so a pattern answers as in REGEXTEST. Matching RE2 exactly is not attempted: each round of review found another construct where JavaScript's syntax and RE2's differ, so the rule is the shared, documented one. Text only: a number or a logical value is `#VALUE!`, as Google's page says.

## Files

- `src/engine/functions/sheets-text-math.ts` (pure): `splitPieces`, `pieceValue`, `isOneDimensional`, `joinedTexts`.
- `src/engine/functions/sheets-text.ts`: the handlers.
- `tests/engine/test_sheetsText.ts`: the documented cases, both directions, and generated properties (split then join gives the text back; each-character splitting is splitting at every character).
- README: the Text list and a paragraph.

## Not done

- Google's pages list example formulas without their answers, so the cases are checked against the documented rules, not recorded Sheets output.
- SPLIT over a range of texts (Sheets needs ARRAYFORMULA for it) answers as for one value.
