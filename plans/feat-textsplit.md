# feat: TEXTSPLIT (#374)

`=TEXTSPLIT("a,b;c",",",";")` answered `#NAME?`: the function was not registered.

## Design

- `splitText` (functions/text-split-math.ts, pure): rows cut first at the row delimiters, then each row at the column delimiters, using `allMatches` from text-delimiters-math.ts (the earliest delimiter wins, the first listed on a tie, as TEXTBEFORE does). Empty pieces dropped with ignore_empty; case folded with match_mode 1; short rows padded with pad_with (#N/A when left out). An empty delimiter is skipped; with no delimiter left it is #VALUE!; with nothing left after dropping empties, #CALC!.
- The handler (functions/text-characters.ts) reads the text, both delimiter lists (left out or empty: none), ignore_empty as a flag, match_mode 0 or 1 (else #VALUE!), pad_with as a value. It spills.
- README's text function list gains TEXTSPLIT.

## Not done

TEXTSPLIT given a range of texts: Excel's answer there (one row per text, padded) is not settled here; it reads the first value as any text argument does.

## Tests

`tests/engine/test_textSplit.ts`: the pure rule both ways, the formula path, and a generated check that pieces join back to the text and ignore_empty drops only empty pieces (seed printed).
