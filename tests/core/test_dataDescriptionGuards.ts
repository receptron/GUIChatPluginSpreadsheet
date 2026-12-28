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
    assert.match((await problemWith((d) => (d["id"] = "ABC"))) ?? "", /id must be a random UUID/);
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
    assert.match((await problemWith((d) => (tableOf(d)["fields"] = [{ column: "A1", role: "label" }]))) ?? "", /column letters/);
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

describe("review findings on the guards", () => {
  it("reject NUL in a path and a description's own name as a primary", () => {
    assert.equal(isCanonicalRelPath("data/a\u0000.csv"), false);
    assert.equal(isDataRefPath("artifacts/a.csv.gcmeta.json"), false);
  });

  it("require random (version 4) UUIDs, in either case, and compare part ids without case", async () => {
    assert.match((await problemWith((d) => (d["id"] = "00000000-0000-0000-0000-000000000000"))) ?? "", /random UUID/);
    assert.match((await problemWith((d) => (d["id"] = "0b6f2b8e-7c1a-1d55-9f0e-2a3b4c5d6e7f"))) ?? "", /random UUID/, "version 1");
    assert.match((await problemWith((d) => (d["id"] = "0b6f2b8e-7c1a-4d55-cf0e-2a3b4c5d6e7f"))) ?? "", /random UUID/, "wrong variant");
    assert.equal(await problemWith((d) => (d["id"] = SALES_ID.toUpperCase())), null);
    const part = { id: PART_ID, kind: "table", extensions: {} };
    assert.match((await problemWith((d) => (d["parts"] = [part, { ...part, id: PART_ID.toUpperCase() }]))) ?? "", /twice/);
  });

  it("allow one major version per family across extensions, annotations and requires at one location", async () => {
    assert.match(
      (await problemWith((d) => ((d["extensions"] = { "@acme/pkg:scale@1": {} }), (d["annotations"] = { "@acme/pkg:scale@2": {} })))) ?? "",
      /two major versions of @acme\/pkg:scale/,
    );
    assert.match((await problemWith((d) => (d["requires"] = ["table@1", "table@2"]))) ?? "", /two major versions of table/);
    assert.equal(await problemWith((d) => ((d["requires"] = ["@acme/pkg:scale@1"]), (d["extensions"] = { "@acme/pkg:scale@1": {} }))), null);
  });

  it("check a known extension at the dataset level too", async () => {
    assert.match((await problemWith((d) => (d["extensions"] = { "table@1": null }))) ?? "", /table@1"\] must be an object/);
  });

  it("compare media types without parameters or case, and refuse csv settings on a workbook", async () => {
    assert.match((await problemWith((d) => ((d["format"] = "text/csv; charset=utf-8"), delete tableOf(d)["csv"]))) ?? "", /csv is required/);
    assert.match((await problemWith((d) => ((d["format"] = "TEXT/CSV"), delete tableOf(d)["csv"]))) ?? "", /csv is required/);
    assert.match(
      (await problemWith((d) => ((d["format"] = "application/vnd.ms-excel.sheet.macroEnabled.12"), delete tableOf(d)["csv"]))) ?? "",
      /sheet is required/,
    );
    assert.match(
      (await problemWith((d) => ((d["format"] = "application/vnd.ms-excel"), (tableOf(d)["sheet"] = "Sales")))) ?? "",
      /csv does not apply to a workbook/,
    );
  });

  it("checks a very long list without overflowing the stack", async () => {
    const MANY = 200_000;
    assert.equal(await problemWith((d) => (tableOf(d)["missingValues"] = Array.from({ length: MANY }, () => ""))), null);
    assert.match(
      (await problemWith((d) => (tableOf(d)["missingValues"] = [...Array.from({ length: MANY }, () => ""), 7]))) ?? "",
      new RegExp(`missingValues\\[${MANY}\\]`),
    );
  });

  it("leaves every nested unknown property in place", async () => {
    const base = await valid();
    const table = { range: "A1:B3", headerRows: 1, csv: { delimiter: ",", extra: "x" }, fields: [{ column: "A", role: "label", extra: null }], extra: [1] };
    const parts = [{ id: PART_ID, kind: "table", extensions: { "table@1": table }, extra: { a: 1 } }];
    const description: Record<string, unknown> = { ...base, describes: { ...base.describes, extra: 1 }, parts };
    const before = JSON.stringify(description);
    assert.equal(descriptionProblem(description), null);
    assert.equal(JSON.stringify(description), before);
  });
});

describe("review round 2 on the guards", () => {
  it("treat XLSB as a workbook", async () => {
    const xlsb = "application/vnd.ms-excel.sheet.binary.macroEnabled.12";
    assert.match((await problemWith((d) => ((d["format"] = xlsb), delete tableOf(d)["csv"]))) ?? "", /sheet is required/);
    assert.match((await problemWith((d) => ((d["format"] = xlsb), (tableOf(d)["sheet"] = "S")))) ?? "", /csv does not apply/);
  });

  it("require format to be a media type, accepting unknown ones and parameters", async () => {
    const problems = await Promise.all(["csv", " ", "text/", "/csv", "text csv"].map((format) => problemWith((d) => (d["format"] = format))));
    problems.forEach((problem) => assert.match(problem ?? "", /media type/));
    assert.equal(await problemWith((d) => (d["format"] = "text/csv; charset=utf-8")), null);
    assert.equal(await problemWith((d) => ((d["format"] = "chemical/x-pdb"), delete tableOf(d)["csv"])), null);
  });

  it("refuse more header rows than the range holds", async () => {
    assert.match((await problemWith((d) => (tableOf(d)["headerRows"] = 4))) ?? "", /more than the 3 rows of A1:B3/);
    assert.equal(await problemWith((d) => (tableOf(d)["headerRows"] = 3)), null);
    assert.match((await problemWith((d) => ((tableOf(d)["range"] = "C7"), (tableOf(d)["headerRows"] = 2)))) ?? "", /more than the 1 rows/);
  });

  it("leaves unknown properties on members, snapshots, inputs and refs in place", async () => {
    const members = [{ name: "a.png", role: "r", describes: { sha256: "a".repeat(64), bytes: 1, extra: 1 }, extra: 2 }];
    const description: Record<string, unknown> = { ...(await valid()), members };
    description["inputs"] = [
      { ref: { id: SALES_ID, path: "artifacts/x.csv", extra: 3 }, describes: { sha256: "b".repeat(64), bytes: 2 }, interpretation: "r", extra: 4 },
    ];
    const before = JSON.stringify(description);
    assert.equal(descriptionProblem(description), null);
    assert.equal(JSON.stringify(description), before);
  });
});

describe("review round 3 on the guards", () => {
  it("accept absolute A1 ranges and reject rows that are not safe integers", async () => {
    assert.equal(await problemWith((d) => (tableOf(d)["range"] = "$A$1:$B$3")), null);
    assert.equal(await problemWith((d) => (tableOf(d)["exclude"] = [{ range: "A$3:$B3", reason: "total", source: "user" }])), null);
    assert.match((await problemWith((d) => (tableOf(d)["range"] = "A9007199254740993:B9007199254740994"))) ?? "", /A1 range/);
  });

  it("require csv settings for a TSV file", async () => {
    assert.match((await problemWith((d) => ((d["format"] = "text/tab-separated-values"), delete tableOf(d)["csv"]))) ?? "", /csv is required/);
  });
});

describe("review round 4 on the guards", () => {
  it("accept any parameters but refuse control characters", async () => {
    const problems = await Promise.all(
      ["text/csv\n", "text/csv;\ncharset=utf-8", 'text/csv; x="a\u0000b"'].map((format) => problemWith((d) => (d["format"] = format))),
    );
    problems.forEach((problem) => assert.match(problem ?? "", /media type/));
    const fine = await Promise.all(
      ["text/csv;", "text/csv; charset", 'text/csv; charset="utf-8"; header=present'].map((format) => problemWith((d) => (d["format"] = format))),
    );
    fine.forEach((problem) => assert.equal(problem, null));
  });

  it("accept lowercase A1 ranges and columns, and columns beyond three letters", async () => {
    assert.equal(await problemWith((d) => (tableOf(d)["range"] = "a1:b3")), null);
    assert.equal(await problemWith((d) => (tableOf(d)["exclude"] = [{ range: "a3:b3", reason: "total", source: "user" }])), null);
    assert.equal(
      await problemWith(
        (d) => (
          (tableOf(d)["range"] = "A1:AAAA2"),
          (tableOf(d)["fields"] = [
            { column: "AAAA", role: "value" },
            { column: "b", role: "label" },
          ])
        ),
      ),
      null,
    );
  });
});

describe("review round 5 on the guards", () => {
  it("leave kind and role open, empty included", async () => {
    assert.equal(await problemWith((d) => (d["parts"] = [{ id: PART_ID, kind: "", extensions: {} }])), null);
    assert.equal(await problemWith((d) => (tableOf(d)["fields"] = [{ column: "A", role: "" }])), null);
  });

  it("refuse negative or fractional skipRows", async () => {
    const problems = await Promise.all([-1, 1.5, "2"].map((skipRows) => problemWith((d) => (tableOf(d)["csv"] = { delimiter: ",", skipRows }))));
    problems.forEach((problem) => assert.match(problem ?? "", /skipRows/));
  });
});
