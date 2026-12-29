// Keeping confirmations through `accept` (Revision 25, §5 line 71, invariant 3): only properties the caller established
// are re-derived unchanged from the same cells stay confirmed, and a claim the two readings disprove is refused.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { accept } from "../../src/core/dataDescription/accept.js";
import { applyAccept, type Rebuilt } from "../../src/core/dataDescription/acceptEdit.js";
import { isRecord } from "../../src/core/dataDescription/checks.js";
import type { ConfirmChange, FieldAnswer, PartAnswer } from "../../src/core/dataDescription/confirmEdit.js";
import { keptProblem } from "../../src/core/dataDescription/keepConfirmed.js";
import { readFiles } from "../../src/core/dataDescription/readFiles.js";
import { readVerified } from "../../src/core/dataDescription/readVerified.js";
import { descriptionKey } from "../../src/core/dataDescription/paths.js";
import type { DataDescription, DataPart } from "../../src/core/dataDescription/types.js";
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
    ["a field moved column", withFields({ column: "C", role: "label" }), { fields: [{ column: "A", confirm: ["role"] }] }, /column A is not a field/],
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
const PROPERTIES = ["role", "type", "unit"] as const;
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

const SHA256_HEX_CHARS = 64;
const SNAPSHOT = { sha256: "0".repeat(SHA256_HEX_CHARS), bytes: 0 };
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

describe("accept with keepConfirmed: through the files", () => {
  /** Sales with confirmed header and roles, whose bytes then gained a row; returns what accept needs. */
  async function confirmedThenGrown(): Promise<{
    files: Awaited<ReturnType<typeof imported>>["files"];
    token: string;
    ref: Awaited<ReturnType<typeof imported>>["ref"];
    description: DataDescription;
  }> {
    const { files, ref } = await imported();
    const description = await stored(files, ref);
    const confirmedTable = {
      ...BASE,
      fields: [
        { column: "A", role: "label", confirmed: ["role"] },
        { column: "B", role: "value", unit: "JPY", confirmed: ["role", "unit"] },
      ],
    };
    files.store.set(descriptionKey(ref.path), JSON.stringify({ ...description, parts: [partWith(confirmedTable)] }));
    files.store.set("data/sales.csv", `${SALES_CSV}Mar,200\n`);
    const token = (await readVerified(files, ref)).token ?? "";
    return { files, token, ref, description: await stored(files, ref) };
  }
  const grownReading = (): Rebuilt => ({
    format: "text/csv",
    parts: [
      partWith({
        ...BASE,
        range: "A1:B4",
        confirmed: [],
        fields: [
          { column: "A", role: "label" },
          { column: "B", role: "value", unit: "JPY" },
        ],
      }),
    ],
  });

  it("keeps what the caller claims on stale data, and clears the rest", async () => {
    const { files, token, ref } = await confirmedThenGrown();
    const derived = { describes: (await readFiles(files, ref, [])).primary.snapshot, members: [], discarded: [] };
    const keepConfirmed = keepOf({ settings: ["headerRows"], fields: [{ column: "B", confirm: ["unit"] }] });
    await accept(files, ref, token, grownReading(), derived, { keepConfirmed });
    const table = (await stored(files, ref)).parts?.[0]?.extensions["table@1"];
    assert.ok(isRecord(table));
    assert.deepEqual(confirmedNames(table).sort(), ["B unit", "part headerRows"]);
  });

  it("refuses a claim the readings disprove, or one that sets values, writing nothing", async () => {
    const { files, token, ref } = await confirmedThenGrown();
    const derived = { describes: (await readFiles(files, ref, [])).primary.snapshot, members: [], discarded: [] };
    await refusesUnchanged(
      files,
      () => accept(files, ref, token, grownReading(), derived, { keepConfirmed: keepOf({ settings: ["range"] }) }),
      /a kept confirmation does not hold: part .* range was not confirmed/,
    );
    const setting = { parts: [{ part: PART_ID, settings: ["headerRows" as const], set: { missingValues: ["NA"] } }] };
    await refusesUnchanged(
      files,
      () => accept(files, ref, token, grownReading(), derived, { keepConfirmed: setting }),
      /keepConfirmed to accept only names what stays confirmed/,
    );
    await refusesUnchanged(files, () => accept(files, ref, token, grownReading(), derived, { keepConfirmed: { parts: [] } }), /keepConfirmed/);
  });
});
