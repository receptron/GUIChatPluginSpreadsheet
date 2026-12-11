# Near-duplicate spellings: fingerprint clusters in the profile (#1533)

Part of #1522.

## Problem

A column holding "Acme Inc.", "Acme Inc", "ACME, Inc" and "Inc Acme" profiles with no problem: the profile's variant check catches only case and surrounding spaces.

## Rule

- `src/core/fingerprintKey.ts` (pure): OpenRefine's fingerprint keyer, ported from its source (`FingerprintKeyer.java`): lower-case; NFKD and strip combining diacritical marks, modifier letters and modifier symbols; map the non-diacritic letters OpenRefine maps (`ß`→`ss`, `æ`→`ae`, `ø`→`oe`, …); remove punctuation and control characters; split on whitespace; sort the tokens (UTF-16 order, as Java's `String.compareTo`), drop duplicates, join with a space.
- One deliberate difference: OpenRefine's split keeps an empty first token when the text starts with whitespace once punctuation is removed (`"- Acme"`), so it keys apart from `"Acme"`; here empty tokens are dropped.
- `columnDirt` adds a line for each group of two or more distinct texts of a column sharing a non-empty key, unless the case-and-spaces line already names the whole group: `texts that may be one value (OpenRefine's fingerprint) in column A: "Acme Inc." (A2) / "Acme Inc" (A3) / "ACME, Inc" (A4) / 1 more spellings`.
- Not done: the second, rapidfuzz pass and a `FINGERPRINT` function (both optional in the issue).

## Verification

- Ground truth: `tests/tools/generate_fingerprint_reference.py`, a Python port of `FingerprintKeyer.java`, over generated texts (accents, punctuation, the mapped letters, astral characters, whitespace of every kind); the TypeScript key must equal it.
- Old-vs-new: profiles of generated sheets are byte-identical to main except for the added line, and the shared line-building code moved out of `variantLine` is checked the same way.
- Both directions in unit tests: the issue's example, accents, mapped letters, empty and punctuation-only texts, numbers and formulas left out.
