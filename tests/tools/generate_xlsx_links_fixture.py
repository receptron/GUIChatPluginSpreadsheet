# /// script
# requires-python = ">=3.10"
# dependencies = ["openpyxl==3.1.5"]
# ///
"""A workbook with cell hyperlinks and print settings of the shapes Excel writes, and what openpyxl reads of them.

Writes tests/core/fixtures/xlsx-links/openpyxl_links.xlsx with openpyxl: links to a URL on text and on a number, a
link to a place in the workbook (`location`), a link on a formula and one on a blank cell; on sheet "Print" a print
area, print titles, landscape orientation and a header; sheet "Plain" sets nothing but openpyxl's default margins.

Writes tests/core/fixtures/xlsx-links/openpyxl_links.json: each link and print setting as openpyxl reads them back
from the file, which tests/core/test_xlsxLinksFixture.ts compares the import against.
Regenerate with:  uv run tests/tools/generate_xlsx_links_fixture.py && yarn format
"""

import json
from pathlib import Path

import openpyxl
from openpyxl.worksheet.hyperlink import Hyperlink

OUT = Path(__file__).resolve().parent.parent / "core" / "fixtures" / "xlsx-links"
BOOK = OUT / "openpyxl_links.xlsx"
READ = OUT / "openpyxl_links.json"


def write_book():
    OUT.mkdir(parents=True, exist_ok=True)
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Links"
    ws["A1"] = "Site"
    ws["A1"].hyperlink = "https://example.com/a?b=1&c=\"2\""
    ws["A2"] = 42
    ws["A2"].hyperlink = "mailto:someone@example.com"
    ws["A3"] = "Go to Print"
    ws["A3"].hyperlink = Hyperlink(ref="A3", location="'Print'!B2", display="Go to Print")
    ws["A4"] = "=1+1"
    ws["A4"].hyperlink = "https://formula.example"
    ws["A5"].hyperlink = "https://blank.example"
    printed = wb.create_sheet("Print")
    printed["A1"] = "Header"
    printed["B2"] = 1
    printed.print_area = "A1:B2"
    printed.print_title_rows = "1:1"
    printed.page_setup.orientation = "landscape"
    printed.oddHeader.center.text = "Report"
    plain = wb.create_sheet("Plain")
    plain["A1"] = "x"
    wb.save(BOOK)


def read_book():
    wb = openpyxl.load_workbook(BOOK)
    links = [
        {"cell": cell.coordinate, "value": cell.value, "target": cell.hyperlink.target, "location": cell.hyperlink.location}
        for cell in wb["Links"]["A1":"A5"]
        for cell in cell
        if cell.hyperlink is not None
    ]
    printed = wb["Print"]
    settings = {
        "printArea": printed.print_area,
        "printTitleRows": printed.print_title_rows,
        "orientation": printed.page_setup.orientation,
        "header": printed.oddHeader.center.text,
        "plainOrientation": wb["Plain"].page_setup.orientation,
    }
    READ.write_text(json.dumps({"links": links, "print": settings}, indent=2) + "\n")


write_book()
read_book()
