# /// script
# requires-python = ">=3.10"
# ///
"""Reference fingerprint keys for src/core/fingerprintKey.ts: a Python port of OpenRefine's
FingerprintKeyer.java (modules/core/src/main/java/com/google/refine/clustering/binning/), over texts
drawn from a fixed seed out of letters of both cases, accented and composed letters, the letters
OpenRefine maps by table, punctuation and symbols, whitespace of every kind, controls, modifier
letters and symbols, digits, kana and astral characters.

The keyer: lower-case; NFKD, then remove the combining diacritical marks block (U+0300-U+036F),
modifier letters (Lm) and modifier symbols (Sk); map the NONDIACRITICS table one UTF-16 unit at a
time; remove punctuation (Unicode P*) and the C0/C1 controls but tab to CR and NEL; split on Unicode
White_Space; sort the tokens by UTF-16 code units (Java's String.compareTo); drop repeats; join with
a space. One difference, made on purpose and made here too: empty tokens are dropped, where Java's
splitAsStream keeps a leading one ("- Acme" keys apart from "Acme" in OpenRefine).

Writes tests/engine/fixtures/fingerprint-reference.json, compared by tests/core/test_fingerprintKey.ts.
Regenerate with:  uv run tests/tools/generate_fingerprint_reference.py && yarn format
"""

import json
import random
import re
import unicodedata
from pathlib import Path

SEED = 20261211
CASES = 600
OUT = Path(__file__).resolve().parents[1] / "engine" / "fixtures" / "fingerprint-reference.json"

NONDIACRITICS = {
    "ß": "ss", "æ": "ae", "ø": "oe", "å": "aa", "©": "c", "ð": "d", "đ": "d", "ɖ": "d",
    "þ": "th", "ƿ": "w", "ħ": "h", "ı": "i", "ĸ": "k", "ł": "l", "ŋ": "n",
    "ſ": "s", "ŧ": "t", "œ": "oe", "ẜ": "s", "ẝ": "s",
}
WHITE_SPACE = "\t\n\u000b\u000c\r \u0085  " + "".join(chr(c) for c in range(0x2000, 0x200B)) + "    　"
SPLIT = re.compile("[" + re.escape(WHITE_SPACE) + "]+")
REMOVED_CONTROLS = [(0x00, 0x08), (0x0E, 0x1F), (0x7F, 0x84), (0x86, 0x9F)]

PIECES = list("abcxyzABCXYZ019") + ["Acme", "Inc", "Corp", "é", "É", "Ö", "ñ", "ç", "å", "Å", "ß", "Æ", "Ø", "Œ", "ł", "Ł", "ı", "İ", "þ", "ð", "đ", "ŧ", "ſ", "ﬁ", "²", "Σ", "ς"] + list(".,-'\"()!?¿«»、。・…–—_/&@#%*") + ["+", "$", "€", "^", "`", "¨", "´", "~", "|"] + list(WHITE_SPACE) + ["\u0001", "\u001f", "\u007f", "\u0085", "\u009f", "​", "﻿"] + ["ʰ", "ˆ", "ー", "ｶﾞ", "カ", "が", "漢字", "😀", "𝔸", "\U0001F1EF"]


def utf16_units(text):
    data = text.encode("utf-16-be")
    return [data[i:i + 2].decode("utf-16-be", errors="surrogatepass") for i in range(0, len(data), 2)]


def is_removed(ch):
    return unicodedata.category(ch).startswith("P") or any(a <= ord(ch) <= b for a, b in REMOVED_CONTROLS)


def fingerprint(text):
    lowered = text.lower()
    decomposed = unicodedata.normalize("NFKD", lowered)
    stripped = "".join(c for c in decomposed if not (0x300 <= ord(c) <= 0x36F or unicodedata.category(c) in ("Lm", "Sk")))
    mapped = "".join(NONDIACRITICS.get(unit, unit) for unit in utf16_units(stripped)).encode("utf-16-be", errors="surrogatepass").decode("utf-16-be")
    cleaned = "".join(c for c in mapped if not is_removed(c))
    tokens = sorted({t for t in SPLIT.split(cleaned) if t != ""}, key=lambda t: t.encode("utf-16-be"))
    return " ".join(tokens)


def main():
    rng = random.Random(SEED)
    fixed = ["Acme Inc.", "Acme Inc", "ACME, Inc", "Inc Acme", "Gödel", "- Acme", "", "  ", ".,;"]
    texts = fixed + ["".join(rng.choice(PIECES) for _ in range(rng.randint(1, 8))) for _ in range(CASES)]
    cases = [{"text": t, "key": fingerprint(t)} for t in texts]
    OUT.write_text(json.dumps({"seed": SEED, "unicode": unicodedata.unidata_version, "cases": cases}, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
