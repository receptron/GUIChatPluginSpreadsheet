# /// script
# requires-python = ">=3.10"
# dependencies = ["openpyxl==3.1.5"]
# ///
"""What openpyxl reads of each styled cell's font and alignment in the workbooks Excel saved (tests/core/fixtures/xlsx).

Writes tests/core/fixtures/xlsx/excel_fonts.json: for each of those workbooks, its default font (font 0, which every
cell takes) and each styled cell's font face and size, underline, strike-through, indent and rotation, which
tests/core/test_xlsxExcelFonts.ts compares the import against.
Regenerate with:  uv run tests/tools/generate_excel_fonts_reference.py && yarn prettier --write tests/core/fixtures/xlsx/excel_fonts.json
"""

import json
from pathlib import Path

import openpyxl

FIXTURES = Path(__file__).resolve().parent.parent / "core" / "fixtures" / "xlsx"
READ = FIXTURES / "excel_fonts.json"
# Written by openpyxl for this repository, not saved by Excel (see the folder's NOTICE).
NOT_EXCEL = {"openpyxl_tables.xlsx"}


def cell_read(sheet, cell):
    return {
        "sheet": sheet,
        "cell": cell.coordinate,
        "name": cell.font.name,
        "size": cell.font.sz,
        "underline": cell.font.u,
        "strike": cell.font.strike,
        "indent": cell.alignment.indent,
        "rotation": cell.alignment.text_rotation,
    }


def book_read(path):
    wb = openpyxl.load_workbook(path)
    default = wb._fonts[0]
    # The cells each sheet writes, in order: one sheet's dimension spans the whole grid, too many to walk.
    written = lambda ws: [ws._cells[key] for key in sorted(ws._cells)]
    cells = [cell_read(ws.title, c) for ws in wb.worksheets for c in written(ws) if c.has_style]
    return {"file": path.name, "default": [default.name, default.sz], "cells": cells}


books = [book_read(path) for path in sorted(FIXTURES.glob("*.xlsx")) if path.name not in NOT_EXCEL]
READ.write_text(json.dumps({"books": books}, indent=2, ensure_ascii=False) + "\n")
