# /// script
# requires-python = ">=3.10"
# dependencies = ["openpyxl==3.1.5"]
# ///
"""The plugin's own Download of a workbook using every font and alignment part a style holds, and what openpyxl reads of it.

Writes tests/vue/fixtures/styled-download/download.xlsx by running tests/vue/test_styledDownloadOpenpyxl.ts with
WRITE_STYLED_DOWNLOAD=1 (the workbook is defined there), then tests/vue/fixtures/styled-download/openpyxl_download.json:
each cell's font face, size, bold, underline and strike-through, and its horizontal alignment, indent and rotation, as
openpyxl reads them back from the file, which the test compares against each cell's style.
Regenerate with:  uv run tests/tools/generate_styled_download_reference.py && yarn prettier --write tests/vue/fixtures/styled-download/openpyxl_download.json
"""

import json
import os
import subprocess
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent.parent
OUT = ROOT / "tests" / "vue" / "fixtures" / "styled-download"
BOOK = OUT / "download.xlsx"
READ = OUT / "openpyxl_download.json"
TEST = "tests/vue/test_styledDownloadOpenpyxl.ts"


def write_download():
    OUT.mkdir(parents=True, exist_ok=True)
    BOOK.unlink(missing_ok=True)
    env = {**os.environ, "WRITE_STYLED_DOWNLOAD": "1", "TSX_DISABLE_CACHE": "1"}
    subprocess.run(["node", "--import", "tsx", "--test", TEST], cwd=ROOT, env=env, check=False, capture_output=True)
    if not BOOK.exists():
        raise SystemExit(f"{TEST} did not write {BOOK}")


def cell_read(cell):
    return {
        "cell": cell.coordinate,
        "name": cell.font.name,
        "size": cell.font.sz,
        "bold": cell.font.b,
        "underline": cell.font.u,
        "strike": cell.font.strike,
        "horizontal": cell.alignment.horizontal,
        "indent": cell.alignment.indent,
        "rotation": cell.alignment.text_rotation,
    }


def read_book():
    wb = openpyxl.load_workbook(BOOK)
    cells = [cell_read(row[0]) for row in wb["Styles"].iter_rows(min_col=1, max_col=1)]
    READ.write_text(json.dumps({"cells": cells}, indent=2, ensure_ascii=False) + "\n")


write_download()
read_book()
