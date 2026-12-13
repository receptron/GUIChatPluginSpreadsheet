/**
 * Spreadsheet Plugin Samples
 */

import type { ToolSample } from "gui-chat-protocol";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const STORES = ["Osaka", "Kyoto", "Kobe", "Nara", "Sakai", "Himeji", "Wakayama", "Otsu", "Ashiya", "Uji", "Akashi", "Kusatsu"];
const LETTERS = "ABCDEFGHIJKLMN";
// Made-up figures that vary from cell to cell.
const SALES_BASE = 300;
const SALES_STEP = 37;
const SALES_SPREAD = 500;
const SUBTOTAL_FIRST_ROW = 2;
const subtotalCell = (column: string, functionNumber: number) => ({
  v: `=SUBTOTAL(${functionNumber},${column}${SUBTOTAL_FIRST_ROW}:${column}${SUBTOTAL_FIRST_ROW + STORES.length - 1})`,
  f: "#,##0",
  s: { bold: true },
});
/** A store's row: its name, a figure per month, the year's total and a lowercase key. */
function storeRow(store: string, index: number) {
  const row = index + SUBTOTAL_FIRST_ROW;
  const months = MONTHS.map((_, month) => ({ v: SALES_BASE + (((index * MONTHS.length + month) * SALES_STEP) % SALES_SPREAD), f: "#,##0" }));
  return [{ v: store }, ...months, { v: `=SUM(B${row}:M${row})`, f: "#,##0" }, { v: `=LOWER(A${row})` }];
}

/** Example tool calls, as a host offers them to try the plugin. */
export const samples: ToolSample[] = [
  {
    name: "Simple Budget",
    args: {
      title: "Monthly Budget",
      sheets: [
        {
          name: "Budget",
          data: [
            [{ v: "Category" }, { v: "Amount" }],
            [{ v: "Income" }, { v: 5000, f: "$#,##0.00" }],
            [{ v: "Rent" }, { v: -1500, f: "$#,##0.00" }],
            [{ v: "Utilities" }, { v: -200, f: "$#,##0.00" }],
            [{ v: "Food" }, { v: -600, f: "$#,##0.00" }],
            [{ v: "Transport" }, { v: -300, f: "$#,##0.00" }],
            [{ v: "Total" }, { v: "=SUM(B2:B6)", f: "$#,##0.00" }],
          ],
        },
      ],
    },
  },
  {
    name: "Sales Report",
    args: {
      title: "Q1 Sales Report",
      sheets: [
        {
          name: "Sales",
          data: [
            [{ v: "Product" }, { v: "Jan" }, { v: "Feb" }, { v: "Mar" }, { v: "Total" }],
            [{ v: "Widget A" }, { v: 1200 }, { v: 1350 }, { v: 1500 }, { v: "=SUM(B2:D2)" }],
            [{ v: "Widget B" }, { v: 800 }, { v: 920 }, { v: 1100 }, { v: "=SUM(B3:D3)" }],
            [{ v: "Widget C" }, { v: 450 }, { v: 480 }, { v: 520 }, { v: "=SUM(B4:D4)" }],
            [{ v: "Total" }, { v: "=SUM(B2:B4)" }, { v: "=SUM(C2:C4)" }, { v: "=SUM(D2:D4)" }, { v: "=SUM(E2:E4)" }],
          ],
        },
      ],
    },
  },
  {
    name: "Loan Calculator",
    args: {
      title: "Loan Calculator",
      sheets: [
        {
          name: "Calculator",
          data: [
            [{ v: "Loan Amount" }, { v: 250000, f: "$#,##0" }, { v: "" }, { v: "Rate" }, { v: "=B5", f: "$#,##0.00" }],
            [{ v: "Interest Rate" }, { v: 0.065, f: "0.00%" }, { v: "" }, { v: 0.05, f: "0.00%" }, { v: "", f: "$#,##0.00" }],
            [{ v: "Term (Years)" }, { v: 30 }, { v: "" }, { v: 0.06, f: "0.00%" }, { v: "", f: "$#,##0.00" }],
            [{ v: "" }, { v: "" }, { v: "" }, { v: 0.07, f: "0.00%" }, { v: "", f: "$#,##0.00" }],
            [{ v: "Monthly Payment" }, { v: "=PMT(B2/12, B3*12, -B1)", f: "$#,##0.00" }, { v: "" }, { v: 0.08, f: "0.00%" }, { v: "", f: "$#,##0.00" }],
            [{ v: "Total Interest" }, { v: "=B5*B3*12-B1", f: "$#,##0.00" }],
          ],
          // The three inputs stay editable; the payment formulas are locked.
          protection: { unlocked: ["B1:B3"] },
          dataTables: [{ range: "D1:E5", columnInput: "B2" }],
        },
      ],
    },
  },
  {
    name: "World Population",
    args: {
      title: "世界人口（上位10）",
      sheets: [
        {
          name: "世界人口（上位10）",
          data: [
            [{ v: "順位" }, { v: "国・地域" }, { v: "人口（概数）", f: "#,##0" }, { v: "上位10合計に占める割合" }, { v: "世界人口に占める割合" }],
            [{ v: 1, f: "#,##0" }, { v: "インド" }, { v: 1428627000, f: "#,##0" }, { v: "=C2/$C$12", f: "0.00%" }, { v: "=C2/$C$13", f: "0.00%" }],
            [{ v: 2, f: "#,##0" }, { v: "中国" }, { v: 1425671000, f: "#,##0" }, { v: "=C3/$C$12", f: "0.00%" }, { v: "=C3/$C$13", f: "0.00%" }],
            [{ v: 3, f: "#,##0" }, { v: "アメリカ合衆国" }, { v: 334000000, f: "#,##0" }, { v: "=C4/$C$12", f: "0.00%" }, { v: "=C4/$C$13", f: "0.00%" }],
            [{ v: 4, f: "#,##0" }, { v: "インドネシア" }, { v: 277000000, f: "#,##0" }, { v: "=C5/$C$12", f: "0.00%" }, { v: "=C5/$C$13", f: "0.00%" }],
            [{ v: 5, f: "#,##0" }, { v: "パキスタン" }, { v: 240000000, f: "#,##0" }, { v: "=C6/$C$12", f: "0.00%" }, { v: "=C6/$C$13", f: "0.00%" }],
            [{ v: 6, f: "#,##0" }, { v: "ナイジェリア" }, { v: 219000000, f: "#,##0" }, { v: "=C7/$C$12", f: "0.00%" }, { v: "=C7/$C$13", f: "0.00%" }],
            [{ v: 7, f: "#,##0" }, { v: "ブラジル" }, { v: 216000000, f: "#,##0" }, { v: "=C8/$C$12", f: "0.00%" }, { v: "=C8/$C$13", f: "0.00%" }],
            [{ v: 8, f: "#,##0" }, { v: "バングラデシュ" }, { v: 172000000, f: "#,##0" }, { v: "=C9/$C$12", f: "0.00%" }, { v: "=C9/$C$13", f: "0.00%" }],
            [{ v: 9, f: "#,##0" }, { v: "ロシア" }, { v: 146000000, f: "#,##0" }, { v: "=C10/$C$12", f: "0.00%" }, { v: "=C10/$C$13", f: "0.00%" }],
            [{ v: 10, f: "#,##0" }, { v: "メキシコ" }, { v: 130000000, f: "#,##0" }, { v: "=C11/$C$12", f: "0.00%" }, { v: "=C11/$C$13", f: "0.00%" }],
            [{ v: "" }, { v: "合計（上位10）" }, { v: "=SUM(C2:C11)", f: "#,##0" }, { v: "" }, { v: "" }],
            [{ v: "" }, { v: "世界推定人口（例）" }, { v: 8050000000, f: "#,##0" }, { v: "" }, { v: "" }],
          ],
        },
      ],
    },
  },
  {
    name: "Styled Report",
    args: {
      title: "Quarterly Variance",
      sheets: [
        {
          name: "Variance",
          data: [
            [
              { v: "Region", s: { bold: true, fill: "#1F4E79", color: "white" } },
              { v: "Target", s: { bold: true, fill: "#1F4E79", color: "white", align: "right" } },
              { v: "Actual", s: { bold: true, fill: "#1F4E79", color: "white", align: "right" } },
              { v: "Variance", s: { bold: true, fill: "#1F4E79", color: "white", align: "right" } },
            ],
            [{ v: "North" }, { v: 1200, f: "#,##0", s: { fill: "#FFF2CC" } }, { v: 1350, f: "#,##0" }, { v: "=C2-B2", f: "#,##0;[Red]-#,##0" }],
            [{ v: "South" }, { v: 1500, f: "#,##0", s: { fill: "#FFF2CC" } }, { v: 1280, f: "#,##0" }, { v: "=C3-B3", f: "#,##0;[Red]-#,##0" }],
            [{ v: "East" }, { v: 900, f: "#,##0", s: { fill: "#FFF2CC" } }, { v: 990, f: "#,##0" }, { v: "=C4-B4", f: "#,##0;[Red]-#,##0" }],
            [{ v: "West" }, { v: 1100, f: "#,##0", s: { fill: "#FFF2CC" } }, { v: 1040, f: "#,##0" }, { v: "=C5-B5", f: "#,##0;[Red]-#,##0" }],
            [
              { v: "Total", s: { bold: true, border: { top: "thin", bottom: "double" } } },
              { v: "=SUM(B2:B5)", f: "#,##0", s: { bold: true, border: { top: "thin", bottom: "double" } } },
              { v: "=SUM(C2:C5)", f: "#,##0", s: { bold: true, border: { top: "thin", bottom: "double" } } },
              { v: "=SUM(D2:D5)", f: "#,##0;[Red]-#,##0", s: { bold: true, border: { top: "thin", bottom: "double" } } },
            ],
            [{ v: "Targets (yellow) are inputs; change one and the variances recalculate.", s: { italic: true, color: "#6E7781" } }],
          ],
          notes: [
            { cell: "B2", text: "Targets from the 2025 budget, approved in March.", author: "Finance" },
            { cell: "D6", text: "Negative: the regions missed their targets in total." },
          ],
        },
      ],
    },
  },
  {
    name: "Conditional Formats",
    args: {
      title: "Store Scorecard",
      sheets: [
        {
          name: "Stores",
          data: [
            [
              { v: "Store", s: { bold: true } },
              { v: "Target", s: { bold: true } },
              { v: "Sales", s: { bold: true } },
              { v: "Attainment", s: { bold: true } },
              { v: "Returns", s: { bold: true } },
            ],
            [{ v: "Osaka" }, { v: 820 }, { v: 910 }, { v: "=C2/B2", f: "0%" }, { v: 0.021, f: "0.0%" }],
            [{ v: "Kyoto" }, { v: 640 }, { v: 575 }, { v: "=C3/B3", f: "0%" }, { v: 0.034, f: "0.0%" }],
            [{ v: "Kobe" }, { v: 700 }, { v: 742 }, { v: "=C4/B4", f: "0%" }, { v: 0.018, f: "0.0%" }],
            [{ v: "Nara" }, { v: 380 }, { v: 302 }, { v: "=C5/B5", f: "0%" }, { v: 0.052, f: "0.0%" }],
            [{ v: "Sakai" }, { v: 450 }, { v: 468 }, { v: "=C6/B6", f: "0%" }, { v: 0.027, f: "0.0%" }],
            [{ v: "Himeji" }, { v: 300 }, { v: 351 }, { v: "=C7/B7", f: "0%" }, { v: "n/a" }],
          ],
          conditionalFormats: [
            { range: "A2:A7", type: "formula", formula: "=$C2<$B2", style: { fill: "#FFC7CE", color: "#9C0006" } },
            { range: "C2:C7", type: "dataBar" },
            { range: "D2:D7", type: "colorScale" },
            { range: "E2:E7", type: "top", rank: 1, style: { bold: true, color: "red" } },
            { range: "D2:D7", type: "iconSet", icons: "3Arrows" },
          ],
        },
      ],
    },
  },
  {
    name: "Filter Views",
    args: {
      title: "Regional Orders",
      sheets: [
        {
          name: "Orders",
          data: [
            [
              { v: "Region", s: { bold: true } },
              { v: "Product", s: { bold: true } },
              { v: "Revenue", s: { bold: true } },
              { v: "Margin", s: { bold: true } },
            ],
            [{ v: "West" }, { v: "Desk" }, { v: 1200, f: "#,##0" }, { v: 0.31, f: "0%" }],
            [{ v: "East" }, { v: "Chair" }, { v: 860, f: "#,##0" }, { v: 0.22, f: "0%" }],
            [{ v: "West" }, { v: "Lamp" }, { v: 240, f: "#,##0" }, { v: 0.45, f: "0%" }],
            [{ v: "North" }, { v: "Desk" }, { v: 1100, f: "#,##0" }, { v: 0.28, f: "0%" }],
            [{ v: "East" }, { v: "Lamp" }, { v: 310, f: "#,##0" }, { v: 0.4, f: "0%" }],
            [{ v: "West" }, { v: "Chair" }, { v: 920, f: "#,##0" }, { v: 0.19, f: "0%" }],
          ],
          filterViews: [
            { name: "West by margin", filters: [{ column: "A", values: ["West"] }], sort: { column: "D", direction: "descending" } },
            { name: "Desks", filters: [{ column: "B", values: ["Desk"] }] },
          ],
          activeFilterView: "West by margin",
          slicers: [{ column: "A", title: "Region" }],
        },
      ],
    },
  },
  {
    name: "What-if Inputs",
    args: {
      title: "What-if Model",
      sheets: [
        {
          name: "Inputs",
          data: [
            [
              { v: "Input", s: { bold: true } },
              { v: "Value", s: { bold: true } },
            ],
            [{ v: "Scenario" }, { v: "Base" }],
            [{ v: "Growth rate" }, { v: 0.05, f: "0.0%" }],
            [{ v: "Include tax" }, { v: true }],
            [{ v: "Units" }, { v: 12.5 }],
            [
              { v: "Revenue", s: { bold: true } },
              { v: '=B5*100*(1+B3)*IF(B2="High",1.2,IF(B2="Low",0.8,1))*IF(B4,1.1,1)', f: "#,##0.00" },
            ],
          ],
          validations: [
            { range: "B2", type: "list", source: "=Lists!$A$1:$A$3", message: "Pick a scenario" },
            { range: "B3", type: "decimal", value: 0, value2: 1, error: "A rate from 0% to 100%" },
            { range: "B4", type: "checkbox" },
            { range: "B5", type: "wholeNumber", operator: ">=", value: 0, reject: false, error: "Units are whole" },
          ],
          notes: [{ cell: "B3", text: "From the 2025 plan; revisit each quarter.", author: "Finance" }],
        },
        { name: "Lists", data: [[{ v: "Low" }], [{ v: "Base" }], [{ v: "High" }]] },
      ],
    },
  },
  {
    name: "Sheet Layout",
    args: {
      title: "Monthly Sales by Store",
      sheets: [
        {
          name: "Sales",
          data: [
            [
              { v: "Store", s: { bold: true } },
              ...MONTHS.map((month) => ({ v: month, s: { bold: true } })),
              { v: "Total", s: { bold: true } },
              { v: "Key", s: { bold: true } },
            ],
            ...STORES.map(storeRow),
            [{ v: "Shown stores", s: { bold: true } }, ...MONTHS.map((_, month) => subtotalCell(LETTERS[month + 1] ?? "B", 109)), subtotalCell("N", 109)],
            [{ v: "All stores", s: { bold: true } }, ...MONTHS.map((_, month) => subtotalCell(LETTERS[month + 1] ?? "B", 9)), subtotalCell("N", 9)],
          ],
          columns: [
            { column: "A", width: 160 },
            { column: "B:M", width: 72 },
            { column: "O", hidden: true },
          ],
          rows: [{ row: "5:6", hidden: true }],
          freeze: { rows: 1, columns: 1 },
        },
      ],
    },
  },
];
