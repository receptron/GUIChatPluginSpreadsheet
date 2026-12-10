# /// script
# requires-python = "==3.14.*"
# dependencies = []
# ///
"""Python's str.casefold for every code point it changes, and every code point str.strip removes
(str.isspace), which the data profile's spelling check (src/core/spellingVariants.ts) must agree with:
pandas' series.str.strip() and series.str.casefold() call them per value.

Writes tests/engine/fixtures/casefold-reference.json, which tests/core/test_casefoldReference.ts reads.
Regenerate with:  uv run tests/tools/generate_casefold_reference.py && yarn format
"""

import json
import sys
import unicodedata
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "engine" / "fixtures" / "casefold-reference.json"
LAST_CODE_POINT = 0x10FFFF
SURROGATES = range(0xD800, 0xE000)


def main():
    folds = [[code, chr(code).casefold()] for code in range(LAST_CODE_POINT + 1) if code not in SURROGATES and chr(code).casefold() != chr(code)]
    spaces = [code for code in range(LAST_CODE_POINT + 1) if code not in SURROGATES and chr(code).isspace()]
    reference = {"seed": 0, "python": sys.version.split()[0], "unicode": unicodedata.unidata_version, "cases": folds, "spaces": spaces}
    OUT.write_text(json.dumps(reference, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
