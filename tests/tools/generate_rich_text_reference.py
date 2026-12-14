# /// script
# requires-python = ">=3.10"
# dependencies = ["openpyxl==3.1.5"]
# ///
"""Rich text cells as openpyxl writes and reads them, for the import and the Download of runs.

Writes tests/core/fixtures/rich-text/openpyxl_runs.xlsx (inline strings, as openpyxl writes rich text), then reads it
and tests/core/fixtures/xlsx-layout/example.xlsx (a shared string saved by Excel for Mac) with rich_text=True into
tests/core/fixtures/rich-text/openpyxl_runs.json. Then writes tests/vue/fixtures/rich-text-download/download.xlsx by
running tests/vue/test_richTextDownload.ts with WRITE_RICH_TEXT_DOWNLOAD=1 (the workbook is defined there) and reads it
into tests/vue/fixtures/rich-text-download/openpyxl_download.json. Each cell: its own font, and each run's text and font
(null for a run without one).
Regenerate with:  uv run tests/tools/generate_rich_text_reference.py && yarn prettier --write tests/core/fixtures/rich-text tests/vue/fixtures/rich-text-download
"""

import json
import os
import subprocess
from pathlib import Path

import openpyxl
from openpyxl.cell.rich_text import CellRichText, TextBlock
from openpyxl.cell.text import InlineFont
from openpyxl.styles import Font
from openpyxl.styles.colors import Color

ROOT = Path(__file__).resolve().parent.parent.parent
CORE = ROOT / "tests" / "core" / "fixtures" / "rich-text"
RUNS_BOOK = CORE / "openpyxl_runs.xlsx"
EXCEL_BOOK = ROOT / "tests" / "core" / "fixtures" / "xlsx-layout" / "example.xlsx"
DOWNLOAD = ROOT / "tests" / "vue" / "fixtures" / "rich-text-download"
DOWNLOAD_BOOK = DOWNLOAD / "download.xlsx"
DOWNLOAD_TEST = "tests/vue/test_richTextDownload.ts"


def write_runs_book():
    CORE.mkdir(parents=True, exist_ok=True)
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Runs"
    ws["A1"] = CellRichText([TextBlock(InlineFont(b=True), "Note: "), TextBlock(InlineFont(color="FFFF0000"), "check Q3")])
    ws["A2"] = CellRichText(["plain then ", TextBlock(InlineFont(i=True, u="double", strike=True, rFont="Georgia", sz=14), "fancy")])
    ws["A3"] = CellRichText([TextBlock(InlineFont(b=True), "bold "), TextBlock(InlineFont(), "plain")])
    ws["A3"].font = Font(b=True, u="single")
    ws["A4"] = CellRichText([TextBlock(InlineFont(color=Color(theme=4)), "theme "), TextBlock(InlineFont(vertAlign="superscript"), "2")])
    ws["A5"] = CellRichText([TextBlock(InlineFont(rFont="Calibri", sz=11), "same "), TextBlock(InlineFont(rFont="Bad;Name", sz=11), "odd")])
    ws["A6"] = CellRichText([TextBlock(InlineFont(b=True), "a & <b>"), "\n'quoted'"])
    wb.save(RUNS_BOOK)


def colour_of(colour):
    if colour is None:
        return None
    if colour.type == "rgb":
        return colour.rgb
    return f"{colour.type}:{colour.value}"


def plain(value):
    """A font part as JSON holds it: openpyxl gives some parts as its own string type."""
    return value if value is None or isinstance(value, (bool, int, float)) else str(value)


def font_read(font):
    if font is None:
        return None
    read = {
        "bold": font.b,
        "italic": font.i,
        "underline": font.u,
        "strike": font.strike,
        "size": font.sz,
        "name": font.rFont if isinstance(font, InlineFont) else font.name,
        "color": colour_of(font.color),
        "vertAlign": font.vertAlign,
    }
    return {key: plain(value) for key, value in read.items()}


def runs_read(value):
    if isinstance(value, str):
        return [{"text": value, "font": None}]
    return [{"text": block, "font": None} if isinstance(block, str) else {"text": block.text, "font": font_read(block.font)} for block in value]


def book_read(path):
    wb = openpyxl.load_workbook(path, rich_text=True)
    cells = [
        {"sheet": ws.title, "cell": cell.coordinate, "font": font_read(cell.font), "runs": runs_read(cell.value)}
        for ws in wb.worksheets
        for row in ws.iter_rows()
        for cell in row
        if isinstance(cell.value, CellRichText)
    ]
    return {"cells": cells}


def write_download():
    DOWNLOAD.mkdir(parents=True, exist_ok=True)
    DOWNLOAD_BOOK.unlink(missing_ok=True)
    env = {**os.environ, "WRITE_RICH_TEXT_DOWNLOAD": "1", "TSX_DISABLE_CACHE": "1"}
    subprocess.run(["node", "--import", "tsx", "--test", DOWNLOAD_TEST], cwd=ROOT, env=env, check=False, capture_output=True)
    if not DOWNLOAD_BOOK.exists():
        raise SystemExit(f"{DOWNLOAD_TEST} did not write {DOWNLOAD_BOOK}")


def write_json(path, data):
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")


write_runs_book()
write_json(CORE / "openpyxl_runs.json", {"openpyxl_runs.xlsx": book_read(RUNS_BOOK), "example.xlsx": book_read(EXCEL_BOOK)})
write_download()
write_json(DOWNLOAD / "openpyxl_download.json", book_read(DOWNLOAD_BOOK))
