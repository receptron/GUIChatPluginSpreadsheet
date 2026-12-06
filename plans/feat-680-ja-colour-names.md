# Japanese colour names in number formats (#833, part of #680)

## Problem

ja-JP Excel names colours in format codes in Japanese (`[赤]`, `[青]`, `[緑]`, `[黒]`, `[白]`, `[黄]`, `[紫]`, `[水]`, matched on the bracket's first character, and `[色n]` for the palette). Only the TEXT refusal check knows them. TEXT's code reader, the cell display and CELL("format") / CELL("color") treat them as unknown brackets: TEXT falls back to the bare number, the display to its own reading, and CELL misses the colour.

## Rule

A new pure module `src/engine/formatColour.ts` decides whether a bracket's content names a colour:

- an English name (`Red`, any letter case);
- a palette entry, `ColorN` or `色N`, N within the palette;
- a Japanese name: the content starts with one of the eight colour characters.

It also gives each name its English counterpart, so a test can swap one for the other.

## Callers

- `formatSections.ts` `bracketText`: a colour bracket writes nothing (TEXT, display, date reader through `plainCode`).
- `formatCodeRefusal.ts`: drops its own copies of the lists and uses the shared rule (same answers).
- `cellFormatCode.ts` `negativeInColour`: tests the negative section's bracket contents with the shared rule instead of its own regex. This also stops counting a palette number outside the palette (`[Color57]`), which TEXT refuses and Excel does not accept as a format.

## Locale

The engine has one locale. It follows Mac ja-JP for the Japanese names, as the refusal check already does; en-US Excel refuses them with #VALUE!, and those en-US cases stay unmatched. ja-JP's refusal of `[Red]` is left alone (en-US reads it).

## Proof

- census2 old vs new over the TEXT / CELL / format goldens of Mac en-US, Mac ja-JP and Win ja-JP.
- Old/new differential over generated format codes for TEXT, the display, CELL("format"), CELL("color") and the refusal check; every changed answer explained.
- Permanent test: generated codes with English colours answer the same with their Japanese counterparts in all of those readers; recorded ja-JP cases as a fixture.
- Browser check on the demo: a cell formatted `[赤]G/標準;[青]G/標準`.
