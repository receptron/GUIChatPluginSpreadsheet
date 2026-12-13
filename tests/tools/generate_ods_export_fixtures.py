"""Ground truth for tests/core/test_odsExportFixtures.ts: what LibreOffice and odfpy make of the .ods download.

Run from the repository root, with LibreOffice's soffice on the PATH:
    uv run --no-project --with odfpy==1.4.1 --with pandas==3.1.2 --with openpyxl==3.1.5 python3 -I tests/tools/generate_ods_export_fixtures.py && yarn format
It rewrites, in tests/core/fixtures/ods:
  export-workbook.ods   the plugin's .ods of the hand-made workbook (tests/core/odsWorkbooks.ts), byte for byte;
  export-workbook.json  each sheet's values as pandas reads that file with odfpy (`read`), and as LibreOffice shows
                        them once it recalculates every formula on loading it (`recalculated`), with the versions used;
  export-formulas.ods   LibreOffice's .ods of the Excel download of SPELLED_FORMULAS, for how it spells each one.
"""

import importlib.metadata
import json
import math
import shutil
import subprocess
import tempfile
from datetime import date, datetime, time
from pathlib import Path

import pandas
from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "tests" / "core" / "fixtures" / "ods"
INPUTS = ROOT / "tests" / "tools" / "write_ods_export_inputs.ts"
# LibreOffice recalculates every formula of a file it loads: ODFRecalcMode 0 is "always".
RECALCULATE_ALWAYS = """<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<item oor:path="/org.openoffice.Office.Calc/Formula/Load"><prop oor:name="ODFRecalcMode" oor:op="fuse"><value>0</value></prop></item>
</oor:items>
"""


def soffice(profile, *arguments):
    command = ["soffice", f"-env:UserInstallation={profile.as_uri()}", "--headless", *arguments]
    subprocess.run(command, check=True, capture_output=True)


def convert(profile, source, extension, folder):
    soffice(profile, "--convert-to", extension, "--outdir", str(folder), str(source))
    return folder / f"{source.stem}.{extension}"


def plain(value):
    """A cell's value as JSON: a date or time as its ISO text, a blank as null."""
    if value is None or value == "" or (isinstance(value, float) and math.isnan(value)):
        return None
    if isinstance(value, (datetime, date, time, pandas.Timestamp)):
        return {"date": value.isoformat()}
    if hasattr(value, "item"):
        return value.item()
    return value


def trimmed(rows):
    """Rows without the blanks that end each and the empty rows that end the sheet."""
    cut = [row[: max((i + 1 for i, v in enumerate(row) if v is not None), default=0)] for row in rows]
    while cut and not cut[-1]:
        cut.pop()
    return cut


def read_by_odfpy(path):
    # No text is read as missing: pandas would read "#N/A" so by default.
    sheets = pandas.read_excel(path, engine="odf", sheet_name=None, header=None, keep_default_na=False)
    return {name: trimmed([[plain(v) for v in row] for row in frame.itertuples(index=False)]) for name, frame in sheets.items()}


def recalculated_by_libreoffice(profile, path, folder):
    book = load_workbook(convert(profile, path, "xlsx", folder), data_only=True)
    return {sheet.title: trimmed([[plain(cell) for cell in row] for row in sheet.iter_rows(values_only=True)]) for sheet in book.worksheets}


def main():
    version = subprocess.run(["soffice", "--version"], check=True, capture_output=True, text=True).stdout.strip()
    with tempfile.TemporaryDirectory() as temporary:
        folder = Path(temporary)
        profile = folder / "profile"
        (profile / "user").mkdir(parents=True)
        (profile / "user" / "registrymodifications.xcu").write_text(RECALCULATE_ALWAYS)
        subprocess.run(["node", "--import", "tsx/esm", str(INPUTS), str(folder)], check=True, cwd=ROOT)
        workbook = folder / "export-workbook.ods"
        shutil.copyfile(workbook, OUT / "export-workbook.ods")
        shutil.copyfile(convert(profile, folder / "export-formulas.xlsx", "ods", folder / "converted"), OUT / "export-formulas.ods")
        reference = {
            "libreoffice": version,
            "odfpy": importlib.metadata.version("odfpy"),
            "pandas": pandas.__version__,
            "read": read_by_odfpy(workbook),
            "recalculated": recalculated_by_libreoffice(profile, workbook, folder / "recalculated"),
        }
    (OUT / "export-workbook.json").write_text(json.dumps(reference, ensure_ascii=False, indent=1) + "\n")


if __name__ == "__main__":
    main()
