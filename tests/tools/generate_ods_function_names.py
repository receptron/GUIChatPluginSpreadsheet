"""Reference names for tests/core/test_odsFunctionNames.ts: how LibreOffice spells, in an .ods file's OpenFormula, each
function the Excel download writes (src/vue/excelFunctionNames.ts and excelBareFunctionNames.ts).

Run from the repository root, with LibreOffice's soffice on the PATH:
    uv run --with openpyxl==3.1.5 python3 -I tests/tools/generate_ods_function_names.py && yarn format
It rewrites tests/core/fixtures/ods/function-names.json, recording the LibreOffice version it ran.

Each function is called with no arguments in a cell of an .xlsx, under the prefix Excel stores it with (`_xlfn.`,
`_xlfn._xlws.`), and LibreOffice converts the file to .ods; the name before the first bracket of each stored formula is
the spelling recorded. A name LibreOffice does not know is stored as it read it, lower-cased, with Excel's prefix.
"""

import json
import re
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from openpyxl import Workbook

ROOT = Path(__file__).resolve().parents[2]
NAMES = ROOT / "src" / "vue" / "excelFunctionNames.ts"
BARE = ROOT / "src" / "vue" / "excelBareFunctionNames.ts"
OUT = ROOT / "tests" / "core" / "fixtures" / "ods" / "function-names.json"
QUOTED = re.compile(r'"([A-Z][A-Z0-9.]*)"')
CELL = re.compile(r'<table:table-cell\b[^>]*?table:formula="([^"]*)"')


def quoted_between(text, start, end):
    return QUOTED.findall(text[text.index(start) : text.index(end, text.index(start))])


def excel_names():
    names_text = NAMES.read_text()
    prefixed = quoted_between(names_text, "PREFIXED_FUNCTION_NAMES", "]);")
    worksheet_only = quoted_between(names_text, "WORKSHEET_ONLY_FUNCTION_NAMES", "]);")
    bare = QUOTED.findall(BARE.read_text())
    stored = {name: f"_xlfn.{name}" for name in prefixed}
    stored.update({name: f"_xlfn._xlws.{name}" for name in worksheet_only})
    stored.update({name: name for name in bare})
    stored["JIS"] = "DBCS"
    return dict(sorted(stored.items()))


def converted_formulas(stored_names, folder):
    workbook = Workbook()
    sheet = workbook.active
    for row, stored in enumerate(stored_names, start=1):
        sheet.cell(row=row, column=1, value=f"={stored}()")
    source = folder / "names.xlsx"
    workbook.save(source)
    subprocess.run(["soffice", "--headless", "--convert-to", "ods", "--outdir", str(folder), str(source)], check=True, capture_output=True)
    with zipfile.ZipFile(folder / "names.ods") as package:
        content = package.read("content.xml").decode("utf-8")
    return [formula.replace("&quot;", '"').replace("&amp;", "&") for formula in CELL.findall(content)]


def libreoffice_version():
    result = subprocess.run(["soffice", "--version"], check=True, capture_output=True, text=True)
    return result.stdout.strip()


def main():
    names = excel_names()
    with tempfile.TemporaryDirectory() as folder:
        formulas = converted_formulas(list(names.values()), Path(folder))
    if len(formulas) != len(names):
        sys.exit(f"expected {len(names)} formulas, LibreOffice wrote {len(formulas)}")
    spelled = {}
    for name, formula in zip(names, formulas):
        match = re.match(r"^of:=([^(]*)\(", formula)
        if match is None:
            sys.exit(f"{name}: unexpected formula {formula}")
        spelled[name] = match.group(1)
    OUT.write_text(json.dumps({"libreoffice": libreoffice_version(), "names": spelled}, indent=2, ensure_ascii=False) + "\n")
    print(f"{len(spelled)} names; {sum(1 for name, odf in spelled.items() if odf != name)} spelled otherwise")


main()
