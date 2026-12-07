# TEXT and the fill `*x` (#852)

Part of #680, row 4 ("TEXT format codes, other").

## Problem

Since #279 the fill `*x` writes x once, in TEXT and in the cell display. The recordings show Excel's TEXT writes nothing for it (`=TEXT(42,"#,##0*-")` is `42` in every recorded locale). Mac ja-JP also answers `#VALUE!` for a fill with a wide character (`0*あ`, `@*Ａ`, `@*　`), and reads the full-width `＊` and `＿` as `*` and `_`.

## Rule

`textFill.ts`, pure: TEXT's format code without its fills, or null when a fill holds a wide character. Wide means kana, CJK ideographs, Hangul syllables, the ideographic space and the full-width ASCII forms. The full-width yen sign `￥` and Greek letters are accepted, as recorded, though Shift_JIS writes them in two bytes.

## Plan

- `formatSections.ts`: the tokenizer reads `＊` and `＿` as `*` and `_`, takes the whole code point after `*`, `_` and `\`, and exports the tokens so the rule walks the same tokens every reader does.
- `formatCodeRefusal.ts`: the character after `＊`/`＿` is not code, as after `*`/`_`.
- `functions/text.ts`: TEXT runs the code through the rule first, and answers `#VALUE!` for null.
- The cell display keeps writing the fill once: a cell has a width that Excel fills, and the engine draws no fill.

## Proof

- census2 old vs new over the TEXT/format/CELL goldens.
- An old/new differential over generated codes and values, each change explained.
- `tests/engine/test_textFill.ts`: the recorded cases, and a generator with the property that a code with a narrow fill answers as the code without it, and a wide fill answers `#VALUE!`. `test_fillCharacter.ts` keeps the display's "once" and pins TEXT's "nothing".
