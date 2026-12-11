// CSV import options (`csv: { encoding, decimal, thousands, naValues, skipRows, header }`): files pandas
// read_csv read with the same options, the rules behind them, and that a CSV with no options loads as before.
// Regenerate the fixture with `python3 -I tests/tools/generate_csv_options_reference.py && yarn format`.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { FileOps } from "gui-chat-protocol";
import { sheetsFromCsv } from "../../src/core/csvImport.js";
import { decodeCsvBytes } from "../../src/core/csvDecode.js";
import { looksDecimalComma, plainNumberText } from "../../src/core/csvNumbers.js";
import { csvOptionsOf } from "../../src/core/csvOptions.js";
import { detectTakenDelimiter } from "../../src/core/csvDetect.js";
import { csvFieldValue, csvReadValue, csvTextValue, DEFAULT_CSV_READING } from "../../src/core/csvCells.js";
import { isRecord } from "../../src/engine/guards.js";
import { memoryFiles } from "./memoryFiles.js";

/** `files.artifacts` holding one file's bytes at `d/x.csv`. */
function bytesFiles(bytes: Uint8Array): FileOps {
  const files = memoryFiles({ "d/x.csv": "" });
  return { ...files, readBytes: async () => bytes, stat: async () => ({ mtimeMs: 0, size: bytes.length }) };
}

interface OptionsCase {
  name: string;
  encoding: string;
  bytes: Uint8Array;
  csv: Record<string, unknown>;
  values: unknown[][];
}

function optionsCases(): OptionsCase[] {
  const recorded: unknown = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures/csv/pandas_options.json"), "utf8"));
  assert.ok(isRecord(recorded) && Array.isArray(recorded["cases"]) && recorded["cases"].length > 0);
  return recorded["cases"].map((entry: unknown) => {
    assert.ok(isRecord(entry) && typeof entry["name"] === "string" && typeof entry["encoding"] === "string" && typeof entry["bytes"] === "string");
    const { csv, values } = entry;
    assert.ok(isRecord(csv) && Array.isArray(values) && values.every(Array.isArray));
    return { name: entry["name"], encoding: entry["encoding"], bytes: Buffer.from(entry["bytes"], "base64"), csv, values };
  });
}

// A header kept as text is the formula giving it when the engine would read it as a number.
const TEXT_FORMULA = /^="(.*)"$/s;
const meaning = (cell: unknown): unknown => {
  if (cell === null) return null;
  assert.ok(isRecord(cell));
  const value = cell["v"];
  const quoted = typeof value === "string" ? TEXT_FORMULA.exec(value)?.[1] : undefined;
  return quoted === undefined ? value : quoted.replaceAll('""', '"');
};

async function loadedValues(bytes: Uint8Array, csv: Record<string, unknown>): Promise<{ values: unknown[][]; note: string }> {
  const { sheets, note } = await sheetsFromCsv([{ name: "S", csv: { ...csv, file: "artifacts/d/x.csv" } }], bytesFiles(bytes));
  const [sheet] = sheets;
  assert.ok(isRecord(sheet) && Array.isArray(sheet["data"]));
  return { values: sheet["data"].map((row: unknown) => (Array.isArray(row) ? row.map(meaning) : [])), note };
}

describe("a CSV file loads with its options as pandas read_csv reads it", () => {
  const cases = optionsCases();
  it(`with the encoding detected (${cases.length} files)`, async () => {
    await Promise.all(cases.map(async ({ name, bytes, csv, values }) => assert.deepEqual((await loadedValues(bytes, csv)).values, values, name)));
  });
  it("with the encoding given by its Python name", async () => {
    await Promise.all(
      cases.map(async ({ name, bytes, csv, encoding, values }) => assert.deepEqual((await loadedValues(bytes, { ...csv, encoding })).values, values, name)),
    );
  });
  it("covering Shift_JIS, UTF-8 with and without a byte-order mark, and UTF-16", () => {
    assert.deepEqual([...new Set(cases.map(({ encoding }) => encoding))].toSorted(), ["cp932", "utf-16", "utf-8", "utf-8-sig"]);
  });
});

const encoded = (text: string, encoding: "utf-8" | "utf-16le"): Uint8Array => Buffer.from(text, encoding === "utf-8" ? "utf8" : "utf16le");
// 東京,① in Shift_JIS (CP932), as Japanese Excel saves it.
const SHIFT_JIS_TOKYO = new Uint8Array([0x93, 0x8c, 0x8b, 0x9e, 0x2c, 0x87, 0x40]);

describe("decodeCsvBytes", () => {
  it("reads valid UTF-8 as UTF-8, keeping a byte-order mark for the CSV reader to drop", () => {
    assert.deepEqual(decodeCsvBytes(encoded("a,é\n", "utf-8"), null), { text: "a,é\n", encoding: "utf-8", source: "utf-8" });
    assert.deepEqual(decodeCsvBytes(encoded("﻿a", "utf-8"), null), { text: "\uFEFFa", encoding: "utf-8", source: "byte-order mark" });
    assert.deepEqual(decodeCsvBytes(new Uint8Array(), null), { text: "", encoding: "utf-8", source: "utf-8" });
  });
  it("reads bytes that are not UTF-8 as Shift_JIS, and UTF-16 by its byte-order mark", () => {
    assert.deepEqual(decodeCsvBytes(SHIFT_JIS_TOKYO, null), { text: "東京,①", encoding: "shift_jis", source: "not utf-8" });
    assert.deepEqual(decodeCsvBytes(encoded("﻿x;1", "utf-16le"), null), { text: "\uFEFFx;1", encoding: "utf-16le", source: "byte-order mark" });
  });
  it("replaces bytes neither UTF-8 nor Shift_JIS reads", () => {
    const decoded = decodeCsvBytes(new Uint8Array([0x61, 0xff, 0xff]), null);
    assert.equal(decoded.source, "undecodable");
    assert.ok(decoded.text.startsWith("a") && decoded.text.includes("�"));
  });
  it("reads the encoding given, under its WHATWG or Python name", () => {
    assert.equal(decodeCsvBytes(SHIFT_JIS_TOKYO, "CP932").text, "東京,①");
    assert.equal(decodeCsvBytes(new Uint8Array([0x63, 0x61, 0x66, 0xe9]), "latin1").text, "café");
    assert.equal(decodeCsvBytes(encoded("﻿ok", "utf-8"), "utf_8_sig").text, "\uFEFFok");
    assert.throws(() => decodeCsvBytes(SHIFT_JIS_TOKYO, "klingon"), /csv\.encoding "klingon" is not an encoding/);
  });
});

describe("plainNumberText", () => {
  const comma = { decimal: ",", thousands: "." } as const;
  it("reads a decimal comma and groups of three", () => {
    assert.equal(plainNumberText("1.234,56", comma), "1234.56");
    assert.equal(plainNumberText("-0,5", comma), "-0.5");
    assert.equal(plainNumberText(",5", comma), ".5");
    assert.equal(plainNumberText("1234,5e3", comma), "1234.5e3");
    assert.equal(plainNumberText("1 234 567", { decimal: ".", thousands: " " }), "1234567");
  });
  it("leaves text, misgrouped digits and the other mark alone", () => {
    ["1.2.3", "12.34", "1.5,", "1,2,3", "abc", "", "-", "1.234.5678", "1.5"].forEach((text) => assert.equal(plainNumberText(text, comma), null, text));
    assert.equal(plainNumberText("1.234", { decimal: ",", thousands: null }), null);
  });
});

describe("looksDecimalComma", () => {
  it("spots a decimal comma the default reading leaves as text", () => {
    ["1,5", "-0,25", "1.234,56", " 12,3456 "].forEach((field) => assert.ok(looksDecimalComma(field), field));
    ["1,500", "a,b", "1.5", "1,234,567", "", ","].forEach((field) => assert.ok(!looksDecimalComma(field), field));
  });
});

describe("csvReadValue and csvTextValue", () => {
  const reading = { format: { decimal: ",", thousands: "." }, naValues: new Set(["-", "N/A"]), header: false } as const;
  it("reads markers as empty, numbers in the format, and keeps the default's dot-number as text", () => {
    assert.equal(csvReadValue("-", reading), null);
    assert.equal(csvReadValue("1.234,5", reading), 1234.5);
    assert.equal(csvReadValue("1.5", reading), '="1.5"');
    assert.equal(csvReadValue("007", reading), "007");
    assert.equal(csvReadValue("TRUE", reading), true);
    assert.equal(csvReadValue("2025-01-15", reading), "2025-01-15");
    assert.equal(csvReadValue("25%", reading), "25%");
    assert.equal(csvReadValue("'=x", reading), '="=x"');
  });
  it("reads as the default does with no options", () => {
    ["1,5", "1.5", "", "N/A", "007", "=A1", "TRUE"].forEach((field) => assert.deepEqual(csvReadValue(field, DEFAULT_CSV_READING), csvFieldValue(field), field));
  });
  it("keeps a header field as its text", () => {
    assert.equal(csvTextValue("2024"), '="2024"');
    assert.equal(csvTextValue("1,500"), '="1,500"');
    assert.equal(csvTextValue("地域"), "地域");
    assert.equal(csvTextValue("=x"), '="=x"');
    assert.equal(csvTextValue(""), null);
  });
});

describe("csvOptionsOf", () => {
  it("defaults to detecting the encoding and reading numbers as written in JavaScript", () => {
    assert.deepEqual(csvOptionsOf({}), {
      encoding: null,
      format: { decimal: ".", thousands: null },
      formatGiven: false,
      naValues: [],
      skipRows: 0,
      header: null,
      comment: null,
      skipFooter: 0,
    });
  });
  it("takes a workbook's number format as the default", () => {
    assert.deepEqual(csvOptionsOf({}, { decimal: ",", thousands: "." }).format, { decimal: ",", thousands: "." });
    assert.deepEqual(csvOptionsOf({ thousands: null }, { decimal: ",", thousands: "." }).format, { decimal: ",", thousands: null });
  });
  it("refuses what it cannot read", () => {
    assert.throws(() => csvOptionsOf({ encoding: "nope" }), /csv\.encoding must name an encoding/);
    assert.throws(() => csvOptionsOf({ decimal: ";" }), /csv\.decimal must be one of/);
    assert.throws(() => csvOptionsOf({ thousands: "_" }), /csv\.thousands must be one of/);
    assert.throws(() => csvOptionsOf({ decimal: ",", thousands: "," }), /must differ/);
    assert.throws(() => csvOptionsOf({ naValues: "N/A" }), /csv\.naValues must be a list/);
    assert.throws(() => csvOptionsOf({ skipRows: -1 }), /csv\.skipRows must be a whole number of at least 0/);
    assert.throws(() => csvOptionsOf({ header: 0 }), /csv\.header must be a whole number of at least 1/);
    assert.throws(() => csvOptionsOf({ header: 1.5 }), /csv\.header/);
  });
});

describe("sheetsFromCsv with options", () => {
  const REPORT = "売上レポート\n\n地域;2024;金額\n東京;1.234,5;N/A\n大阪;-;12,25\n";
  it("skips title rows, keeps the header as text, and reads the numbers and markers", async () => {
    const csv = { text: REPORT, skipRows: 2, header: 1, decimal: ",", thousands: ".", naValues: ["N/A", "-"] };
    const { sheets, note } = await sheetsFromCsv([{ name: "R", csv }], null);
    assert.deepEqual(sheets, [
      {
        name: "R",
        data: [
          [{ v: "地域" }, { v: '="2024"' }, { v: "金額" }],
          [{ v: "東京" }, { v: 1234.5 }, null],
          [{ v: "大阪" }, null, { v: 12.25 }],
        ],
      },
    ]);
    assert.match(note, /semicolon-separated\): 3 rows, 3 columns, row 1 is the header \(row 3 of the file\), kept as text\./);
    assert.match(note, /Numbers were read with "," as the decimal mark and "\." between thousands\. 2 fields matching csv\.naValues were left empty\./);
  });
  it("says which encoding it detected in a file", async () => {
    const { sheets, note } = await sheetsFromCsv([{ name: "J", csv: { file: "artifacts/d/x.csv" } }], bytesFiles(SHIFT_JIS_TOKYO));
    assert.deepEqual(sheets, [{ name: "J", data: [[{ v: "東京" }, { v: "①" }]] }]);
    assert.match(note, /Its bytes are not UTF-8, so it was read as Shift_JIS \(CP932\) \(detected\)/);
    const given = await sheetsFromCsv([{ name: "J", csv: { file: "artifacts/d/x.csv", encoding: "cp932" } }], bytesFiles(SHIFT_JIS_TOKYO));
    assert.match(given.note, /It was read as Shift_JIS \(CP932\), as csv\.encoding asked\./);
  });
  it("points at decimal commas it leaves as text when no decimal was given", async () => {
    const { sheets, note } = await sheetsFromCsv([{ name: "E", csv: { text: "a;b\n1,5;2\n" } }], null);
    assert.deepEqual(sheets, [
      {
        name: "E",
        data: [
          [{ v: "a" }, { v: "b" }],
          [{ v: "1,5" }, { v: 2 }],
        ],
      },
    ]);
    assert.match(note, /Fields such as "1,5" look like numbers written with a decimal comma and stayed text; give csv\.decimal ","/);
  });
  it("starts at the row after those skipped, without a header", async () => {
    const { sheets, note } = await sheetsFromCsv([{ name: "K", csv: { text: "x\ny\n1,2\n", skipRows: 2 } }], null);
    assert.deepEqual(sheets, [{ name: "K", data: [[{ v: 1 }, { v: 2 }]] }]);
    assert.match(note, /row 1 is row 3 of the file\./);
    const past = await sheetsFromCsv([{ name: "K", csv: { text: "x\ny\n", skipRows: 1, header: 2 } }], null);
    assert.deepEqual(past.sheets, [{ name: "K", data: [[]] }]);
    assert.match(past.note, /No rows were left: the file has only 2\./);
  });
  it("refuses an encoding for text, and a wrong option with the sheet's name", async () => {
    await assert.rejects(sheetsFromCsv([{ name: "T", csv: { text: "a", encoding: "utf-8" } }], null), /Sheet "T": csv\.encoding applies to csv\.file only/);
    await assert.rejects(sheetsFromCsv([{ name: "T", csv: { text: "a", header: 0 } }], null), /Sheet "T": csv\.header must be a whole number/);
  });
});

// Fields mixing what changes meaning across options: marks, markers, codes, logicals, formulas, scripts.
const PIECES = [
  "a",
  " ",
  ",",
  ";",
  '"',
  "\n",
  "\r\n",
  "1",
  "-2.5",
  "007",
  "TRUE",
  "=A1",
  "'=x",
  "1,5",
  "1.234,56",
  "1,500",
  "N/A",
  "-",
  "25%",
  "日本",
  "é",
  "﻿",
];
const DELIMITERS = [",", ";", "\t", "|"] as const;

/** A generated CSV text from a seeded sequence of choices. */
function generatedCsv(next: () => number): string {
  const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] ?? items[0];
  const field = (): string => Array.from({ length: Math.floor(next() * 4) }, () => pick(PIECES)).join("");
  const delimiter = pick(DELIMITERS);
  return Array.from({ length: 1 + Math.floor(next() * 5) }, () => Array.from({ length: 1 + Math.floor(next() * 4) }, field).join(delimiter)).join("\n");
}

const LCG_MULTIPLIER = 1103515245;
const LCG_INCREMENT = 12345;
const LCG_MODULUS = 2 ** 31;
const SEED = 1228;
const GENERATED = 500;

describe("a CSV with no options loads from a UTF-8 file exactly as from its text", () => {
  it(`on generated CSVs (seed ${SEED})`, async () => {
    const state = { value: SEED };
    const next = (): number => (state.value = (state.value * LCG_MULTIPLIER + LCG_INCREMENT) % LCG_MODULUS) / LCG_MODULUS;
    const texts = Array.from({ length: GENERATED }, () => generatedCsv(next));
    await Promise.all(
      texts.map(async (text) => {
        const fromText = await sheetsFromCsv([{ name: "S", csv: { text } }], null);
        const fromFile = await sheetsFromCsv([{ name: "S", csv: { file: "artifacts/d/x.csv" } }], bytesFiles(encoded(text, "utf-8")));
        assert.deepEqual(fromFile, fromText, JSON.stringify(text));
      }),
    );
  });
});

describe("detectTakenDelimiter with skipRows and header", () => {
  it("reads the delimiter on the first row taken, past the rows skipped and those above the header", () => {
    assert.equal(detectTakenDelimiter("t\r\nu\nh;x\n1;2", { skipRows: 2, header: null }), ";");
    assert.equal(detectTakenDelimiter("t\rh;x\n", { skipRows: 0, header: 2 }), ";");
    assert.equal(detectTakenDelimiter("a|b", { skipRows: 0, header: null }), "|");
    assert.equal(detectTakenDelimiter("a;b\nc", { skipRows: 5, header: 1 }), ",");
  });
});
