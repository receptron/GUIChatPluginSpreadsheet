# Full-width format code characters (#876)

Part of #680, row 4 ("TEXT format codes, other"), group 5.

## Problem

Mac ja-JP and Win ja-JP read a full-width ASCII form in a number format code as its half-width counterpart: `TEXT(1234.5,"＃，＃＃０．００")` is `1,234.50`, `TEXT(0.25,"０％")` is `25%`, `ｙｙｙｙ／ｍ／ｄ` is a date code, `：` a time separator, `－`/`＋`/`Ｅ＋` signs and the exponent. The engine reads them as literal text. Mac en-US keeps them literal; this locale split follows Mac ja-JP.

## Rule

`formatCodeWidth.ts`, pure: the code with every full-width ASCII form (and the ideographic space, as `halfWidthAscii` reads it) in half width, except text written by a literal, which stays as written:

- inside quotes (`"０"`), the character after `\` (`\０`), and the character of a fill `*x` or skip `_x` (a wide fill stays refused, #854);
- the symbol of a currency bracket (`[$＄-411]` keeps the symbol as written).

The marks themselves read in either width (`＂`, `＼`, `＊`, `＿`, `［`, `］`), as #854 already did for `＊` and `＿`. The mapping keeps the code's length, so token offsets stay valid.

## Plan

- `formatSections.ts`: `tokensOf` tokenizes the code through the rule, so every reader that splits sections or masks literals sees half-width code characters. The `＊`/`＿` special cases become the rule's job.
- `formatter.ts`: the cell display's own reading (`formatNumber`) reads the code through the rule first, since it tests the raw code before tokenizing.
- `isGeneralName` reads through the rule too.

## Proof

- census2 old vs new over every golden holding TEXT/CELL/DOLLAR/FIXED or a cell format (Mac en-US, Mac ja-JP, Win ja-JP, IronCalc).
- An old/new differential over generated codes: each half-width code beside full-width spellings of its code characters. Every changed answer equals the half-width answer, and every code with no full-width character is unchanged.
- `tests/engine/test_formatCodeWidth.ts`: the recorded cases, literals kept as written, and the generator with that property.
- Browser: a demo cell formatted `＃，＃＃０．００`.
