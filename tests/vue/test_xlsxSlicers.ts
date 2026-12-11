// Table slicers in the Excel download (#1364): which slicers the file holds and which the reply names as left out,
// the parts compared with those Excel saved in table_slicer.xlsx (fixtures/xlsx-filters, from Formulon; see its
// NOTICE), and over generated workbooks, downloading and opening again gives back the slicers the rule writes.
// Rerun with XLSX_SLICER_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { xlsxBytes } from "../../src/vue/excelDownload.js";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import { readSheetViews } from "../../src/core/filterViews.js";
import { filterViewNote } from "../../src/core/filterViewNote.js";
import { slicerPlan, slicersLeftOut } from "../../src/core/slicerExport.js";
import { drawnTables, obstaclesOn, writtenTables } from "../../src/core/writtenTables.js";
import { calculatedSpills } from "../../src/core/shownTexts.js";
import { engineSheetsOf } from "../../src/core/engineSheets.js";
import { tableSetOf } from "../../src/engine/tables.js";
import { indexToColumn } from "../../src/engine/parser.js";
import type { CellArea } from "../../src/vue/xlsxTables.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import type { DefinedNameSpec } from "../../src/engine/definedNames.js";
import { bytesFiles, packageParts } from "../core/xlsxBooks.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };
const NO_SPILLS = (): CellArea[] => [];
const spillsOf =
  (sheets: readonly SpreadsheetSheet[]) =>
  (index: number): CellArea[] =>
    calculatedSpills(sheets, index, NO_CUSTOM_FUNCTIONS);

/** A workbook's sheets after downloading it and opening the file. */
async function reopened(sheets: SpreadsheetSheet[]): Promise<SpreadsheetSheet[]> {
  const bytes = xlsxBytes(sheets, OPTIONS);
  return (await openedWorkbook({ file: "artifacts/book.xlsx" }, bytesFiles({ "book.xlsx": bytes }))).sheets;
}

const slicersOf = (sheet: SpreadsheetSheet | undefined): { col: number; title: string | null }[] => readSheetViews(sheet ?? {}).slicers;

const SALES = { name: "Sales", range: "A1:C4" };
const SALES_DATA = [
  ["Region", "Product", "Amount"],
  ["East", "A", 1],
  ["West", "B", 2],
  ["East", "B", 3],
];

describe("slicerPlan", () => {
  const tables = [...tableSetOf(engineSheetsOf([{ name: "S", tables: [SALES, { name: "Low", range: "E3:F5" }], data: [] }])).tables.values()];

  it("writes a slicer on a column of a table whose header is on row 1, and leaves out the others", () => {
    const plan = slicerPlan({ slicers: [{ column: "B", title: "P" }, { column: "D" }, { column: "E" }, { column: "A" }] }, tables);
    assert.deepEqual(
      plan.written.map(({ col, title, table }) => [col, title, table.name]),
      [
        [1, "P", "Sales"],
        [0, null, "Sales"],
      ],
    );
    assert.deepEqual(plan.leftOut, [
      { col: 3, why: "table" },
      { col: 4, why: "table" },
    ]);
  });

  it("leaves out a slicer whose title an Excel part does not keep as written", () => {
    const plan = slicerPlan(
      {
        slicers: [
          { column: "A", title: "a\u0001b" },
          { column: "B", title: "_x0041_" },
          { column: "C", title: " Fine " },
        ],
      },
      tables,
    );
    assert.deepEqual(plan.leftOut, [
      { col: 0, why: "title" },
      { col: 1, why: "title" },
    ]);
    assert.deepEqual(
      plan.written.map(({ title }) => title),
      ["Fine"],
    );
  });

  it("writes nothing for a sheet without slicers", () => {
    assert.deepEqual(slicerPlan({}, tables), { written: [], leftOut: [] });
    assert.deepEqual(slicerPlan({ slicers: "A" }, tables), { written: [], leftOut: [] });
  });
});

const salesTexts = (): string[][] => SALES_DATA.map((row) => row.map(String));

describe("the reply names the slicers the Excel download leaves out", () => {
  it("after the sheet's slicers, with why", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", tables: [SALES], data: SALES_DATA, slicers: [{ column: "A", title: "Region" }, { column: "E" }] }];
    assert.equal(
      filterViewNote(sheets, salesTexts, salesTexts, NO_SPILLS),
      ' Filter views (the person picks one above the sheet; the data is unchanged): "S" has slicers on A (Region), E; the Excel download leaves out the slicer on E (no table with its header on row 1 holds the column, and Excel\'s slicers filter a table).',
    );
  });

  it("not at all when every slicer is written", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", tables: [SALES], data: SALES_DATA, slicers: [{ column: "A" }] }];
    assert.doesNotMatch(filterViewNote(sheets, salesTexts, salesTexts, NO_SPILLS), /leaves out/);
    assert.deepEqual(slicersLeftOut(sheets, NO_SPILLS), [[]]);
    assert.deepEqual(slicersLeftOut([{ name: "S", data: [] }], NO_SPILLS), [[]]);
  });

  it("for a table the download leaves out, as one meeting a merged block", async () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", tables: [SALES], data: SALES_DATA, merges: ["A1:B1"], slicers: [{ column: "A" }] }];
    assert.match(filterViewNote(sheets, salesTexts, salesTexts, NO_SPILLS), /leaves out the slicer on A \(no table/);
    assert.deepEqual(slicersOf((await reopened(sheets))[0]), []);
  });
});

/** Every element of `xml` as its path of local names with its attributes' local names, `uri` and `Requires` with their values. */
function skeleton(xml: string): Set<string> {
  const stack: string[] = [];
  const paths = new Set<string>();
  [...xml.replace(/<\?[^>]*\?>/g, "").matchAll(/<(\/?)([\w:.-]+)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>/g)].forEach(
    ([, closing, tag = "", attributes = "", selfClosed]) => {
      const local = tag.replace(/^[\w.-]+:/, "");
      if (closing === "/") return void stack.pop();
      const kept = [...attributes.matchAll(/([\w:.-]+)="([^"]*)"/g)]
        .map(([, name = "", value]) => [name.replace(/^[\w.-]+:/, ""), name, value] as const)
        .filter(([localName, name]) => !name.startsWith("xmlns") && name !== "mc:Ignorable" && localName !== "uid")
        .map(([localName, , value]) => (localName === "uri" || localName === "Requires" ? `${localName}=${value}` : localName))
        .toSorted();
      paths.add([...stack, `${local}[${kept.join(",")}]`].join("/"));
      if (selfClosed !== "/") stack.push(local);
    },
  );
  return paths;
}

/** The slicer parts of a package by kind, with the sheet's and the workbook's elements that tie them in. */
function slicerSkeletons(parts: ReadonlyMap<string, string>): Record<string, Set<string>> {
  const filtered = (path: string, keep: RegExp): Set<string> => new Set([...skeleton(parts.get(path) ?? "")].filter((entry) => keep.test(entry)));
  return {
    cache: skeleton(parts.get("xl/slicerCaches/slicerCache1.xml") ?? ""),
    slicers: skeleton(parts.get("xl/slicers/slicer1.xml") ?? ""),
    drawing: skeleton(parts.get("xl/drawings/drawing1.xml") ?? ""),
    sheet: filtered("xl/worksheets/sheet1.xml", /\/(?:drawing|extLst)\b/),
    workbook: filtered("xl/workbook.xml", /\/(?:definedNames|extLst)\b/),
  };
}

/** The content types and relationship types of a package's slicer parts. */
function slicerPlumbing(parts: ReadonlyMap<string, string>): string[] {
  const types = [...(parts.get("[Content_Types].xml") ?? "").matchAll(/PartName="\/xl\/(?:slicer|drawings\/drawing)[^"]*" ContentType="([^"]*)"/g)];
  const rels = [...parts.entries()]
    .filter(([path]) => path.endsWith(".rels"))
    .flatMap(([, xml]) => Array.from(xml.matchAll(/Type="([^"]*(?:slicer|drawing)[^"]*)"/gi)));
  return [...new Set([...types, ...rels].map((match) => match[1] ?? ""))].toSorted();
}

// What Excel writes that the download leaves out: the shape's creation id, and the look and size of the shape that
// stands in for the slicer in a reader without slicers.
const EXCEL_ONLY = [
  /\/cNvPr\/extLst\b/,
  /\/Fallback\/sp\/spPr\/(?:xfrm|solidFill|ln)\b/,
  /\/r\/rPr\b/,
  /\/workbookPr\b|ext\[uri=\{79F54976-1DA5-4618-B147-4CDE4B953A38\}\]$/,
];

/** A package's first slicer cache's `x15:tableSlicerCache` element. */
const tableCache = (parts: ReadonlyMap<string, string>): string | undefined =>
  /<x15:tableSlicerCache [^>]*\/>/.exec(parts.get("xl/slicerCaches/slicerCache1.xml") ?? "")?.[0];

describe("the slicer parts, compared with those Excel saved", () => {
  const excel = packageParts(new Uint8Array(readFileSync(new URL("../core/fixtures/xlsx-filters/table_slicer.xlsx", import.meta.url))));
  const sheets: SpreadsheetSheet[] = [
    {
      name: "Sheet1",
      tables: [{ name: "Sales", range: "A1:B3" }],
      slicers: [{ column: "A", title: "Product" }],
      data: [
        ["Product", "Amount"],
        ["A", 10],
        ["B", 20],
      ],
    },
  ];
  const ours = packageParts(xlsxBytes(sheets, OPTIONS));

  it("writes each part with the elements and attributes Excel writes", () => {
    const [mine, theirs] = [slicerSkeletons(ours), slicerSkeletons(excel)];
    (["cache", "slicers", "sheet"] as const).forEach((kind) => assert.deepEqual([...mine[kind]].toSorted(), [...theirs[kind]].toSorted(), kind));
    const workbookExtra = [...(theirs["workbook"] ?? [])].filter((entry) => !(mine["workbook"] ?? new Set()).has(entry));
    assert.deepEqual(
      workbookExtra.filter((entry) => !EXCEL_ONLY.some((rule) => rule.test(entry))),
      [],
    );
    assert.deepEqual(
      [...(mine["workbook"] ?? [])].filter((entry) => !(theirs["workbook"] ?? new Set()).has(entry)),
      [],
    );
    const drawingExtra = [...(theirs["drawing"] ?? [])].filter((entry) => !(mine["drawing"] ?? new Set()).has(entry));
    assert.deepEqual(
      drawingExtra.filter((entry) => !EXCEL_ONLY.some((rule) => rule.test(entry))),
      [],
    );
    assert.deepEqual(
      [...(mine["drawing"] ?? [])].filter((entry) => !(theirs["drawing"] ?? new Set()).has(entry)),
      [],
    );
  });

  it("names the same table and column, and gives the parts Excel's content and relationship types", () => {
    assert.equal(tableCache(ours), tableCache(excel));
    assert.deepEqual(slicerPlumbing(ours), slicerPlumbing(excel));
    assert.match(ours.get("xl/slicers/slicer1.xml") ?? "", /caption="Product"/);
  });
});

describe("cache and slicer names", () => {
  it("are clear of the workbook's defined names, its tables and each other", async () => {
    const sheets: SpreadsheetSheet[] = [
      {
        name: "S",
        tables: [{ name: "Slicer_Region", range: "A1:B3" }],
        names: [{ name: "Slicer_Region1", refersTo: "=1" }],
        slicers: [{ column: "A" }, { column: "B" }],
        data: [
          ["Region", "Region"],
          ["a", "b"],
          ["c", "d"],
        ],
      },
    ];
    const parts = packageParts(xlsxBytes(sheets, OPTIONS));
    const caches = [...(parts.get("xl/workbook.xml") ?? "").matchAll(/<definedName name="([^"]*)">#N\/A</g)].map((match) => match[1]);
    // The table names its second column Region2, as Excel renames a repeated header.
    assert.deepEqual(caches, ["Slicer_Region2", "Slicer_Region21"]);
    assert.deepEqual(
      [...(parts.get("xl/slicers/slicer1.xml") ?? "").matchAll(/<slicer name="([^"]*)"/g)].map((match) => match[1]),
      ["Region", "Region2"],
    );
    assert.deepEqual(slicersOf((await reopened(sheets))[0]), [
      { col: 0, title: null },
      { col: 1, title: null },
    ]);
  });
});

const SEED = Number(process.env["XLSX_SLICER_SEED"] ?? Date.now() % 1_000_000);
const WORKBOOKS = 30;
const MAX_SHEETS = 3;
const MAX_WIDTH = 6;
const MAX_DATA_ROWS = 4;
const MAX_SLICERS = 4;
const MERGE_CHANCE = 0.2;
const HEADERS = ["Region", "Product", "Amount", "a & b", "<x>", 'q"t', "日本", "", "Slicer_Region", "tab\there", "_x0041_"];
const TITLES: readonly unknown[] = ["(none)", null, "", "  ", "T", "Title <&>\"'", "日本語", "a\u0001b", "_x0041_", "  padded  ", 7];
const TABLE_NAMES = ["Sales", "Data", "Slicer_Product", "Book", "Sheet_Table"];

/** A generated sheet: headers on its first row, tables over its columns, slicers on any column. */
function generatedSheet(random: Random, index: number, names: string[]): SpreadsheetSheet {
  const width = 2 + Math.floor(random() * (MAX_WIDTH - 1));
  const rows = 2 + Math.floor(random() * MAX_DATA_ROWS);
  const data = Array.from({ length: rows }, (_, row) => Array.from({ length: width }, (__, col) => (row === 0 ? pick(random, HEADERS) : row * width + col)));
  const split = 1 + Math.floor(random() * (width - 1));
  const spans = [
    [0, split - 1],
    [split, width - 1],
  ].filter(() => random() < 0.6);
  const tables = spans.flatMap(([first = 0, last = 0]) => {
    const name = names.shift();
    const top = random() < 0.8 ? 1 : 2;
    return name === undefined ? [] : [{ name, range: `${indexToColumn(first)}${top}:${indexToColumn(last)}${rows}` }];
  });
  const slicers = Array.from({ length: Math.floor(random() * (MAX_SLICERS + 1)) }, () => {
    const [column, title] = [indexToColumn(Math.floor(random() * (width + 2))), pick(random, TITLES)];
    return title === "(none)" ? { column } : { column, title };
  });
  const merges = random() < MERGE_CHANCE ? [`A${rows}:B${rows}`] : [];
  return { name: `S${index + 1}`, data, tables, slicers, merges };
}

/** The slicers the rule writes for each sheet, with the tables the reply reads: those the download writes. */
function expectedSlicers(sheets: readonly SpreadsheetSheet[]): { col: number; title: string | null }[][] {
  const dataTables = drawnTables(sheets);
  const obstacles = sheets.map((sheet, index) => obstaclesOn(sheet, spillsOf(sheets)(index), dataTables[index] ?? []));
  const tables = writtenTables(engineSheetsOf(sheets), obstacles);
  return sheets.map((sheet, index) => slicerPlan(sheet, tables[index] ?? []).written.map(({ col, title }) => ({ col, title })));
}

describe("slicers in the Excel download, over generated workbooks", () => {
  it(`open again as the slicers the rule writes, the others named as left out (seed ${SEED})`, async () => {
    const random = seededRandom(SEED);
    const counts = { written: 0, leftOut: 0 };
    const workbooks = Array.from({ length: WORKBOOKS }, () => {
      const names = [...TABLE_NAMES].toSorted(() => random() - 0.5);
      return Array.from({ length: 1 + Math.floor(random() * MAX_SHEETS) }, (_, index) => generatedSheet(random, index, names));
    });
    const opened = await Promise.all(workbooks.map(reopened));
    workbooks.forEach((sheets, round) => {
      const [expected, leftOut] = [expectedSlicers(sheets), slicersLeftOut(sheets, spillsOf(sheets))];
      sheets.forEach((sheet, index) => {
        const label = `seed ${SEED} workbook ${round} sheet ${sheet.name}: ${JSON.stringify(sheet)}`;
        assert.deepEqual(slicersOf(opened[round]?.[index]), expected[index], label);
        assert.equal((expected[index]?.length ?? 0) + (leftOut[index]?.length ?? 0), slicersOf(sheet).length, label);
        counts.written += expected[index]?.length ?? 0;
        counts.leftOut += leftOut[index]?.length ?? 0;
      });
    });
    assert.ok(counts.written > 0 && counts.leftOut > 0, `both branches reached: ${JSON.stringify(counts)}`);
  });
});

/** The names of a package's slicer caches, from their parts. */
const cacheNamesOf = (parts: ReadonlyMap<string, string>): string[] =>
  [...parts.entries()]
    .filter(([path]) => path.startsWith("xl/slicerCaches/"))
    .map(([, xml]) => decodedAttribute(/<slicerCacheDefinition\b[^>]*?\sname="([^"]*)"/.exec(xml)?.[1] ?? ""));

/** Every `<definedName>` element of a package's workbook part, with its name. */
const definedNameElements = (parts: ReadonlyMap<string, string>): { name: string; element: string }[] =>
  [...(parts.get("xl/workbook.xml") ?? "").matchAll(/<definedName\b[^>]*?\bname="([^"]*)"[^>]*>[^<]*<\/definedName>/g)].map(([element, name = ""]) => ({
    name: decodedAttribute(name),
    element,
  }));

const decodedAttribute = (text: string): string =>
  text.replace(/&(lt|gt|quot|apos|amp);/g, (_, entity: string) => ({ lt: "<", gt: ">", quot: '"', apos: "'" })[entity] ?? "&");

/** Each cache's defined name, as Excel writes one: workbook-scoped, holding #N/A. */
function cacheNameElements(parts: ReadonlyMap<string, string>): string[] {
  const names = definedNameElements(parts);
  return cacheNamesOf(parts).map((cache) => {
    const matching = names.filter(({ name }) => name === cache);
    assert.equal(matching.length, 1, `one defined name for the cache ${cache}`);
    return (matching[0]?.element ?? "").replace(/\bname="[^"]*"/, 'name="…"');
  });
}

/** The names the reply lists as "defined names not kept", each followed by why. */
function namesNotKept(note: string): string[] {
  const listed = /The workbook's defined names not kept: ((?:"(?:[^"\\]|\\.)*" \([^)]*\)(?:, )?)+)\./.exec(note)?.[1] ?? "";
  return [...listed.matchAll(/"(?:[^"\\]|\\.)*"(?= \()/g)].map(([quoted]) => String(JSON.parse(quoted)));
}

/** The defined names the opened sheets keep, sorted. */
const namesKept = (sheets: readonly SpreadsheetSheet[]): string[] => sheets.flatMap((sheet) => (sheet.names ?? []).map(({ name }) => name)).toSorted();

/** A workbook downloaded, its package's parts, and the file opened again. */
async function downloadedAndOpened(sheets: SpreadsheetSheet[]): Promise<{ parts: Map<string, string>; sheets: SpreadsheetSheet[]; note: string }> {
  const bytes = xlsxBytes(sheets, OPTIONS);
  const opened = await openedWorkbook({ file: "artifacts/book.xlsx" }, bytesFiles({ "book.xlsx": bytes }));
  return { parts: packageParts(bytes), ...opened };
}

/** `names` without one entry per cache, the caches compared ignoring case. */
const withoutCaches = (names: readonly string[], caches: readonly string[]): string[] =>
  caches.reduce(
    (left, cache) => {
      const at = left.findIndex((name) => name.toUpperCase() === cache.toUpperCase());
      return at < 0 ? left : left.filter((_, place) => place !== at);
    },
    [...names],
  );

describe("the slicer caches' defined names", () => {
  const excel = packageParts(new Uint8Array(readFileSync(new URL("../core/fixtures/xlsx-filters/table_slicer.xlsx", import.meta.url))));

  it("are written for each cache in the form Excel writes them", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "Sheet1", tables: [SALES], data: SALES_DATA, slicers: [{ column: "A" }, { column: "B", title: "P" }] }];
    const ours = packageParts(xlsxBytes(sheets, OPTIONS));
    const form = cacheNameElements(excel);
    assert.deepEqual(form, ['<definedName name="…">#N/A</definedName>']);
    assert.deepEqual(cacheNameElements(ours), [...form, ...form]);
  });

  it("are neither kept nor listed as dropped on opening the download, whose other names are kept", async () => {
    const names = [{ name: "Rate", refersTo: "=1" }];
    const kept = await downloadedAndOpened([{ name: "S", tables: [SALES], data: SALES_DATA, names, slicers: [{ column: "A" }, { column: "E" }] }]);
    assert.deepEqual(cacheNamesOf(kept.parts), ["Slicer_Region"]);
    assert.deepEqual(namesNotKept(kept.note), []);
    assert.deepEqual(kept.sheets[0]?.names, names);
  });

  it("are not written for a slicer the download leaves out, as one on a table meeting a merged block", async () => {
    const merged = await downloadedAndOpened([{ name: "S", tables: [SALES], data: SALES_DATA, merges: ["A1:B1"], slicers: [{ column: "A" }] }]);
    assert.deepEqual(cacheNamesOf(merged.parts), []);
    assert.equal(definedNameElements(merged.parts).length, 0);
    assert.doesNotMatch(merged.note, /defined names not kept/);
  });
});

const NAME_TEXTS = ["Rate", "Slicer_Region", "Slicer_Product", "slicer_amount", "Tax"];
const MAX_NAMES = 2;

/** `sheet` with up to two defined names, some spelled as the caches the download would pick. */
function withGeneratedNames(random: Random, sheet: SpreadsheetSheet): SpreadsheetSheet {
  const names = Array.from({ length: Math.floor(random() * (MAX_NAMES + 1)) }, (): DefinedNameSpec => ({
    name: pick(random, NAME_TEXTS),
    refersTo: "=1",
    scope: random() < 0.5 ? "sheet" : "workbook",
  }));
  return { ...sheet, names };
}

describe("the slicer caches' defined names over generated workbooks", () => {
  it(`are not kept on opening the download, every other name is, and the round trip keeps the slicers (seed ${SEED})`, async () => {
    const random = seededRandom(SEED);
    const workbooks = Array.from({ length: WORKBOOKS }, () => {
      const names = [...TABLE_NAMES].toSorted(() => random() - 0.5);
      return Array.from({ length: 1 + Math.floor(random() * MAX_SHEETS) }, (_, index) => withGeneratedNames(random, generatedSheet(random, index, names)));
    });
    const counts = { caches: 0, otherNames: 0 };
    await Promise.all(
      workbooks.map(async (sheets, round) => {
        const label = `seed ${SEED} workbook ${round}: ${JSON.stringify(sheets)}`;
        const first = await downloadedAndOpened(sheets);
        const [caches, written] = [cacheNamesOf(first.parts), definedNameElements(first.parts).map(({ name }) => name)];
        assert.equal(cacheNameElements(first.parts).length, caches.length, label);
        assert.deepEqual(namesNotKept(first.note), [], label);
        assert.deepEqual(namesKept(first.sheets), withoutCaches(written, caches).toSorted(), label);
        const again = await downloadedAndOpened(first.sheets);
        assert.deepEqual(again.sheets.map(slicersOf), first.sheets.map(slicersOf), label);
        assert.deepEqual(namesNotKept(again.note), [], label);
        assert.deepEqual(
          namesKept(again.sheets),
          withoutCaches(
            definedNameElements(again.parts).map(({ name }) => name),
            cacheNamesOf(again.parts),
          ).toSorted(),
          label,
        );
        counts.caches += caches.length;
        counts.otherNames += written.length - caches.length;
      }),
    );
    assert.ok(counts.caches > 0 && counts.otherNames > 0, `both kinds of names reached: ${JSON.stringify(counts)}`);
  });
});
