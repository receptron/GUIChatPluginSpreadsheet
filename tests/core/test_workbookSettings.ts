// A workbook's own locale and date order (`settings`): how a call's settings are read, stored on the first
// sheet and kept, the number format a locale gives, typed numbers in it, and the date order every
// calculation then takes over the viewer's.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  changedSettings,
  settingsChangeOf,
  settingsDayFirst,
  settingsMonthFirst,
  storedSettingsOf,
  withWorkbookSettings,
  workbookSettingsOf,
  type LocaleCheck,
  type WorkbookSettings,
} from "../../src/core/workbookSettings.js";
import type { CsvNumberFormat } from "../../src/core/csvNumbers.js";
import { numberFormatOfParts, type NumberPart } from "../../src/core/localeNumberParts.js";
import { isKnownLocale, localeNumberFormat } from "../../src/core/localeNumberMarks.js";
import { readsAsFormulaMarks, withLocaleNumbers } from "../../src/core/localeNumberCells.js";
import { workbookSettingsNote } from "../../src/core/workbookSettingsNote.js";
import { engineSheetsOf, toEngineSheet } from "../../src/core/engineSheets.js";
import { calculatedWorkbook } from "../../src/core/workbookCells.js";
import { withSheetAdded, withSheetDeleted, withSheetMoved } from "../../src/core/sheetEdit.js";
import { ruleTests } from "../../src/core/ruleTests.js";
import { readConditionalFormats } from "../../src/core/conditionalFormat.js";
import { calculateSheet } from "../../src/engine/calculator.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { errorCodeOf } from "../../src/engine/spreadsheet-errors.js";
import type { StorableCell, SpreadsheetSheet } from "../../src/core/types.js";
import { executeSpreadsheet, pluginCore } from "../../src/core/plugin.js";
import { hostContext, memoryFiles } from "./memoryFiles.js";
import { csvOptionsOf } from "../../src/core/csvOptions.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

const knowsAll: LocaleCheck = () => true;
const knowsNone: LocaleCheck = () => false;

const APRIL_3_2025 = 45750;
const MARCH_4_2025 = 45720;

const parts = (group: string | null, decimal: string): NumberPart[] => [
  { type: "integer", value: "12" },
  ...(group === null ? [] : [{ type: "group", value: group }]),
  { type: "integer", value: "345" },
  { type: "decimal", value: decimal },
  { type: "fraction", value: "5" },
];

const dates = (settings?: unknown): SpreadsheetSheet[] => [
  {
    name: "S",
    data: [[{ v: "03/04/2025" }, { v: '=DATEVALUE("03/04/2025")' }, { v: '=VALUE("03/04/2025")' }, { v: '="03/04/2025"+0' }]],
    ...(settings === undefined ? {} : { settings }),
  },
];

const sheetsOf = (data: unknown): SpreadsheetSheet[] => (Array.isArray(data) ? data : []);

describe("settingsChangeOf", () => {
  it("reads each field, null removing it and a field left out kept out", () => {
    assert.equal(settingsChangeOf(undefined, knowsAll), null);
    assert.deepEqual(settingsChangeOf({}, knowsAll), {});
    assert.deepEqual(settingsChangeOf({ locale: "de-DE" }, knowsAll), { locale: "de-DE" });
    assert.deepEqual(settingsChangeOf({ dateOrder: "DMY" }, knowsAll), { dateOrder: "DMY" });
    assert.deepEqual(settingsChangeOf({ locale: null, dateOrder: null }, knowsAll), { locale: null, dateOrder: null });
  });

  it("refuses what is not an object, a locale the runtime does not know, and any other date order", () => {
    [null, "de-DE", 5, ["DMY"]].forEach((value) => assert.throws(() => settingsChangeOf(value, knowsAll), /settings must be an object/));
    [5, true, {}].forEach((locale) => assert.throws(() => settingsChangeOf({ locale }, knowsAll), /settings\.locale must be a locale tag/));
    assert.throws(() => settingsChangeOf({ locale: "de-DE" }, knowsNone), /settings\.locale/);
    ["dmy", "YMD", "", 1, true].forEach((dateOrder) => assert.throws(() => settingsChangeOf({ dateOrder }, knowsAll), /settings\.dateOrder must be "DMY"/));
  });
});

describe("stored settings", () => {
  it("leaves out a field it cannot read, and reads none from what is not an object", () => {
    assert.deepEqual(
      storedSettingsOf({ locale: "xx", dateOrder: "DMY" }, (tag) => tag !== "xx"),
      { dateOrder: "DMY" },
    );
    assert.deepEqual(storedSettingsOf({ locale: 5, dateOrder: "YMD" }, knowsAll), {});
    [null, undefined, "de-DE", []].forEach((value) => assert.equal(storedSettingsOf(value, knowsAll), null));
  });

  it("are the first sheet's that has them", () => {
    const sheets: SpreadsheetSheet[] = [
      { name: "A", data: [] },
      { name: "B", data: [], settings: { dateOrder: "DMY" } },
      { name: "C", data: [], settings: { dateOrder: "MDY" } },
    ];
    assert.deepEqual(workbookSettingsOf(sheets, knowsAll), { dateOrder: "DMY" });
    assert.deepEqual(workbookSettingsOf([{ name: "A", data: [] }], knowsAll), {});
    assert.deepEqual(workbookSettingsOf([], knowsAll), {});
  });

  it("change as a call says: given replaces, null removes, left out keeps", () => {
    const saved: WorkbookSettings = { locale: "de-DE", dateOrder: "MDY" };
    assert.deepEqual(changedSettings(saved, { dateOrder: "DMY" }), { locale: "de-DE", dateOrder: "DMY" });
    assert.deepEqual(changedSettings(saved, { locale: null }), { dateOrder: "MDY" });
    assert.deepEqual(changedSettings(saved, { locale: null, dateOrder: null }), {});
    assert.deepEqual(changedSettings({}, {}), {});
  });

  it("are stored on the first sheet only, and not at all when empty", () => {
    const sheets: SpreadsheetSheet[] = [
      { name: "A", data: [[1]] },
      { name: "B", data: [], settings: { dateOrder: "MDY" } },
    ];
    const stored = withWorkbookSettings(sheets, { locale: "fr-FR" });
    assert.deepEqual(stored, [
      { name: "A", data: [[1]], settings: { locale: "fr-FR" } },
      { name: "B", data: [] },
    ]);
    assert.deepEqual(withWorkbookSettings(stored, {}), [
      { name: "A", data: [[1]] },
      { name: "B", data: [] },
    ]);
    assert.deepEqual(withWorkbookSettings([], { locale: "fr-FR" }), []);
    assert.equal(sheets[1]?.settings !== undefined, true, "the sheets given are not changed");
  });

  it("move to the new first sheet when the sheet holding them is deleted, and stay where they are otherwise", () => {
    const sheets: SpreadsheetSheet[] = [
      { name: "A", data: [], settings: { locale: "de-DE" } },
      { name: "B", data: [] },
      { name: "C", data: [] },
    ];
    assert.deepEqual(withSheetDeleted(sheets, 0), [
      { name: "B", data: [], settings: { locale: "de-DE" } },
      { name: "C", data: [] },
    ]);
    assert.deepEqual(withSheetDeleted(sheets, 2), sheets.slice(0, 2));
  });

  it("stay on the first sheet when tabs are moved or one is added before it", () => {
    const sheets: SpreadsheetSheet[] = [
      { name: "A", data: [], settings: { locale: "de-DE" } },
      { name: "B", data: [] },
    ];
    assert.deepEqual(withSheetMoved(sheets, 0, 1), [
      { name: "B", data: [], settings: { locale: "de-DE" } },
      { name: "A", data: [] },
    ]);
    assert.deepEqual(withSheetAdded(sheets, -1).sheets, [
      { name: "Sheet1", data: [], settings: { locale: "de-DE" } },
      { name: "A", data: [] },
      { name: "B", data: [] },
    ]);
    const plain: SpreadsheetSheet[] = [
      { name: "A", data: [] },
      { name: "B", data: [] },
    ];
    assert.deepEqual(withSheetMoved(plain, 0, 1), [plain[1], plain[0]]);
    assert.deepEqual(withSheetDeleted(plain, 0), [{ name: "B", data: [] }]);
  });
});

describe("settingsDayFirst", () => {
  it("takes dateOrder over the locale, and says nothing without either", () => {
    assert.equal(settingsDayFirst({}), null);
    assert.equal(settingsDayFirst({ dateOrder: "DMY" }), true);
    assert.equal(settingsDayFirst({ dateOrder: "MDY", locale: "de-DE" }), false);
    assert.equal(settingsDayFirst({ dateOrder: "DMY", locale: "en-US" }), true);
    assert.equal(settingsDayFirst({ locale: "en-GB" }), true);
    assert.equal(settingsDayFirst({ locale: "en-US" }), false);
    assert.equal(settingsDayFirst({ locale: "ja-JP" }), false);
  });
});

describe("settingsMonthFirst", () => {
  it("is MDY, or with no order an English locale that writes the month first", () => {
    assert.equal(settingsMonthFirst({}), false);
    assert.equal(settingsMonthFirst({ dateOrder: "MDY" }), true);
    assert.equal(settingsMonthFirst({ dateOrder: "MDY", locale: "de-DE" }), true);
    assert.equal(settingsMonthFirst({ dateOrder: "DMY", locale: "en-US" }), false);
    assert.equal(settingsMonthFirst({ locale: "en-US" }), true);
    assert.equal(settingsMonthFirst({ locale: "en" }), true);
    assert.equal(settingsMonthFirst({ locale: "en_CA" }), true);
    assert.equal(settingsMonthFirst({ locale: "en-GB" }), false);
    assert.equal(settingsMonthFirst({ locale: "ja-JP" }), false);
    assert.equal(settingsMonthFirst({ locale: "de-DE" }), false);
    assert.equal(settingsMonthFirst({ locale: "eng" }), false);
  });
});

describe("a locale's number format", () => {
  it("reads the decimal mark and group separator off the parts", () => {
    assert.deepEqual(numberFormatOfParts(parts(".", ",")), { decimal: ",", thousands: "." });
    assert.deepEqual(numberFormatOfParts(parts(",", ".")), { decimal: ".", thousands: "," });
    assert.deepEqual(numberFormatOfParts(parts(" ", ",")), { decimal: ",", thousands: " " });
    assert.deepEqual(numberFormatOfParts(parts("’", ".")), { decimal: ".", thousands: "'" });
    assert.deepEqual(numberFormatOfParts(parts(null, ",")), { decimal: ",", thousands: null });
  });

  it("takes a point for any other decimal mark, and no separator it does not know or that is the decimal mark", () => {
    assert.deepEqual(numberFormatOfParts(parts(",", "٫")), { decimal: ".", thousands: "," });
    assert.deepEqual(numberFormatOfParts(parts("_", ",")), { decimal: ",", thousands: null });
    assert.deepEqual(numberFormatOfParts(parts(",", ",")), { decimal: ",", thousands: null });
    assert.deepEqual(numberFormatOfParts([]), { decimal: ".", thousands: null });
  });

  it("is what the runtime's Intl writes for well-known locales", () => {
    assert.deepEqual(localeNumberFormat("de-DE"), { decimal: ",", thousands: "." });
    assert.deepEqual(localeNumberFormat("en-US"), { decimal: ".", thousands: "," });
    assert.deepEqual(localeNumberFormat("de-CH"), { decimal: ".", thousands: "'" });
    assert.equal(localeNumberFormat("fr-FR").decimal, ",");
  });

  it("knows a tag the runtime has data for, and no malformed or unknown one", () => {
    ["de-DE", "en", "ja-JP", "pt-BR"].forEach((tag) => assert.equal(isKnownLocale(tag), true, tag));
    ["", "xx-YY", "not a tag", "de_DE!", "-"].forEach((tag) => assert.equal(isKnownLocale(tag), false, tag));
  });
});

describe("typed numbers in a locale's marks", () => {
  const de: CsvNumberFormat = { decimal: ",", thousands: "." };

  it("are written as the formula language writes them, in a bare cell or a cell object", () => {
    const data: StorableCell[][] = [["1.234,5", { v: "-0,25", f: "0.00" }, " 12 ", "1,5"]];
    assert.deepEqual(withLocaleNumbers(data, de), [["1234.5", { v: "-0.25", f: "0.00" }, "12", "1.5"]]);
  });

  it("leave formulas, Text-format cells, other text and values as they are", () => {
    const data: StorableCell[][] = [["=1,5", { v: "1,5", f: "@" }, "1.5", "1,2,3", "Köln", 1.5, true, null, { v: null }, { v: "=A1" }]];
    assert.deepEqual(withLocaleNumbers(data, de), data);
  });

  it("leave a sheet as it is under marks the formula language already reads", () => {
    const data: StorableCell[][] = [["1.234,5", "1,200"]];
    const formats: CsvNumberFormat[] = [
      { decimal: ".", thousands: "," },
      { decimal: ".", thousands: null },
    ];
    formats.forEach((format) => {
      assert.equal(readsAsFormulaMarks(format), true);
      assert.equal(withLocaleNumbers(data, format), data);
    });
    assert.equal(readsAsFormulaMarks({ decimal: ".", thousands: "'" }), false);
    assert.deepEqual(withLocaleNumbers([["1'234.5"]], { decimal: ".", thousands: "'" }), [["1234.5"]]);
  });

  it("leave a row that is not a list alone", () => {
    const malformed: StorableCell[][] = [];
    Object.assign(malformed, { 0: { v: "1,5" } });
    assert.deepEqual(withLocaleNumbers(malformed, de), [{ v: "1,5" }]);
  });
});

const valuesOf = (sheets: SpreadsheetSheet[]): unknown[][][] => calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS).calculated;

describe("calculating under the workbook's settings", () => {
  it("reads an ambiguous date day first, typed or in VALUE and DATEVALUE, under DMY or a day-first locale", () => {
    assert.deepEqual(
      valuesOf(dates({ dateOrder: "DMY" }))[0]?.[0],
      Array.from({ length: 4 }, () => APRIL_3_2025),
    );
    assert.deepEqual(
      valuesOf(dates({ locale: "en-GB" }))[0]?.[0],
      Array.from({ length: 4 }, () => APRIL_3_2025),
    );
  });

  it("reads it month first, typed or in formula text, under MDY or a month-first English locale", () => {
    [{ dateOrder: "MDY" }, { locale: "en-GB", dateOrder: "MDY" }, { locale: "en-US" }].forEach((settings) =>
      assert.deepEqual(
        valuesOf(dates(settings))[0]?.[0],
        Array.from({ length: 4 }, () => MARCH_4_2025),
        JSON.stringify(settings),
      ),
    );
  });

  it("keeps the engine's default reading without an order or under a year-first locale: typed March 4, formula text refused", () => {
    const unset = valuesOf(dates())[0]?.[0];
    assert.equal(unset?.[0], MARCH_4_2025);
    assert.equal(errorCodeOf(unset?.[1]), "#VALUE!");
    assert.deepEqual(valuesOf(dates({ locale: "ja-JP" }))[0]?.[0], unset);
  });

  it("takes the workbook's date order over the calculation's, and the calculation's without one", () => {
    const [unset] = engineSheetsOf(dates());
    const [set] = engineSheetsOf(dates({ dateOrder: "MDY" }));
    assert.ok(unset && set);
    assert.equal(calculateSheet(unset, [unset], { skipFormatting: true, preferDDMMYYYY: true }).data[0]?.[0], APRIL_3_2025);
    assert.equal(calculateSheet(set, [set], { skipFormatting: true, preferDDMMYYYY: true }).data[0]?.[0], MARCH_4_2025);
  });

  it("reads a conditional format's formula in the workbook's order, over the calculation's", () => {
    const { formats } = readConditionalFormats([{ range: "A1", type: "formula", formula: '=A1=DATEVALUE("03/04/2025")', style: { bold: true } }], 1);
    const cases: [string, number][] = [
      ["DMY", APRIL_3_2025],
      ["MDY", MARCH_4_2025],
    ];
    cases.forEach(([dateOrder, serial]) => {
      const sheets = engineSheetsOf([{ name: "S", data: [[{ v: serial }]], settings: { dateOrder } }]);
      const holds = ruleTests(
        formats,
        { sheetName: "S", sheets, extent: { rows: 1, cols: 1 } },
        (scratch, all) => calculateSheet(scratch, all, { skipFormatting: true, preferDDMMYYYY: dateOrder === "MDY" }).data,
      );
      assert.equal(holds(0, 0, 0), true, dateOrder);
    });
  });

  it("reads another sheet's dates in the order the settings on the first sheet give", () => {
    const sheets: SpreadsheetSheet[] = [
      { name: "A", data: [[{ v: "=B!A1" }]], settings: { dateOrder: "DMY" } },
      { name: "B", data: [[{ v: "03/04/2025" }]] },
    ];
    assert.equal(valuesOf(sheets)[0]?.[0]?.[0], APRIL_3_2025);
  });

  it("reads text typed in a decimal-comma locale's marks as the number, a Text-format cell as text", () => {
    const sheets: SpreadsheetSheet[] = [
      { name: "S", data: [[{ v: "1.234,5" }, { v: "=A1*2" }, { v: "0,5", f: "@" }, { v: "=ISTEXT(C1)" }, { v: "=1.5+1" }]], settings: { locale: "de-DE" } },
    ];
    assert.deepEqual(valuesOf(sheets)[0]?.[0], [1234.5, 2469, "0,5", true, 2.5]);
  });

  it("reads typed text as before without a locale", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: "1,234" }, { v: "=A1*2" }, { v: "1,5" }, { v: "=ISTEXT(C1)" }]] }];
    assert.deepEqual(valuesOf(sheets)[0]?.[0], [1234, 2468, "1,5", true]);
  });
});

describe("a workbook without settings", () => {
  const TEXTS = ["1,5", "1.234,5", "03/04/2025", "=A1+1", "x", "007", " 2 ", "1,234", "", "=1,5"];
  const cellOf = (random: Random): StorableCell => {
    const text = pick(random, TEXTS);
    const kind = random();
    if (kind < 0.25) return text;
    if (kind < 0.5) return { v: text, ...(random() < 0.5 ? { f: "@" } : {}) };
    return kind < 0.75 ? Math.floor(random() * 100) : null;
  };

  it("goes to the engine exactly as each sheet did before (generated workbooks)", () => {
    const SEED = Number(process.env["WORKBOOK_SETTINGS_SEED"] ?? 1236);
    const random = seededRandom(SEED);
    const WORKBOOKS = 300;
    Array.from({ length: WORKBOOKS }).forEach((_, index) => {
      const sheets: SpreadsheetSheet[] = Array.from({ length: 1 + Math.floor(random() * 3) }, (__, sheet) => ({
        name: `S${sheet}`,
        data: Array.from({ length: 1 + Math.floor(random() * 3) }, () => Array.from({ length: 1 + Math.floor(random() * 3) }, () => cellOf(random))),
      }));
      assert.deepEqual(engineSheetsOf(sheets), sheets.map(toEngineSheet), `seed ${SEED}, workbook ${index}`);
    });
  });
});

describe("the reply's sentence", () => {
  it("says the date order and, for marks other than the formula language's, how typed numbers read", () => {
    const de = workbookSettingsNote({ locale: "de-DE" }, { decimal: ",", thousands: "." });
    assert.match(de, /locale "de-DE"; dates such as 03\/04\/2025 read day first/);
    assert.match(de, /"," as the decimal mark and "\." between thousands; formulas still write numbers as 1234\.5/);
    assert.equal(
      workbookSettingsNote({ locale: "en-US" }, { decimal: ".", thousands: "," }),
      ' Workbook settings: locale "en-US"; dates such as 03/04/2025 read month first (March 4).',
    );
    assert.match(workbookSettingsNote({}, null), /no locale; dates such as 03\/04\/2025 read as the viewer's locale writes them\.$/);
    assert.match(workbookSettingsNote({ dateOrder: "DMY" }, null), /no locale; dates such as 03\/04\/2025 read day first \(3 April\)\.$/);
  });
});

describe("a tool call's settings", () => {
  it("are stored on a new workbook's first sheet, default a CSV's number marks, and are said in the reply", async () => {
    const result = await executeSpreadsheet(
      {},
      {
        title: "T",
        settings: { locale: "de-DE" },
        sheets: [
          { name: "CSV", csv: { text: "Preis\n1.234,5\n", delimiter: ";" } },
          { name: "B", data: [[{ v: "=CSV!A2*2" }]] },
        ],
      },
    );
    const sheets = sheetsOf(result.data?.sheets);
    assert.deepEqual(sheets[0]?.settings, { locale: "de-DE" });
    assert.equal(sheets[1]?.settings, undefined);
    assert.deepEqual(sheets[0]?.data[1], [{ v: 1234.5 }]);
    assert.match(result.message, /Numbers were read with "," as the decimal mark and "\." between thousands, as the workbook's locale writes them\./);
    assert.match(result.message, /Workbook settings: locale "de-DE"; dates such as 03\/04\/2025 read day first/);
    assert.doesNotMatch(result.message, /look like numbers written with a decimal comma/);
  });

  it("are a CSV's number format for the mark it leaves out, unless that is the mark it gives for the other", () => {
    const de: CsvNumberFormat = { decimal: ",", thousands: "." };
    assert.deepEqual(csvOptionsOf({}, de).format, de);
    assert.deepEqual(csvOptionsOf({ decimal: "." }, de).format, { decimal: ".", thousands: null });
    assert.deepEqual(csvOptionsOf({ thousands: " " }, de).format, { decimal: ",", thousands: " " });
    assert.deepEqual(csvOptionsOf({ thousands: "," }, de).format, { decimal: ".", thousands: "," });
    assert.deepEqual(csvOptionsOf({ thousands: null }, de).format, { decimal: ",", thousands: null });
    assert.throws(() => csvOptionsOf({ decimal: ",", thousands: "," }, de), /must differ/);
  });

  it("leave a CSV's own decimal and thousands in charge", async () => {
    const result = await executeSpreadsheet(
      {},
      { title: "T", settings: { locale: "de-DE" }, sheets: [{ name: "C", csv: { text: "x\n1.5\n", decimal: "." } }] },
    );
    assert.deepEqual(sheetsOf(result.data?.sheets)[0]?.data[1], [{ v: 1.5 }]);
  });

  it("are refused, nothing made, when wrong", async () => {
    await assert.rejects(
      executeSpreadsheet({}, { title: "T", settings: { locale: "xx-YY" }, sheets: [{ name: "A", data: [] }] }),
      /settings\.locale must be a locale tag/,
    );
    const files = memoryFiles();
    await assert.rejects(
      executeSpreadsheet(hostContext(files), { title: "T", settings: { dateOrder: "YMD" }, sheets: [{ name: "A", data: [] }] }),
      /settings\.dateOrder/,
    );
    assert.equal(files.store.size, 0);
  });

  it("change a saved workbook's settings with an edit, a field left out kept and null removing one", async () => {
    const path = "artifacts/spreadsheets/2026/12/00112233445566bb.json";
    const relPath = path.slice("artifacts/".length);
    const saved: SpreadsheetSheet[] = [
      { name: "A", data: [[{ v: "03/04/2025" }]], settings: { locale: "en-US" } },
      { name: "B", data: [[{ v: 1 }]] },
    ];
    const files = memoryFiles({ [relPath]: JSON.stringify(saved) });
    const stored = (): SpreadsheetSheet[] => JSON.parse(files.store.get(relPath) ?? "[]");
    const edit = async (settings: unknown, edits: unknown[] = []) => {
      const args = { title: "T", path, edits };
      Object.assign(args, { settings });
      return pluginCore.execute(hostContext(files), args);
    };
    const reply = await edit({ dateOrder: "DMY" });
    assert.deepEqual(stored()[0]?.settings, { locale: "en-US", dateOrder: "DMY" });
    assert.match(reply.message, /Workbook settings: locale "en-US"; dates such as 03\/04\/2025 read day first/);
    await edit({ locale: null }, [{ op: "deleteSheet", sheet: "A" }]);
    assert.deepEqual(stored(), [{ name: "B", data: [[{ v: 1 }]], settings: { dateOrder: "DMY" } }]);
    await assert.rejects(edit({ locale: 5 }), /settings\.locale/);
    assert.deepEqual(stored(), [{ name: "B", data: [[{ v: 1 }]], settings: { dateOrder: "DMY" } }]);
    const unchanged = await edit(undefined, [{ op: "set", cell: "A1", v: 1 }]);
    assert.doesNotMatch(unchanged.message, /Workbook settings/);
    assert.deepEqual(stored()[0]?.settings, { dateOrder: "DMY" });
  });
});
