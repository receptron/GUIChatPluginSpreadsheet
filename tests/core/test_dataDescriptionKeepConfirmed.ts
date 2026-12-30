// Keeping confirmations through `accept` (Revision 25, §5 line 71, invariant 3): only properties the caller established
// are re-derived unchanged from the same cells stay confirmed, and a claim the two readings disprove is refused.

import type { DataRef } from "gui-chat-protocol";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { accept } from "../../src/core/dataDescription/accept.js";
import { applyAccept, type DerivedFrom, type Rebuilt } from "../../src/core/dataDescription/acceptEdit.js";
import { isRecord } from "../../src/core/dataDescription/checks.js";
import type { ConfirmChange, FieldAnswer, PartAnswer } from "../../src/core/dataDescription/confirmEdit.js";
import { keptProblem } from "../../src/core/dataDescription/keepConfirmed.js";
import { readFiles } from "../../src/core/dataDescription/readFiles.js";
import { readVerified } from "../../src/core/dataDescription/readVerified.js";
import { descriptionKey } from "../../src/core/dataDescription/paths.js";
import type { DataDescription, DataPart } from "../../src/core/dataDescription/types.js";
import { DataChangedError, FilesChangedError } from "../../src/core/dataDescription/errors.js";
import { PART_ID, SALES_CSV, SALES_ID, imported, refusesUnchanged, stored } from "./dataDescriptions.js";
import { forTrials, pick, type Random } from "./seededRandom.js";

type Table = Record<string, unknown>;

const BASE: Table = {
  range: "A1:B3",
  headerRows: 1,
  csv: { delimiter: "," },
  confirmed: ["headerRows", "csv", "exclude"],
  fields: [
    { column: "A", role: "label", confirmed: ["role"] },
    { column: "B", role: "value", unit: "JPY", confirmed: ["role", "unit", "type"] },
  ],
};

const partWith = (table: Table, id = PART_ID): DataPart => ({ id, kind: "table", extensions: { "table@1": table } });
const keepOf = (claim: Omit<PartAnswer, "part">, part = PART_ID): ConfirmChange => ({ parts: [{ part, ...claim }] });
const problemFor = (rebuilt: Table, claim: Omit<PartAnswer, "part">): string | null => keptProblem([partWith(BASE)], [partWith(rebuilt)], keepOf(claim));
const withFields = (...fields: Table[]): Table => ({ ...BASE, fields });
const field = (column: string, extra: Table = {}): Table => ({ column, role: "value", ...extra });

const SHA256_HEX_CHARS = 64;
const SNAPSHOT = { sha256: "0".repeat(SHA256_HEX_CHARS), bytes: 0 };
/** The stored description the pure applyAccept cases start from. */
const STORED: DataDescription = {
  schema: "gui-chat-protocol/data-description@1",
  id: SALES_ID,
  format: "text/csv",
  interpretation: "r",
  describes: SNAPSHOT,
  parts: [partWith(BASE)],
};
const SAME_FILES = { describes: SNAPSHOT, members: [], discarded: [] };

describe("keptProblem: what the two readings can disprove", () => {
  it("lets through settings and field properties that were confirmed and are unchanged, absence included", () => {
    const fields: FieldAnswer[] = [
      { column: "a", confirm: ["role"] },
      { column: "B", confirm: ["role", "unit", "type"] },
    ];
    assert.equal(problemFor({ ...BASE, range: "A1:B4" }, { settings: ["headerRows", "csv", "exclude"], fields }), null);
    assert.equal(keptProblem([partWith(BASE)], [partWith(BASE, PART_ID.toUpperCase())], keepOf({ settings: ["headerRows"] })), null);
  });

  const refusals: [string, Table, Omit<PartAnswer, "part">, RegExp][] = [
    ["a setting not confirmed before", BASE, { settings: ["range"] }, /range was not confirmed/],
    ["a changed setting", { ...BASE, headerRows: 2 }, { settings: ["headerRows"] }, /headerRows changed/],
    ["a setting gained", { ...BASE, exclude: [{ range: "A3:B3", reason: "total", source: "user" }] }, { settings: ["exclude"] }, /exclude changed/],
    ["a sheet switch", { ...BASE, sheet: "Other" }, { settings: ["headerRows"] }, /reads another sheet/],
    ["a field moved column", withFields({ column: "C", role: "label" }), { fields: [{ column: "A", confirm: ["role"] }] }, /column A is not exactly one field/],
    ["a changed role", withFields({ column: "A", role: "id" }), { fields: [{ column: "A", confirm: ["role"] }] }, /role changed/],
    ["a unit removed", withFields({ column: "B", role: "value" }), { fields: [{ column: "B", confirm: ["unit"] }] }, /unit changed/],
    ["a field property not confirmed", BASE, { fields: [{ column: "A", confirm: ["type"] }] }, /type was not confirmed/],
  ];
  refusals.forEach(([title, rebuilt, claim, pattern]) =>
    it(`refuses ${title}`, () => {
      assert.match(problemFor(rebuilt, claim) ?? "", pattern);
    }),
  );

  it("refuses a confirmed setting that neither reading holds, unless its absence is a reading", () => {
    const stored = { ...BASE, confirmed: ["sheet", "missingValues"] };
    assert.match(keptProblem([partWith(stored)], [partWith(stored)], keepOf({ settings: ["sheet"] })) ?? "", /sheet is not held/);
    assert.equal(keptProblem([partWith(stored)], [partWith(stored)], keepOf({ settings: ["missingValues"] })), null);
  });

  it("refuses a column more than one field reads, in either order, on either reading", () => {
    const twins = [field("B", { unit: "JPY", confirmed: ["unit"] }), field("b", { unit: "USD", confirmed: ["unit"] })];
    const claim = { fields: [{ column: "B", confirm: ["unit" as const] }] };
    [twins, [...twins].reverse()].forEach((fields) => {
      assert.match(
        keptProblem([partWith(withFields(...fields))], [partWith(withFields(field("B", { unit: "JPY" })))], keepOf(claim)) ?? "",
        /not exactly one field/,
      );
      assert.match(
        keptProblem([partWith(withFields(field("B", { unit: "JPY", confirmed: ["unit"] })))], [partWith(withFields(...fields))], keepOf(claim)) ?? "",
        /not exactly one field/,
      );
    });
  });

  it("refuses a claim that sets a value, and a property whose stored object has no confirmed list", () => {
    const setting = keepOf({ fields: [{ column: "B", set: { unit: "USD" } }] });
    assert.match(keptProblem([partWith(BASE)], [partWith(BASE)], setting) ?? "", /sets values/);
    assert.match(keptProblem([partWith(BASE)], [partWith(BASE)], keepOf({ set: { missingValues: ["NA"] } })) ?? "", /sets values/);
    const inferred = withFields(field("B", { unit: "JPY" }));
    const { confirmed: _dropped, ...unlisted } = inferred;
    assert.match(
      keptProblem([partWith(inferred)], [partWith(inferred)], keepOf({ fields: [{ column: "B", confirm: ["unit"] }] })) ?? "",
      /unit was not confirmed/,
    );
    assert.match(keptProblem([partWith(unlisted)], [partWith(unlisted)], keepOf({ settings: ["headerRows"] })) ?? "", /headerRows was not confirmed/);
  });

  it("refuses a switch between two named sheets, and a changed field type", () => {
    const claim = keepOf({ settings: ["headerRows"] });
    assert.match(keptProblem([partWith({ ...BASE, sheet: "Sales" })], [partWith({ ...BASE, sheet: "Costs" })], claim) ?? "", /reads another sheet/);
    const typed = (type: string): Table => withFields(field("B", { type, confirmed: ["type"] }));
    assert.match(
      keptProblem([partWith(typed("number"))], [partWith(typed("date"))], keepOf({ fields: [{ column: "B", confirm: ["type"] }] })) ?? "",
      /type changed/,
    );
  });

  it("finds the claimed part by id, letter case aside, and never another part's confirmations", () => {
    assert.equal(keptProblem([partWith(BASE)], [partWith(BASE)], keepOf({ settings: ["headerRows"] }, PART_ID.toUpperCase())), null);
    const second = "8d6f1c2a-3b4e-4f5a-9c6d-7e8f9a0b1c2d";
    const unconfirmed = withFields(field("B", { unit: "JPY" }));
    const claim = keepOf({ fields: [{ column: "B", confirm: ["unit"] }] }, second);
    assert.match(
      keptProblem([partWith(BASE), partWith(unconfirmed, second)], [partWith(BASE), partWith(unconfirmed, second)], claim) ?? "",
      /unit was not confirmed/,
    );
  });

  it("refuses changed missing-value texts and a changed confirmed range, and reads each rebuilt part by its own id", () => {
    const missing = (texts: string[]): Table => ({ ...BASE, missingValues: texts, confirmed: ["missingValues", "range"] });
    assert.match(
      keptProblem([partWith(missing(["NA"]))], [partWith(missing(["N/A"]))], keepOf({ settings: ["missingValues"] })) ?? "",
      /missingValues changed/,
    );
    assert.match(
      keptProblem([partWith(missing(["NA"]))], [partWith({ ...missing(["NA"]), range: "A1:B4" })], keepOf({ settings: ["range"] })) ?? "",
      /range changed/,
    );
    const second = "8d6f1c2a-3b4e-4f5a-9c6d-7e8f9a0b1c2d";
    const usd = withFields(field("B", { unit: "USD" }));
    const claim = keepOf({ fields: [{ column: "B", confirm: ["unit"] }] }, second);
    assert.match(keptProblem([partWith(BASE), partWith(BASE, second)], [partWith(BASE), partWith(usd, second)], claim) ?? "", /unit changed/);
  });

  it("matches a stored lower-case column to the claim", () => {
    const lower = withFields(field("b", { unit: "JPY", confirmed: ["unit"] }));
    assert.equal(
      keptProblem([partWith(lower)], [partWith(withFields(field("B", { unit: "JPY" })))], keepOf({ fields: [{ column: "B", confirm: ["unit"] }] })),
      null,
    );
  });

  it("applyAccept refuses an answer that sets a value beside a kept claim", () => {
    const context = {
      inputsChanged: false,
      detachInputs: false,
      dropUnknown: false,
      keepConfirmed: keepOf({ fields: [{ column: "B", confirm: ["unit"] }] }),
      answer: keepOf({ fields: [{ column: "B", set: { unit: "USD" } }] }),
    };
    const result = applyAccept(
      STORED,
      { format: "text/csv", parts: [partWith(BASE)] },
      { describes: SNAPSHOT, members: [], discarded: [] },
      context,
      () => "next",
    );
    assert.match("problem" in result ? result.problem : "", /sets values/);
  });

  it("keeps present exclusions and missing-value texts that are unchanged", () => {
    const table = { ...BASE, exclude: [{ range: "A3:B3", reason: "total", source: "user" }], missingValues: ["NA"], confirmed: ["exclude", "missingValues"] };
    assert.equal(keptProblem([partWith(table)], [partWith(structuredClone(table))], keepOf({ settings: ["exclude", "missingValues"] })), null);
  });

  it("applyAccept refuses an answer naming a part or a column twice beside a kept claim", () => {
    const answers: ConfirmChange[] = [
      {
        parts: [
          { part: PART_ID, settings: ["headerRows"] },
          { part: PART_ID, fields: [{ column: "B", confirm: ["unit"] }] },
        ],
      },
      keepOf({
        fields: [
          { column: "B", confirm: ["role"] },
          { column: "b", confirm: ["unit"] },
        ],
      }),
    ];
    answers.forEach((answer) => {
      const context = { inputsChanged: false, detachInputs: false, dropUnknown: false, keepConfirmed: keepOf({ settings: ["csv"] }), answer };
      const result = applyAccept(
        STORED,
        { format: "text/csv", parts: [partWith(BASE)] },
        { describes: SNAPSHOT, members: [], discarded: [] },
        context,
        () => "next",
      );
      assert.match("problem" in result ? result.problem : "", /twice/);
    });
  });

  it("keeps a confirmed column whose letters differ only in case, and refuses one never confirmed", () => {
    const lower = withFields(field("b", { unit: "JPY", confirmed: ["column"] }));
    const claim = keepOf({ fields: [{ column: "B", confirm: ["column"] }] });
    assert.equal(keptProblem([partWith(lower)], [partWith(withFields(field("B", { unit: "JPY" })))], claim), null);
    assert.match(keptProblem([partWith(BASE)], [partWith(BASE)], claim) ?? "", /column was not confirmed/);
  });

  it("compares settings by structure, so reordered keys are unchanged", () => {
    const stored = { ...BASE, csv: { delimiter: ",", decimal: "." } };
    const rebuilt = { ...BASE, csv: { decimal: ".", delimiter: "," } };
    assert.equal(keptProblem([partWith(stored)], [partWith(rebuilt)], keepOf({ settings: ["csv"] })), null);
  });

  it("refuses a claim naming a part or a column twice, so no claim is silently lost", () => {
    const twiceParts = {
      parts: [
        { part: PART_ID, settings: ["headerRows" as const] },
        { part: PART_ID, settings: ["csv" as const] },
      ],
    };
    assert.match(keptProblem([partWith(BASE)], [partWith(BASE)], twiceParts) ?? "", /twice/);
    const twiceColumns = keepOf({
      fields: [
        { column: "B", confirm: ["role"] },
        { column: "b", confirm: ["unit"] },
      ],
    });
    assert.match(keptProblem([partWith(BASE)], [partWith(BASE)], twiceColumns) ?? "", /twice/);
  });

  it("refuses a claim on a new part, even one reading what a stored part confirmed", () => {
    const fresh = "8d6f1c2a-3b4e-4f5a-9c6d-7e8f9a0b1c2d";
    const claim = keepOf({ fields: [{ column: "B", confirm: ["unit"] }] }, fresh);
    assert.match(keptProblem([partWith(BASE)], [partWith(BASE), partWith(BASE, fresh)], claim) ?? "", /not a table@1 part of both/);
  });

  it("refuses a part that is not kept, not a table, or not stored, and checks every claim", () => {
    const other = "8d6f1c2a-3b4e-4f5a-9c6d-7e8f9a0b1c2d";
    assert.match(keptProblem([partWith(BASE)], [partWith(BASE, other)], keepOf({ settings: ["csv"] })) ?? "", /not a table@1 part of both/);
    assert.match(keptProblem([{ id: PART_ID, kind: "x", extensions: {} }], [partWith(BASE)], keepOf({ settings: ["csv"] })) ?? "", /not a table@1/);
    assert.match(keptProblem(undefined, [partWith(BASE)], keepOf({ settings: ["csv"] })) ?? "", /not a table@1/);
    const later = {
      parts: [
        { part: PART_ID, settings: ["csv" as const] },
        { part: other, settings: ["csv" as const] },
      ],
    };
    assert.match(keptProblem([partWith(BASE)], [partWith(BASE)], later) ?? "", new RegExp(other));
    assert.match(problemFor({ ...BASE, csv: { delimiter: ";" } }, { settings: ["headerRows", "csv"] }) ?? "", /csv changed/);
  });
});

// Generated readings and claims: `applyAccept` either refuses the claim, or keeps exactly the claimed names, each of
// them confirmed before and unchanged, and clears the rest.
const HALF = 0.5;
const SETTINGS = ["headerRows", "csv", "exclude", "range"] as const;
const PROPERTIES = ["role", "type", "unit", "column"] as const;
const someOf = <T>(random: Random, items: readonly T[]): T[] => items.filter(() => random() < HALF);

function randomTable(random: Random): Table {
  const fields = someOf(random, ["A", "B"]).map((column) => ({
    column,
    role: pick(random, ["label", "value"]),
    ...(random() < HALF ? { unit: pick(random, ["JPY", "USD"]) } : {}),
    confirmed: someOf(random, PROPERTIES),
  }));
  return {
    range: "A1:B3",
    headerRows: pick(random, [0, 1]),
    csv: { delimiter: pick(random, [",", ";"]) },
    fields,
    confirmed: someOf(random, SETTINGS),
  };
}

function randomClaim(random: Random): ConfirmChange {
  const fields = someOf(random, ["A", "B"]).map((column) => ({ column, confirm: [pick(random, PROPERTIES)] }));
  const chosen = someOf(random, SETTINGS);
  // An empty claim answers nothing and is a malformed call, so every claim names something.
  const settings = chosen.length + fields.length === 0 ? [pick(random, SETTINGS)] : chosen;
  return keepOf({ ...(settings.length > 0 ? { settings } : {}), ...(fields.length > 0 ? { fields } : {}) });
}

const confirmedNames = (table: Table): string[] => [
  ...(Array.isArray(table["confirmed"]) ? table["confirmed"].map(String) : []).map((name) => `part ${name}`),
  ...(Array.isArray(table["fields"]) ? table["fields"].filter(isRecord) : []).flatMap((item) =>
    (Array.isArray(item["confirmed"]) ? item["confirmed"].map(String) : []).map((name) => `${String(item["column"])} ${name}`),
  ),
];
const claimedNames = (keep: ConfirmChange): string[] =>
  keep.parts.flatMap((claim) => [
    ...(claim.settings ?? []).map((name) => `part ${name}`),
    ...(claim.fields ?? []).flatMap((item) => (item.confirm ?? []).map((name) => `${item.column} ${name}`)),
  ]);

const listed = (holder: Table | undefined): string[] => (Array.isArray(holder?.["confirmed"]) ? holder["confirmed"].map(String) : []);
const fieldOf = (table: Table, column: string): Table | undefined =>
  (Array.isArray(table["fields"]) ? table["fields"].filter(isRecord) : []).find((item) => item["column"] === column);
const ABSENT_OK = new Set(["exclude", "type", "unit"]);
const unchanged = (a: Table, b: Table, name: string): boolean =>
  JSON.stringify(a[name]) === JSON.stringify(b[name]) && (a[name] !== undefined || ABSENT_OK.has(name));

/** The rule restated over the generated shapes, independently of `keptProblem`. */
function claimHolds(storedTable: Table, rebuiltTable: Table, keep: ConfirmChange): boolean {
  if (storedTable["sheet"] !== rebuiltTable["sheet"]) return false;
  return keep.parts.every(
    (claim) =>
      (claim.settings ?? []).every((name) => listed(storedTable).includes(name) && unchanged(storedTable, rebuiltTable, name)) &&
      (claim.fields ?? []).every((item) => {
        const [before, after] = [fieldOf(storedTable, item.column), fieldOf(rebuiltTable, item.column)];
        return (
          before !== undefined && after !== undefined && (item.confirm ?? []).every((name) => listed(before).includes(name) && unchanged(before, after, name))
        );
      }),
  );
}

const SEEDS = [1, 2, 3];
const SHEET_SHARE = 0.2;
const TRIALS = 2000;

describe("applyAccept with keepConfirmed: generated readings and claims", () => {
  SEEDS.forEach((seed) =>
    it(`keeps exactly the claims that hold, or refuses (seed ${seed})`, () => {
      const outcomes = new Set<string>();
      forTrials(seed, TRIALS, (random) => {
        // A CSV reading naming a sheet is refused until the workbook reader lands, so only the stored one switches away from one.
        const storedTable = { ...randomTable(random), ...(random() < SHEET_SHARE ? { sheet: "Other" } : {}) };
        const rebuiltTable = randomTable(random);
        const before: DataDescription = {
          schema: "gui-chat-protocol/data-description@1",
          id: SALES_ID,
          format: "text/csv",
          interpretation: "r",
          describes: SNAPSHOT,
          parts: [partWith(storedTable)],
        };
        const rebuilt: Rebuilt = { format: "text/csv", parts: [partWith(rebuiltTable)] };
        const keep = randomClaim(random);
        const context = { inputsChanged: false, detachInputs: false, dropUnknown: false, keepConfirmed: keep };
        const result = applyAccept(before, rebuilt, { describes: SNAPSHOT, members: [], discarded: [] }, context, () => "next");
        const holds = claimHolds(storedTable, rebuiltTable, keep);
        outcomes.add("accepted" in result ? "kept" : "problem");
        assert.equal("accepted" in result, holds, JSON.stringify({ storedTable, rebuiltTable, keep }));
        if (!("accepted" in result)) return;
        const table = result.accepted.parts?.[0]?.extensions["table@1"];
        assert.ok(isRecord(table));
        assert.deepEqual(new Set(confirmedNames(table)), new Set(claimedNames(keep)));
        claimedNames(keep).forEach((name) => assert.ok(confirmedNames(storedTable).includes(name), name));
      });
      assert.deepEqual([...outcomes].sort(), ["kept", "problem"]);
    }),
  );
});

const GROWN_CSV = `${SALES_CSV}Mar,200\n`;

/** Sales stored with `BASE`'s confirmations; with `grown`, its bytes then gained a row. Returns the token and the files as read. */
async function confirmedSales(
  grown: boolean,
): Promise<{ files: Awaited<ReturnType<typeof imported>>["files"]; token: string; ref: DataRef; derived: DerivedFrom }> {
  const { files, ref } = await imported();
  files.store.set(descriptionKey(ref.path), JSON.stringify({ ...(await stored(files, ref)), parts: [partWith(BASE)] }));
  if (grown) files.store.set("data/sales.csv", GROWN_CSV);
  const token = (await readVerified(files, ref)).token ?? "";
  return { files, token, ref, derived: { describes: (await readFiles(files, ref, [])).primary.snapshot, members: [], discarded: [] } };
}

const readingOf = (table: Table): Rebuilt => ({ format: "text/csv", parts: [partWith({ ...table, confirmed: [] })] });
const GROWN = readingOf({
  ...BASE,
  range: "A1:B4",
  fields: [
    { column: "A", role: "label" },
    { column: "B", role: "value", unit: "JPY" },
  ],
});

async function storedNames(files: Awaited<ReturnType<typeof imported>>["files"], ref: DataRef): Promise<string[]> {
  const table = (await stored(files, ref)).parts?.[0]?.extensions["table@1"];
  assert.ok(isRecord(table));
  return confirmedNames(table).sort();
}

describe("accept with keepConfirmed: through the files", () => {
  it("keeps what the caller claims on stale data, and clears the rest", async () => {
    const { files, token, ref, derived } = await confirmedSales(true);
    await accept(files, ref, token, GROWN, derived, { keepConfirmed: keepOf({ settings: ["headerRows"], fields: [{ column: "B", confirm: ["unit"] }] }) });
    assert.deepEqual(await storedNames(files, ref), ["B unit", "part headerRows"]);
  });

  it("records kept and answered names together on fresh data", async () => {
    const { files, token, ref, derived } = await confirmedSales(false);
    const corrected = readingOf({
      ...BASE,
      headerRows: 0,
      fields: [
        { column: "A", role: "label" },
        { column: "B", role: "value", unit: "JPY" },
      ],
    });
    const keepConfirmed = keepOf({ fields: [{ column: "B", confirm: ["unit"] }] });
    await accept(files, ref, token, corrected, derived, {
      keepConfirmed,
      answer: keepOf({ settings: ["headerRows"], fields: [{ column: "A", confirm: ["role"] }] }),
    });
    assert.deepEqual(await storedNames(files, ref), ["A role", "B unit", "part headerRows"]);
  });

  it("keeps claims on more than one part, and a kept and an answered property of one field", async () => {
    const { files, ref, derived } = await confirmedSales(false);
    const second = "8d6f1c2a-3b4e-4f5a-9c6d-7e8f9a0b1c2d";
    const stored2 = await stored(files, ref);
    files.store.set(descriptionKey(ref.path), JSON.stringify({ ...stored2, parts: [partWith(BASE), partWith(BASE, second)] }));
    const twoToken = (await readVerified(files, ref)).token ?? "";
    const reading = readingOf({
      ...BASE,
      fields: [
        { column: "A", role: "label" },
        { column: "B", role: "value", unit: "JPY" },
      ],
    });
    const rebuilt: Rebuilt = { ...reading, parts: [...(reading.parts ?? []), ...(reading.parts ?? []).map((part) => ({ ...part, id: second }))] };
    const keepConfirmed: ConfirmChange = {
      parts: [
        { part: PART_ID, settings: ["headerRows"] },
        { part: second, fields: [{ column: "B", confirm: ["unit"] }] },
      ],
    };
    await accept(files, ref, twoToken, rebuilt, derived, {
      keepConfirmed,
      answer: { parts: [{ part: second, fields: [{ column: "B", confirm: ["role"] }] }] },
    });
    const parts = (await stored(files, ref)).parts ?? [];
    const names = parts.map((part) => {
      const table = part.extensions["table@1"];
      assert.ok(isRecord(table));
      return confirmedNames(table).sort();
    });
    assert.deepEqual(names, [["part headerRows"], ["B role", "B unit"]]);
  });

  it("records a kept and an answered setting of one table together", async () => {
    const { files, token, ref, derived } = await confirmedSales(false);
    const corrected = readingOf({ ...BASE, headerRows: 0 });
    await accept(files, ref, token, corrected, derived, { keepConfirmed: keepOf({ settings: ["csv"] }), answer: keepOf({ settings: ["headerRows"] }) });
    assert.deepEqual(await storedNames(files, ref), ["part csv", "part headerRows"]);
  });

  it("writes every property of a field claim, and still gives a new interpretation", async () => {
    const { files, token, ref, derived } = await confirmedSales(false);
    const before = (await stored(files, ref)).interpretation;
    await accept(files, ref, token, readingOf({ ...BASE, headerRows: 0 }), derived, {
      keepConfirmed: keepOf({ fields: [{ column: "B", confirm: ["role", "unit", "type"] }] }),
    });
    assert.deepEqual(await storedNames(files, ref), ["B role", "B type", "B unit"]);
    assert.notEqual((await stored(files, ref)).interpretation, before);
  });

  it("refuses a failed claim even beside a valid answer, writing nothing", async () => {
    const { files, token, ref, derived } = await confirmedSales(false);
    const options = { keepConfirmed: keepOf({ settings: ["headerRows"] }), answer: keepOf({ settings: ["headerRows"] }) };
    await refusesUnchanged(files, () => accept(files, ref, token, readingOf({ ...BASE, headerRows: 0 }), derived, options), /headerRows changed/);
  });

  it("refuses an answer that does not fit beside a valid claim, writing nothing", async () => {
    const { files, token, ref, derived } = await confirmedSales(false);
    const options = { keepConfirmed: keepOf({ settings: ["headerRows"] }), answer: keepOf({ fields: [{ column: "C", confirm: ["unit"] }] }) };
    await refusesUnchanged(files, () => accept(files, ref, token, readingOf(BASE), derived, options), /does not fit/);
  });

  it("still refuses a structural answer on stale data when confirmations are kept", async () => {
    const { files, token, ref, derived } = await confirmedSales(true);
    const options = { keepConfirmed: keepOf({ settings: ["headerRows"] }), answer: keepOf({ settings: ["range"] }) };
    await refusesUnchanged(files, () => accept(files, ref, token, GROWN, derived, options), DataChangedError);
  });

  it("refuses a claim the readings disprove, one that sets values, or an empty one, writing nothing", async () => {
    const { files, token, ref, derived } = await confirmedSales(true);
    const run = (keepConfirmed: ConfirmChange) => () => accept(files, ref, token, GROWN, derived, { keepConfirmed });
    await refusesUnchanged(files, run(keepOf({ settings: ["range"] })), /a kept confirmation does not hold: part .* range was not confirmed/);
    const unitChanged = readingOf({
      ...BASE,
      fields: [
        { column: "A", role: "label" },
        { column: "B", role: "value", unit: "USD" },
      ],
    });
    const both = keepOf({ fields: [{ column: "B", confirm: ["role", "unit"] }] });
    await refusesUnchanged(files, () => accept(files, ref, token, unitChanged, derived, { keepConfirmed: both }), /column B unit changed/);
    await refusesUnchanged(
      files,
      run({ parts: [{ part: PART_ID, settings: ["headerRows"], set: { missingValues: ["NA"] } }] }),
      /keepConfirmed to accept only names what stays confirmed/,
    );
    await refusesUnchanged(files, run({ parts: [] }), /keepConfirmed: /);
  });

  it("refuses when the files are no longer the ones the claim was made on", async () => {
    const { files, token, ref, derived } = await confirmedSales(true);
    files.store.set("data/sales.csv", `${GROWN_CSV}Apr,250\n`);
    await refusesUnchanged(files, () => accept(files, ref, token, GROWN, derived, { keepConfirmed: keepOf({ settings: ["headerRows"] }) }), FilesChangedError);
  });

  it("keeps the answer's own diagnostics", async () => {
    const { files, token, ref, derived } = await confirmedSales(false);
    await refusesUnchanged(
      files,
      () => accept(files, ref, token, GROWN, derived, { answer: { parts: [] } }),
      /^TypeError: Invalid rebuilt reading: change\.parts/,
    );
  });
});

function refusesSameLengthChanges(): void {
  const excluding = (range: string): Table => ({ ...BASE, exclude: [{ range, reason: "total", source: "user" }] });
  assert.match(keptProblem([partWith(excluding("A3:B3"))], [partWith(excluding("A2:B2"))], keepOf({ settings: ["exclude"] })) ?? "", /exclude changed/);
  const dialect = (decimal: string): Table => ({ ...BASE, csv: { delimiter: ",", decimal } });
  assert.match(keptProblem([partWith(dialect("."))], [partWith(dialect(","))], keepOf({ settings: ["csv"] })) ?? "", /csv changed/);
}

function keepsPresentType(): void {
  const typed = withFields(field("B", { type: "number", confirmed: ["type"] }));
  assert.equal(
    keptProblem([partWith(typed)], [partWith(withFields(field("B", { type: "number" })))], keepOf({ fields: [{ column: "B", confirm: ["type"] }] })),
    null,
  );
}

function writesKeepAndAnswer(): void {
  const rebuilt = { ...BASE, headerRows: 0, fields: [field("A", { role: "label" }), field("B", { unit: "JPY", type: "number" })] };
  const context = {
    inputsChanged: false,
    detachInputs: false,
    dropUnknown: false,
    keepConfirmed: keepOf({ fields: [{ column: "B", confirm: ["unit"] }] }),
    answer: keepOf({ settings: ["headerRows"] }),
  };
  const result = applyAccept(STORED, { format: "text/csv", parts: [partWith(rebuilt)] }, SAME_FILES, context, () => "next");
  assert.ok("accepted" in result);
  assert.deepEqual(result.accepted.parts?.[0]?.extensions["table@1"], {
    ...rebuilt,
    confirmed: ["headerRows"],
    fields: [field("A", { role: "label" }), field("B", { unit: "JPY", type: "number", confirmed: ["unit"] })],
  });
}

function recordsSharedNameOnce(): void {
  const context = {
    inputsChanged: false,
    detachInputs: false,
    dropUnknown: false,
    keepConfirmed: keepOf({ settings: ["headerRows"] }),
    answer: keepOf({ settings: ["headerRows"] }),
  };
  const result = applyAccept(STORED, { format: "text/csv", parts: [partWith(BASE)] }, SAME_FILES, context, () => "next");
  assert.ok("accepted" in result);
  assert.deepEqual(result.accepted.parts?.[0]?.extensions["table@1"], {
    ...BASE,
    confirmed: ["headerRows"],
    fields: [field("A", { role: "label" }), field("B", { unit: "JPY" })],
  });
}

const LEFT_FROM_REVIEW: [string, () => void][] = [
  ["refuses a changed exclusion of the same length and a changed CSV setting other than the delimiter", refusesSameLengthChanges],
  ["keeps a confirmed field type that is present and unchanged", keepsPresentType],
  ["writes the rebuilt values, with the kept and the answered names confirmed, when a keep and an answer combine", writesKeepAndAnswer],
  ["records a setting named by both a keep and an answer once", recordsSharedNameOnce],
];

describe("keepConfirmed: cases left from the review of its first version", () => LEFT_FROM_REVIEW.forEach(([title, run]) => it(title, run)));
