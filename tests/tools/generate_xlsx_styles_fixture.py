# /// script
# requires-python = ">=3.10"
# dependencies = ["openpyxl==3.1.5"]
# ///
"""A workbook with cell styles of the shapes Excel writes, and what openpyxl reads of each styled cell.

Writes tests/core/fixtures/xlsx-styles/openpyxl_styles.xlsx with openpyxl: bold and italic (one bold written off with
val="0"), RGB, theme and indexed font colours, solid RGB, solid theme and patterned fills, each border line Excel has
on each side and a diagonal, each horizontal and vertical alignment, wrapping, indent and rotation (degrees either
way and stacked), a font of another face and size, single, double and accounting underlines, strike-through and
superscript, a styled blank cell, a row style and a column style.

Writes tests/core/fixtures/xlsx-styles/openpyxl_styles.json: each written cell's style as openpyxl reads it back from
the file, which tests/core/test_xlsxStylesFixture.ts compares the import against.
Regenerate with:  uv run tests/tools/generate_xlsx_styles_fixture.py && yarn format
"""

import json
from pathlib import Path

import openpyxl
from openpyxl.styles import Alignment, Border, Color, Font, PatternFill, Side

OUT = Path(__file__).resolve().parent.parent / "core" / "fixtures" / "xlsx-styles"
BOOK = OUT / "openpyxl_styles.xlsx"
READ = OUT / "openpyxl_styles.json"

SIDES = ["thin", "medium", "thick", "double", "dashed", "dotted", "hair", "mediumDashed"]
HORIZONTAL = ["left", "center", "right", "justify", "fill", "centerContinuous", "distributed", "general"]
VERTICAL = ["top", "center", "bottom", "justify", "distributed"]


def style_cells(ws):
    ws["A1"] = "Bold"
    ws["A1"].font = Font(bold=True)
    ws["A2"] = "Italic red"
    ws["A2"].font = Font(italic=True, color="FFFF0000")
    ws["A3"] = "Not bold"
    ws["A3"].font = Font(bold=False)
    ws["A4"] = "Theme colour"
    ws["A4"].font = Font(color=Color(theme=4))
    ws["A5"] = "Indexed colour"
    ws["A5"].font = Font(color=Color(indexed=10))
    ws["A6"] = "Other face"
    ws["A6"].font = Font(name="Arial", size=14)
    ws["A7"] = "Underlined"
    ws["A7"].font = Font(underline="single")
    ws["A8"] = "Double, struck"
    ws["A8"].font = Font(underline="double", strike=True, size=10.5)
    ws["A9"] = "Accounting"
    ws["A9"].font = Font(underline="singleAccounting")
    ws["A10"] = "Superscript"
    ws["A10"].font = Font(vertAlign="superscript")
    ws["B1"] = "Fill"
    ws["B1"].fill = PatternFill("solid", fgColor="FFFFF2CC")
    ws["B2"] = "Theme fill"
    ws["B2"].fill = PatternFill("solid", fgColor=Color(theme=5))
    ws["B3"] = "Pattern"
    ws["B3"].fill = PatternFill("darkGrid", fgColor="FF00FF00", bgColor="FFFFFFFF")
    ws["B4"].fill = PatternFill("solid", fgColor="FF123456")
    for row, line in enumerate(SIDES, start=1):
        cell = ws.cell(row=row, column=3, value=line)
        cell.border = Border(top=Side(style=line), bottom=Side(style=line), left=Side(style="thin"))
    ws["C9"] = "Diagonal"
    ws["C9"].border = Border(diagonal=Side(style="thin"), diagonalUp=True)
    for row, align in enumerate(HORIZONTAL, start=1):
        ws.cell(row=row, column=4, value=align).alignment = Alignment(horizontal=align)
    for row, align in enumerate(VERTICAL, start=1):
        ws.cell(row=row, column=5, value=align).alignment = Alignment(vertical=align)
    ws["F1"] = "Wrapped"
    ws["F1"].alignment = Alignment(wrap_text=True, horizontal="right", vertical="top")
    ws["F2"] = "Indented"
    ws["F2"].alignment = Alignment(horizontal="left", indent=2)
    ws["F3"] = "Rotated"
    ws["F3"].alignment = Alignment(text_rotation=45)
    ws["F5"] = "Clockwise"
    ws["F5"].alignment = Alignment(text_rotation=135)
    ws["F6"] = "Stacked"
    ws["F6"].alignment = Alignment(text_rotation=255, horizontal="right", indent=1)
    ws["F4"] = 1234.5
    ws["F4"].number_format = "#,##0.00"
    ws["F4"].font = Font(bold=True, color="FF0000FF")


def write_book():
    OUT.mkdir(parents=True, exist_ok=True)
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Styles"
    style_cells(ws)
    lines = wb.create_sheet("Lines")
    lines["A1"] = "Plain"
    lines.row_dimensions[3].fill = PatternFill("solid", fgColor="FFFFFF00")
    lines.column_dimensions["C"].font = Font(bold=True)
    wb.save(BOOK)


def colour(color):
    if color is None:
        return None
    return {"type": color.type, "rgb": color.rgb if color.type == "rgb" else None}


def cell_read(cell):
    side = lambda s: s.style if s is not None else None
    return {
        "cell": cell.coordinate,
        "value": cell.value,
        "bold": cell.font.b,
        "italic": cell.font.i,
        "color": colour(cell.font.color),
        "face": [cell.font.name, cell.font.sz],
        "underline": cell.font.u,
        "strike": cell.font.strike,
        "vertAlign": cell.font.vertAlign,
        "fill": {"pattern": cell.fill.patternType, "fg": colour(cell.fill.fgColor)},
        "border": {name: side(getattr(cell.border, name)) for name in ["top", "right", "bottom", "left", "diagonal"]},
        "horizontal": cell.alignment.horizontal,
        "vertical": cell.alignment.vertical,
        "wrap": cell.alignment.wrap_text,
        "indent": cell.alignment.indent,
        "rotation": cell.alignment.text_rotation,
    }


def read_book():
    wb = openpyxl.load_workbook(BOOK)
    cells = [cell_read(cell) for row in wb["Styles"].iter_rows() for cell in row if cell.has_style]
    READ.write_text(json.dumps({"cells": cells}, indent=2) + "\n")


write_book()
read_book()
