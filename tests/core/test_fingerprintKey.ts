// OpenRefine's fingerprint key, against a Python port of FingerprintKeyer.java
// (tests/tools/generate_fingerprint_reference.py), and the profile's clusters built on it.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fingerprintKey } from "../../src/core/fingerprintKey.ts";
import { fingerprintClusters } from "../../src/core/fingerprintClusters.ts";
import { columnDirt } from "../../src/core/columnDirt.ts";
import { executeSpreadsheet } from "../../src/core/plugin.ts";
import { pandasReference } from "../engine/pandasReference.ts";

interface KeyCase {
  text: string;
  key: string;
}

const isKeyCase = (value: unknown): value is KeyCase =>
  typeof value === "object" && value !== null && "text" in value && typeof value.text === "string" && "key" in value && typeof value.key === "string";

const reference = pandasReference("fingerprint-reference.json", isKeyCase);

describe(`fingerprintKey against OpenRefine's keyer ported to Python (seed ${reference.seed})`, () => {
  it("has the fixture's cases", () => assert.ok(reference.cases.length > 0));
  it("gives every text the reference's key", () => {
    const wrong = reference.cases.filter(({ text, key }) => fingerprintKey(text) !== key);
    assert.deepEqual(
      wrong.map(({ text, key }) => ({ text, key, given: fingerprintKey(text) })),
      [],
    );
  });
});

describe("fingerprintKey", () => {
  it("keys the issue's spellings of one company alike", () => {
    assert.deepEqual(["Acme Inc.", "Acme Inc", "ACME, Inc", "Inc Acme"].map(fingerprintKey), ["acme inc", "acme inc", "acme inc", "acme inc"]);
  });

  it("strips accents, maps the letters OpenRefine maps, and keeps symbols", () => {
    assert.equal(fingerprintKey("Gödel"), "godel");
    assert.equal(fingerprintKey("Straße Æble Øre"), "aeble oere strasse");
    assert.equal(fingerprintKey("A+B $5"), "$5 a+b");
  });

  it("drops repeated tokens and every kind of whitespace", () => {
    assert.equal(fingerprintKey("b a\tb　a"), "a b");
  });

  it("is empty for an empty text and for punctuation alone", () => {
    assert.equal(fingerprintKey(""), "");
    assert.equal(fingerprintKey(" .,;- "), "");
  });
});

describe("fingerprintClusters", () => {
  it("groups distinct spellings sharing a key, in the order first seen", () => {
    assert.deepEqual(fingerprintClusters(["Acme Inc.", "Globex", "ACME, Inc", "Acme Inc.", "globex."]), [
      ["Acme Inc.", "ACME, Inc"],
      ["Globex", "globex."],
    ]);
  });

  it("leaves out texts keyed empty and texts with no other spelling", () => {
    assert.deepEqual(fingerprintClusters(["...", "--", "Acme", "Acme"]), []);
    assert.deepEqual(fingerprintClusters([]), []);
  });
});

const textCell = (row: number, value: unknown, formula = false) => ({ row, cell: { value, blank: false, formula, date: false } });

describe("the profile's fingerprint line", () => {
  it("names each spelling at its first cell", () => {
    const cells = ["Acme Inc.", "Acme Inc", "ACME, Inc", "Inc Acme", "Acme Inc"].map((text, index) => textCell(index + 1, text));
    assert.deepEqual(columnDirt(0, cells), [
      'texts that may be one value (OpenRefine\'s fingerprint) in column A: "Acme Inc." (A2) / "Acme Inc" (A3) / "ACME, Inc" (A4) / 1 more spellings',
    ]);
  });

  it("is not given for a group the case-and-spaces line names whole", () => {
    const lines = columnDirt(0, [textCell(1, "NY"), textCell(2, "ny")]);
    assert.equal(lines.length, 1);
    assert.match(lines[0] ?? "", /^texts that differ only in case or spaces/);
  });

  it("reads text only, a formula's text included, never numbers", () => {
    assert.deepEqual(columnDirt(0, [textCell(1, 1), textCell(2, 1.5)]), []);
    assert.match(columnDirt(0, [textCell(1, "a b."), textCell(2, "b a", true)]).join(), /"a b\." \(A2\) \/ "b a" \(A3\)/);
  });

  it("reaches the reply through profile", async () => {
    const data = [["Customer"], ["Acme Inc."], ["ACME, Inc"], ["Initech"]].map((row) => row.map((v) => ({ v })));
    const { message } = await executeSpreadsheet({}, { title: "t", sheets: [{ name: "S", data }], profile: true });
    assert.match(message ?? "", /Problems: texts that may be one value \(OpenRefine's fingerprint\) in column A: "Acme Inc\." \(A2\) \/ "ACME, Inc" \(A3\)\./);
  });
});
