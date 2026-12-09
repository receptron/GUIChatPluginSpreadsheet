# Formula autocomplete and argument hints in the cell editor (#1245)

Excel and Sheets list matching functions while a name is typed and show the call's arguments while
they are typed. The cell editor's formula field gets both, built from what the engine already knows:
the names come from `registeredFunctionsByCategory` (the documented list the README and the model
guidance are checked against), and the hint from the registry's own `description` and `examples`.
No second list of names or signatures.

## Pure rules

- `src/vue/functionSuggestions.ts`: the name being typed at the caret (a word right after an operator,
  a parenthesis, a separator or the `=`; not inside quoted text, not after a sheet's `!` or a range's `:`,
  not glued to a number or another word), the candidates for it (names starting with it, any case,
  sorted, capped), and the text after accepting one (the typed word replaced by the name, an
  opening parenthesis added unless one follows, the caret after it).
- `src/vue/formulaCallAtCaret.ts`: the innermost call the caret is in and which of its arguments,
  read from the formula's tokens up to the caret (`formulaTokens`): quoted text and sheet names are
  single tokens, a grouping parenthesis and an array constant `{…}` keep their own `,`/`;`, `,` and
  `;` both separate arguments. Unfinished and malformed text answers what has been read so far.
- `src/vue/argumentHint.ts`: the hint for that call: the example with the most arguments reaching
  the current one, its arguments split with `parseFunctionArgs`, the current one marked.

## Wiring

- `src/vue/useFormulaAssist.ts`: caret, list, highlighted entry and keys. With the list open,
  ArrowUp/ArrowDown move, Tab/Enter accept, Esc closes (and goes no further). With it closed,
  nothing is intercepted: Enter still saves on keyup, arrows move the caret, Tab moves focus, and
  the document's arrow-key cell navigation (outside the inputs) is untouched. The Enter that accepts
  does not also save.
- `src/vue/FormulaInput.vue`: the formula field with the list above it (a listbox) and the hint.
  `CellEditorBar.vue` uses it in place of its formula `<input>`.

## Tests

- `tests/vue/test_functionSuggestions.ts`, `tests/vue/test_formulaCallAtCaret.ts`,
  `tests/vue/test_argumentHint.ts` (node:test): normal, nested, quoted, array constants, `;`,
  unfinished and malformed formulas, bad carets; a generated property for the argument index.
- `tests/vue/FormulaInput.test.ts` (vitest): `CellEditorBar` mounted through a minimal custom renderer
  (no browser here), driving the formula field's real handlers: list shown and accepted with Tab and
  Enter, Esc, arrows, and Enter-to-save with no list; `useMiniEditor`'s arrow navigation still moves.
- Browser check on the demo: list shown, Tab accepts, no console errors; screenshot.

Workbook-defined functions (custom functions) are not listed; only the engine's own.
