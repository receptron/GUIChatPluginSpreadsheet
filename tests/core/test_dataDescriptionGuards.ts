// The data-description guards and path rules, both ways: what passes, and the first problem named for what does not.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { descriptionProblem, isDataRef, isExtensionId } from "../../src/core/dataDescription/guards.js";
import { artifactKey, descriptionKey, isCanonicalRelPath, isDataRefPath, memberKey } from "../../src/core/dataDescription/paths.js";
import { SUMMARY_MAX_CHARS, type DataDescription } from "../../src/core/dataDescription/types.js";
import { csvDescription, PART_ID, SALES_CSV, SALES_ID } from "./dataDescriptions.js";

const valid = (): Promise<DataDescription> => csvDescription(SALES_ID, SALES_CSV);
const problemWith = async (change: (description: Record<string, unknown>) => void): Promise<string | null> => {
  const description: Record<string, unknown> = JSON.parse(JSON.stringify(await valid()));
  change(description);
  return descriptionProblem(description);
};
const tableOf = (description: Record<string, unknown>): Record<string, unknown> => {
  const parts: { extensions: Record<string, Record<string, unknown>> }[] = JSON.parse(JSON.stringify(description["parts"]));
  description["parts"] = parts;
  return parts[0].extensions["table@1"];
};

describe("path rules", () => {
  it("accept one spelling per file", () => {
    ["data/sales.csv", "a/b/c.json", "x"].forEach((path) => assert.ok(isCanonicalRelPath(path), path));
    assert.ok(isDataRefPath("artifacts/data/sales.csv"));
  });

  it("reject every other spelling, and anything not a string", () => {
    ["shared/./data.csv", "shared//data.csv", "shared/../data.csv", "shared\\data.csv", "/data.csv", "", "data/", ".", ".."].forEach((path) =>
      assert.equal(isCanonicalRelPath(path), false, path),
    );
    [undefined, null, 3, {}, ["a"]].forEach((value) => assert.equal(isCanonicalRelPath(value), false));
    ["data/sales.csv", "artifacts", "artifacts/", "artifacts/./x.csv"].forEach((path) => assert.equal(isDataRefPath(path), false, path));
  });

  it("convert between workspace paths and artifacts keys", () => {
    assert.equal(artifactKey("artifacts/data/sales.csv"), "data/sales.csv");
    assert.equal(descriptionKey("artifacts/data/sales.csv"), "data/sales.csv.gcmeta.json");
    assert.equal(memberKey("artifacts/data/model.obj", "tex/a.png"), "data/tex/a.png");
    assert.equal(memberKey("artifacts/model.obj", "a.mtl"), "a.mtl");
  });
});

describe("extension ids and refs", () => {
  it("accept protocol and package ids", () => {
    ["table@1", "geo-point@12", "@gui-chat-plugin/spreadsheet:profile@1", "@acme/mol.viewer:pdb@3"].forEach((id) => assert.ok(isExtensionId(id), id));
  });

  it("reject ids without a major version, with version 0, or without a package name", () => {
    ["table", "table@0", "Table@1", "@acme:pdb@1", "acme/pkg:pdb@1", "@acme/pkg:pdb", 5].forEach((id) => assert.equal(isExtensionId(id), false, String(id)));
  });

  it("check a ref's id and path", () => {
    assert.ok(isDataRef({ id: SALES_ID, path: "artifacts/data/sales.csv" }));
    assert.equal(isDataRef({ id: "not-a-uuid", path: "artifacts/data/sales.csv" }), false);
    assert.equal(isDataRef({ id: SALES_ID, path: "data/sales.csv" }), false);
    assert.equal(isDataRef(null), false);
  });
});

describe("descriptionProblem", () => {
  it("passes a valid description, keeping unknown properties", async () => {
    const description = { ...(await valid()), futureField: { kept: true } };
    assert.equal(descriptionProblem(description), null);
    assert.deepEqual(description.futureField, { kept: true });
  });

  it("names the identity problems", async () => {
    assert.match((await problemWith((d) => (d["schema"] = "other@1"))) ?? "", /schema must be/);
    assert.match((await problemWith((d) => (d["id"] = "ABC"))) ?? "", /id must be a lowercase UUID/);
    assert.match((await problemWith((d) => delete d["interpretation"])) ?? "", /interpretation/);
    assert.match((await problemWith((d) => (d["describes"] = { sha256: "xyz", bytes: 1 }))) ?? "", /sha256 must be 64/);
    assert.match((await problemWith((d) => (d["describes"] = { sha256: "a".repeat(64), bytes: -1 }))) ?? "", /bytes must be a non-negative integer/);
    ["text", 3, null, []].forEach((value) => assert.match(descriptionProblem(value) ?? "", /JSON object/));
  });

  it("names member problems: path spelling, the reserved suffix, repeats", async () => {
    const member = (name: string) => ({ name, role: "texture", describes: { sha256: "a".repeat(64), bytes: 1 } });
    assert.equal(await problemWith((d) => (d["members"] = [member("tex/a.png")])), null);
    assert.match((await problemWith((d) => (d["members"] = [member("../a.png")]))) ?? "", /canonical relative path/);
    assert.match((await problemWith((d) => (d["members"] = [member("a.csv.gcmeta.json")]))) ?? "", /reserved/);
    assert.match((await problemWith((d) => (d["members"] = [member("a.png"), member("a.png")]))) ?? "", /twice/);
  });

  it("names part problems: ids, repeats, extension maps", async () => {
    assert.match((await problemWith((d) => (d["parts"] = [{ id: "p1", kind: "table", extensions: {} }]))) ?? "", /parts\[0\]\.id/);
    const part = { id: PART_ID, kind: "table", extensions: {} };
    assert.match((await problemWith((d) => (d["parts"] = [part, part]))) ?? "", /twice/);
    assert.match((await problemWith((d) => (d["parts"] = [{ ...part, extensions: { notAnId: {} } }]))) ?? "", /not an extension id/);
    assert.match((await problemWith((d) => (d["parts"] = [{ ...part, extensions: { "table@1": {}, "table@2": {} } }]))) ?? "", /two major versions of table/);
    assert.match((await problemWith((d) => (d["annotations"] = { "@a/b:c@1": {}, "@a/b:c@2": {} }))) ?? "", /two major versions/);
    assert.match((await problemWith((d) => (d["requires"] = ["table"]))) ?? "", /not an extension id/);
  });

  it("keeps an unknown extension it cannot check", async () => {
    assert.equal(await problemWith((d) => (d["extensions"] = { "@acme/mol:pdb@1": { anything: [1, 2] } })), null);
  });

  it("checks table@1: a CSV must name its dialect, a workbook its sheet", async () => {
    assert.match((await problemWith((d) => delete tableOf(d)["csv"])) ?? "", /csv is required/);
    assert.match((await problemWith((d) => (tableOf(d)["csv"] = { delimiter: "" }))) ?? "", /delimiter/);
    const workbook = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    assert.match((await problemWith((d) => ((d["format"] = workbook), delete tableOf(d)["csv"]))) ?? "", /sheet is required/);
    assert.equal(await problemWith((d) => ((d["format"] = workbook), delete tableOf(d)["csv"], (tableOf(d)["sheet"] = "Sales"))), null);
  });

  it("checks table@1 ranges, header rows and fields", async () => {
    assert.match((await problemWith((d) => (tableOf(d)["range"] = "1A:B3"))) ?? "", /A1 range/);
    assert.match((await problemWith((d) => (tableOf(d)["headerRows"] = 1.5))) ?? "", /headerRows/);
    assert.match((await problemWith((d) => (tableOf(d)["fields"] = [{ column: "a", role: "label" }]))) ?? "", /column letters/);
    assert.match((await problemWith((d) => (tableOf(d)["fields"] = [{ column: "A" }]))) ?? "", /role/);
    assert.match((await problemWith((d) => (tableOf(d)["exclude"] = [{ range: "A4", reason: "total", source: "guess" }]))) ?? "", /source/);
  });

  it("checks inputs, notes, access and the summary bound", async () => {
    assert.match(
      (await problemWith((d) => (d["inputs"] = [{ ref: { id: SALES_ID, path: "x.csv" }, describes: d["describes"], interpretation: "r" }]))) ?? "",
      /canonical path under artifacts/,
    );
    assert.match((await problemWith((d) => (d["notes"] = [{ text: "x", source: "model", at: "t" }]))) ?? "", /source/);
    assert.match((await problemWith((d) => (d["access"] = { modelMayReadValues: "no" }))) ?? "", /boolean/);
    assert.match((await problemWith((d) => (d["summary"] = "x".repeat(SUMMARY_MAX_CHARS + 1)))) ?? "", /longer than/);
  });
});
