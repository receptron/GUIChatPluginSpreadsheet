# /// script
# requires-python = ">=3.10"
# dependencies = ["openpyxl==3.1.5"]
# ///
"""A workbook with defined names of every kind openpyxl writes, and what independent tools read from it.

Writes tests/core/fixtures/xlsx-names/openpyxl_names.xlsx with openpyxl: workbook names (a cell, a range, a constant,
text, a formula reading other names), a sheet's own name shadowing a workbook one, a relative reference, a name
holding only #REF! and one reading it, and a print area (Excel's built-in _xlnm.Print_Area). openpyxl stores no
calculated values, so LibreOffice (headless, `soffice` on the PATH) opens and recalculates a copy, and openpyxl reads
its answers back.

Writes tests/core/fixtures/xlsx-names/openpyxl_names.json: the names as openpyxl reads them from the file (name, sheet
index or null, definition) and each formula cell's answer as LibreOffice recalculated it, which
tests/core/test_xlsxNameImport.ts compares the import against.
Regenerate with:  uv run tests/tools/generate_xlsx_names_fixture.py && yarn format
"""

import json
import shutil
import subprocess
import tempfile
from pathlib import Path

import openpyxl
from openpyxl.workbook.defined_name import DefinedName

OUT = Path(__file__).resolve().parents[1] / "core" / "fixtures" / "xlsx-names"
BOOK = OUT / "openpyxl_names.xlsx"
ANSWERS = OUT / "openpyxl_names.json"

WORKBOOK_NAMES = {
    "TaxRate": "Model!$B$1",
    "Qty": "Model!$B$2",
    "Total": "TaxRate*Qty",
    "Items": "Lists!$A$1:$A$4",
    "Half": "0.5",
    "Greeting": '"hi"',
    "Rel": "Model!B1",
    "Gone": "#REF!",
    "UsesGone": "Gone*2",
}
LOCAL_NAMES = {"Other Sheet": {"Qty": "'Other Sheet'!$A$1"}}
FORMULAS = {
    "Model": {
        "C1": "=TaxRate*Qty",
        "C2": "=Total",
        "C3": "=SUM(Items)",
        "C4": "=Half*Qty",
        "C5": '=Greeting&"!"',
        "C6": "=ROWS(Items)",
        "D1": "=Rel",
        "D2": "=UsesGone",
    },
    "Other Sheet": {"B1": "=Qty*2", "B2": "=Model!B2*TaxRate", "B3": "=Total"},
}


def build() -> openpyxl.Workbook:
    book = openpyxl.Workbook()
    model = book.active
    model.title = "Model"
    model["A1"], model["B1"], model["A2"], model["B2"] = "Rate", 0.05, "Qty", 10
    other = book.create_sheet("Other Sheet")
    other["A1"] = 7
    lists = book.create_sheet("Lists")
    for row, value in enumerate([3, 4, 5, 6], start=1):
        lists.cell(row=row, column=1, value=value)
    for name, text in WORKBOOK_NAMES.items():
        book.defined_names[name] = DefinedName(name, attr_text=text)
    for sheet, names in LOCAL_NAMES.items():
        for name, text in names.items():
            book[sheet].defined_names[name] = DefinedName(name, attr_text=text)
    for sheet, cells in FORMULAS.items():
        for address, formula in cells.items():
            book[sheet][address] = formula
    model.print_area = "A1:D6"
    return book


def recalculated(path: Path) -> openpyxl.Workbook:
    with tempfile.TemporaryDirectory() as folder:
        copy = Path(folder) / "in.xlsx"
        shutil.copy(path, copy)
        out = Path(folder) / "out"
        subprocess.run(["soffice", "--headless", "--convert-to", "xlsx", "--outdir", str(out), str(copy)], check=True, capture_output=True)
        return openpyxl.load_workbook(out / "in.xlsx", data_only=True)


def names_read(path: Path) -> list[dict]:
    book = openpyxl.load_workbook(path)
    names = [{"name": name, "sheet": None, "ref": item.attr_text} for name, item in book.defined_names.items()]
    for index, sheet in enumerate(book.worksheets):
        names += [{"name": name, "sheet": index, "ref": item.attr_text} for name, item in sheet.defined_names.items()]
    return names


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    build().save(BOOK)
    values = recalculated(BOOK)
    answers = {f"{sheet}!{address}": values[sheet][address].value for sheet, cells in FORMULAS.items() for address in cells}
    ANSWERS.write_text(json.dumps({"names": names_read(BOOK), "answers": answers}, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
