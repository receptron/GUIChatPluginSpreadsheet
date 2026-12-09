import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EDIT_PROBLEM_CHARS, EDIT_PROBLEMS_LISTED, editProblemsText } from "../../src/core/editProblems.js";
import { longestCutText } from "../../src/core/cutText.js";

const problems = (count: number): string[] => Array.from({ length: count }, (_, index) => `edit ${index + 1} (bad): no`);

describe("editProblemsText", () => {
  it("names every problem when there are few, joined as asked", () => {
    assert.equal(editProblemsText(["a", "b"], "; "), "a; b");
    assert.equal(editProblemsText(["only"], " "), "only");
  });

  it("is empty for no problems", () => {
    assert.equal(editProblemsText([], "; "), "");
  });

  it("names exactly the bound, and counts the rest past it", () => {
    assert.equal(editProblemsText(problems(EDIT_PROBLEMS_LISTED), "; ").split("; ").length, EDIT_PROBLEMS_LISTED);
    const text = editProblemsText(problems(EDIT_PROBLEMS_LISTED + 3), "; ");
    assert.ok(text.endsWith("; and 3 more problem(s)"), text);
    assert.ok(!text.includes(`edit ${EDIT_PROBLEMS_LISTED + 1} `), text);
  });

  it("keeps a character whole where it cuts", () => {
    const cut = editProblemsText(["\u{1F600}".repeat(EDIT_PROBLEM_CHARS + 1)], " ");
    assert.equal(cut, `${"\u{1F600}".repeat(EDIT_PROBLEM_CHARS)}… [1 more character]`);
  });

  it("cuts a long problem, and keeps one at the bound whole", () => {
    const atBound = "x".repeat(EDIT_PROBLEM_CHARS);
    assert.equal(editProblemsText([atBound], " "), atBound);
    assert.equal(
      editProblemsText(["y".repeat(EDIT_PROBLEM_CHARS * 100)], " "),
      `${"y".repeat(EDIT_PROBLEM_CHARS)}… [${EDIT_PROBLEM_CHARS * 99} more characters]`,
    );
  });

  it("stays bounded however many and however long the problems are", () => {
    const text = editProblemsText(
      Array.from({ length: 20000 }, () => "z".repeat(100000)),
      " ",
    );
    assert.ok(text.length <= EDIT_PROBLEMS_LISTED * (longestCutText(EDIT_PROBLEM_CHARS).length + 1) + 40, String(text.length));
  });
});
