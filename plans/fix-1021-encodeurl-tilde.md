# ENCODEURL: the tilde is encoded (#1021)

Part of #680 (census ranking at f3ca663e, row 21, the ENCODEURL cause).

## Problem

`=ENCODEURL("ABCabc012-_.~")` is `ABCabc012-_.%7E` in Excel (Win ja-JP; ENCODEURL is Windows-only, Mac records
`#NAME?`). The engine keeps `~`, following RFC 3986's unreserved set.

## Rule

ENCODEURL keeps letters, digits, `-`, `_` and `.`; every other character is written as its UTF-8 bytes, `%XX` each.
The tilde is the only change; formulon implements the same set.

## Approach

`UNRESERVED` in `src/engine/functions/value-text-math.ts` (pure) drops `~`.

## Verification

- census old vs new over every golden calling ENCODEURL: the Win case newly matches, none lost.
- Old/new differential of `encodedUrl` over generated texts: every changed answer is a text with `~`, and the new
  answer is the old one with each `~` written `%7E`.
- `tests/engine/test_infoTextFunctions.ts`: the recorded case, and the generated round-trip property now refusing a
  kept `~` (seed printed).
