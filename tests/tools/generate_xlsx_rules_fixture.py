# /// script
# requires-python = ">=3.10"
# dependencies = ["openpyxl==3.1.5"]
# ///
"""A workbook with notes, conditional formats and data validation of the shapes Excel writes, and what openpyxl reads.

Writes tests/core/fixtures/xlsx-rules/openpyxl_rules.xlsx with openpyxl: notes (one with Excel's "Author:" line),
cellIs, expression, containsText, beginsWith, top10, aboveAverage (above, below, with a standard deviation),
duplicateValues, colorScale, dataBar and iconSet rules with their differential formats (one fill in a theme
colour), a rule over two ranges, and list, whole, decimal, date, textLength, time and custom validation (a list
from a range, a warning, messages, a rule over two ranges, and rules with their messages and alerts turned on or off).

Writes tests/core/fixtures/xlsx-rules/openpyxl_rules.json: each note, rule and validation as openpyxl reads them back
from the file, which tests/core/test_xlsxRulesFixture.ts compares the import against.
Regenerate with:  uv run tests/tools/generate_xlsx_rules_fixture.py && yarn format
"""

import json
from pathlib import Path

import openpyxl
from openpyxl.comments import Comment
from openpyxl.formatting.rule import (
    CellIsRule,
    ColorScaleRule,
    DataBarRule,
    FormulaRule,
    IconSetRule,
    Rule,
)
from openpyxl.styles import Color, Font, PatternFill
from openpyxl.styles.differential import DifferentialStyle
from openpyxl.worksheet.datavalidation import DataValidation

OUT = Path(__file__).resolve().parents[1] / "core" / "fixtures" / "xlsx-rules"
BOOK = OUT / "openpyxl_rules.xlsx"
READ = OUT / "openpyxl_rules.json"

YELLOW = PatternFill(start_color="FFFFEB9C", end_color="FFFFEB9C", fill_type="solid")


def add_notes(ws):
    ws["A1"].comment = Comment("Isamu:\nFrom the annual report", "Isamu")
    ws["B2"].comment = Comment("Check this", "")


def add_formats(ws):
    cf = ws.conditional_formatting
    cf.add("B2:B10", CellIsRule(operator="greaterThan", formula=["100"], fill=YELLOW, font=Font(bold=True)))
    cf.add("C2:C10", CellIsRule(operator="between", formula=["$H$1", '"z"'], font=Font(color="FF9C0006")))
    cf.add("A2:D10 F2:F10", FormulaRule(formula=["$D2>$C2"], font=Font(italic=True), stopIfTrue=True))
    text = Rule(type="containsText", operator="containsText", text="late", dxf=DifferentialStyle(fill=YELLOW))
    text.formula = ['NOT(ISERROR(SEARCH("late",A2)))']
    cf.add("A2:A10", text)
    begins = Rule(type="beginsWith", operator="beginsWith", text="Q", dxf=DifferentialStyle(font=Font(bold=True)))
    begins.formula = ['LEFT(A2,LEN("Q"))="Q"']
    cf.add("A2:A10", begins)
    cf.add("B2:B10", Rule(type="top10", rank=3, bottom=True, percent=True, dxf=DifferentialStyle(fill=YELLOW)))
    cf.add("B2:B10", Rule(type="aboveAverage", aboveAverage=False, dxf=DifferentialStyle(fill=YELLOW)))
    cf.add("B2:B10", Rule(type="aboveAverage", stdDev=1, dxf=DifferentialStyle(fill=YELLOW)))
    cf.add("C2:C10", Rule(type="duplicateValues", dxf=DifferentialStyle(font=Font(color="FF006100"))))
    theme = PatternFill(fill_type="solid", bgColor=Color(theme=4))
    cf.add("D2:D10", CellIsRule(operator="lessThan", formula=["0"], fill=theme))
    cf.add("E2:E10", ColorScaleRule(start_type="min", start_color="FFF8696B", mid_type="percentile", mid_value=50, mid_color="FFFFEB84", end_type="max", end_color="FF63BE7B"))
    cf.add("F2:F10", DataBarRule(start_type="num", start_value=0, end_type="max", color="FF638EC6"))
    cf.add("G2:G10", IconSetRule("3Arrows", "percent", [0, 33, 67], reverse=True, showValue=False))


def add_validations(ws):
    rules = [
        DataValidation(type="list", formula1='"Low,Base,High"', allow_blank=True, promptTitle="Scenario", prompt="Pick one", showInputMessage=True, showErrorMessage=True, sqref="H2:H10"),
        DataValidation(type="list", formula1="$J$2:$J$5", sqref="I2:I10"),
        DataValidation(type="whole", operator="greaterThanOrEqual", formula1="0", errorStyle="warning", error="Not negative", showErrorMessage=True, sqref="J2:J10"),
        DataValidation(type="decimal", operator="between", formula1="0", formula2="$K$1", showErrorMessage=True, sqref="K2:K10 M2:M10"),
        DataValidation(type="date", operator="lessThan", formula1="DATE(2030,1,1)", sqref="L2:L10"),
        DataValidation(type="textLength", operator="lessThanOrEqual", formula1="20", sqref="N2:N10"),
        DataValidation(type="time", operator="greaterThan", formula1="0.5", sqref="O2:O10"),
        DataValidation(type="custom", formula1="P2<=Q2", sqref="P2:P10"),
    ]
    for rule in rules:
        ws.add_data_validation(rule)


def write_book():
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Rules"
    for row in range(1, 11):
        for col in range(1, 8):
            ws.cell(row=row, column=col, value=row * col)
    add_notes(ws)
    add_formats(ws)
    add_validations(ws)
    OUT.mkdir(parents=True, exist_ok=True)
    wb.save(BOOK)


def colour(color):
    return None if color is None else {"rgb": color.rgb if color.type == "rgb" else None, "theme": color.theme if color.type == "theme" else None}


def dxf_read(dxf):
    if dxf is None:
        return None
    font = dxf.font
    fill = dxf.fill
    return {
        "bold": None if font is None else font.b,
        "italic": None if font is None else font.i,
        "color": None if font is None else colour(font.color),
        "fill": None if fill is None else colour(fill.bgColor if fill.bgColor is not None and fill.bgColor.type != "rgb" or (fill.bgColor is not None and fill.bgColor.rgb != "00000000") else fill.fgColor),
    }


def cfvo_read(cfvo):
    return {"type": cfvo.type, "val": cfvo.val, "gte": getattr(cfvo, "gte", None)}


def rule_read(sqref, rule, dxfs):
    body = rule.colorScale or rule.dataBar or rule.iconSet
    return {
        "sqref": sqref,
        "type": rule.type,
        "priority": rule.priority,
        "operator": rule.operator,
        "formula": list(rule.formula or []),
        "text": rule.text,
        "rank": rule.rank,
        "bottom": rule.bottom,
        "percent": rule.percent,
        "aboveAverage": rule.aboveAverage,
        "stdDev": rule.stdDev,
        "stopIfTrue": rule.stopIfTrue,
        "dxf": dxf_read(dxfs[rule.dxfId]) if rule.dxfId is not None else None,
        "cfvo": [cfvo_read(c) for c in body.cfvo] if body is not None else [],
        "colors": [c.rgb for c in getattr(body, "color", None) or []] if rule.colorScale is not None else ([rule.dataBar.color.rgb] if rule.dataBar is not None else []),
        "iconSet": rule.iconSet.iconSet if rule.iconSet is not None else None,
        "reverse": rule.iconSet.reverse if rule.iconSet is not None else None,
        "showValue": rule.iconSet.showValue if rule.iconSet is not None else None,
    }


def read_book():
    wb = openpyxl.load_workbook(BOOK)
    ws = wb["Rules"]
    dxfs = wb._differential_styles.dxf
    notes = [{"cell": cell.coordinate, "text": cell.comment.text, "author": cell.comment.author} for row in ws.iter_rows() for cell in row if cell.comment]
    rules = [rule_read(str(cf.sqref), rule, dxfs) for cf in ws.conditional_formatting for rule in cf.rules]
    validations = [
        {
            "sqref": str(dv.sqref),
            "type": dv.type,
            "operator": dv.operator,
            "formula1": dv.formula1,
            "formula2": dv.formula2,
            "allowBlank": dv.allow_blank,
            "errorStyle": dv.errorStyle,
            "error": dv.error,
            "prompt": dv.prompt,
            "showInputMessage": dv.showInputMessage,
            "showErrorMessage": dv.showErrorMessage,
        }
        for dv in ws.data_validations.dataValidation
    ]
    rules.sort(key=lambda rule: rule["priority"])
    READ.write_text(json.dumps({"notes": notes, "rules": rules, "validations": validations}, indent=2) + "\n")


write_book()
read_book()
