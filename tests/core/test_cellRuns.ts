import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { joinedText, readCellRuns, runParts, runsFit, splitsCharacter, RUN_STYLE_KEYS, type CellRun } from "../../src/core/cellRuns.js";
import { styleProblems } from "../../src/core/styleProblems.js";

const RUNS: CellRun[] = [
  { t: "Note: ", s: { bold: true } },
  { t: "check Q3", s: { color: "red" } },
];

describe("readCellRuns", () => {
  it("reads runs whose texts join to the cell's text", () => {
    assert.deepEqual(readCellRuns({ v: "Note: check Q3", runs: RUNS }), { runs: RUNS, problems: [] });
    assert.deepEqual(readCellRuns({ v: "ab", runs: [{ t: "a" }, { t: "b", s: {} }] }), { runs: [{ t: "a" }, { t: "b", s: {} }], problems: [] });
  });

  it("reads every font part a run sets, both ways", () => {
    const s = { bold: false, italic: true, underline: "none", strike: true, color: "#1f4e79", font: "Georgia", size: 9 };
    assert.deepEqual(readCellRuns({ v: "x", runs: [{ t: "x", s }] }).runs, [{ t: "x", s }]);
  });

  it("draws runs on a number-like text kept as a formula", () => {
    assert.deepEqual(readCellRuns({ v: '="007"', runs: [{ t: "0" }, { t: "07" }] }).runs, [{ t: "0" }, { t: "07" }]);
  });

  it("gives none, and no problem, for a cell without runs", () => {
    [null, undefined, "text", 5, { v: "x" }, { v: "x", runs: undefined }].forEach((cell) => assert.deepEqual(readCellRuns(cell), { runs: null, problems: [] }));
  });

  it("draws none, and says why, when the runs do not join to the cell's text", () => {
    const read = readCellRuns({ v: "typed over", runs: RUNS });
    assert.equal(read.runs, null);
    assert.match(read.problems[0] ?? "", /runs join to "Note: check Q3", not the cell's text/);
    [{ v: 5, runs: [{ t: "5" }] }, { v: "=A1", runs: [{ t: "=A1" }] }, { runs: [{ t: "" }] }].forEach((cell) =>
      assert.equal(readCellRuns(cell).runs, null, JSON.stringify(cell)),
    );
  });

  it("draws none when the runs are no list or a run has no text", () => {
    [{}, "runs", [], 3].forEach((runs) => assert.equal(readCellRuns({ v: "", runs }).runs, null, JSON.stringify(runs)));
    [[{ s: { bold: true } }], [null], [{ t: 5 }], ["text"]].forEach((runs) => {
      const read = readCellRuns({ v: "", runs });
      assert.equal(read.runs, null, JSON.stringify(runs));
      assert.match(read.problems[0] ?? "", /runs\[0\] .* is no run with text "t"/);
    });
  });

  it("keeps a run's readable parts, naming the ones dropped", () => {
    const read = readCellRuns({ v: "x", runs: [{ t: "x", s: { bold: true, color: "teal", fill: "red", wrap: true } }] });
    assert.deepEqual(read.runs, [{ t: "x", s: { bold: true } }]);
    assert.deepEqual(read.problems, [
      'runs[0].s: color "teal" cannot be read',
      'runs[0].s: "fill" is no part a run sets',
      'runs[0].s: "wrap" is no part a run sets',
    ]);
    assert.deepEqual(readCellRuns({ v: "x", runs: [{ t: "x", s: "bold" }] }), { runs: [{ t: "x" }], problems: ['runs[0].s: "bold" is not an object'] });
  });

  it("is named among the workbook's style problems", () => {
    const found = styleProblems([{ name: "S", data: [[{ v: "x", runs: [{ t: "y" }] }]] }]);
    assert.equal(found.count, 1);
    assert.match(found.samples[0] ?? "", /^S!A1: runs join to "y"/);
  });
});

describe("runParts, joinedText and runsFit", () => {
  it("keeps only a style's font parts", () => {
    assert.deepEqual(runParts({ bold: true, fill: "red", align: "left", size: 10, underline: "single" }), { bold: true, size: 10, underline: "single" });
    assert.deepEqual(runParts(null), {});
    assert.deepEqual(
      Object.keys(runParts({ bold: true, italic: true, underline: "double", strike: true, color: "red", font: "A", size: 1 })).toSorted(),
      RUN_STYLE_KEYS.toSorted(),
    );
  });

  it("joins and fits texts", () => {
    assert.equal(joinedText(RUNS), "Note: check Q3");
    assert.equal(joinedText([]), "");
    assert.equal(runsFit("12", "12"), false);
    assert.equal(runsFit("=A1", "=A1"), false);
    assert.equal(runsFit("ab", "ab"), true);
    assert.equal(runsFit('="12"', "12"), true);
    assert.equal(runsFit("=12", "12"), false);
    assert.equal(runsFit(12, "12"), false);
    assert.equal(runsFit(undefined, ""), false);
  });
});

describe("splitsCharacter", () => {
  it("finds a boundary inside a surrogate pair, and only there", () => {
    assert.equal(splitsCharacter([{ t: "a\ud83d" }, { t: "\ude00b" }]), true);
    assert.equal(splitsCharacter([{ t: "\ud83d\ude00" }, { t: "b" }]), false);
    assert.equal(splitsCharacter([{ t: "\ud83d" }, { t: "x" }]), false);
    assert.equal(splitsCharacter([{ t: "x" }, { t: "\ude00" }]), false);
    assert.equal(splitsCharacter([{ t: "\ud83d" }]), false);
    assert.equal(splitsCharacter([]), false);
  });

  it("looks past runs without text to the next one", () => {
    assert.equal(splitsCharacter([{ t: "\ud83d" }, { t: "" }, { t: "\ude00" }]), true);
    assert.equal(splitsCharacter([{ t: "\ud83d" }, { t: "" }, { t: "" }, { t: "\ude00" }]), true);
    assert.equal(splitsCharacter([{ t: "\ud83d\ude00" }, { t: "" }, { t: "\ude00" }]), false);
    assert.equal(splitsCharacter([{ t: "" }, { t: "" }]), false);
  });
});
