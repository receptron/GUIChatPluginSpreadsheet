// The problems of one request's inputs, and the reply about malformed requests, stay bounded however long
// the lists an agent sends.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { INPUT_PROBLEMS_LISTED, inputProblemsText } from "../../src/core/inputProblems.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { SIMULATION_ASKED } from "../../src/core/askedSimulations.js";
import type { SpreadsheetArgs, SpreadsheetSheet } from "../../src/core/types.js";
import { forTrials } from "../engine/seededRandom.js";

const problems = (count: number): string[] => Array.from({ length: count }, (_, index) => `input ${index + 1} is null`);

describe("inputProblemsText", () => {
  it("is empty when there are no problems", () => {
    assert.equal(inputProblemsText([]), "");
  });
  it("lists every problem below and at the cap", () => {
    assert.equal(inputProblemsText(problems(1)), "input 1 is null");
    assert.equal(inputProblemsText(problems(INPUT_PROBLEMS_LISTED - 1)), problems(INPUT_PROBLEMS_LISTED - 1).join("; "));
    assert.equal(inputProblemsText(problems(INPUT_PROBLEMS_LISTED)), problems(INPUT_PROBLEMS_LISTED).join("; "));
  });
  it("counts the problems past the cap", () => {
    const listed = problems(INPUT_PROBLEMS_LISTED).join("; ");
    assert.equal(inputProblemsText(problems(INPUT_PROBLEMS_LISTED + 1)), `${listed}; and 1 more input problem(s)`);
    assert.equal(inputProblemsText(problems(10_000)), `${listed}; and ${10_000 - INPUT_PROBLEMS_LISTED} more input problem(s)`);
  });
});

const TRIALS = 200;
const MAX_PROBLEMS = INPUT_PROBLEMS_LISTED * 4;
const SEED = Number(process.env["INPUT_PROBLEMS_SEED"] ?? Date.now() % 1_000_000) || 1;

describe(`inputProblemsText over generated lists (seed ${SEED}; rerun with INPUT_PROBLEMS_SEED)`, () => {
  it("names the first problems in order, at most the cap of them, and counts exactly the rest", () => {
    forTrials(SEED, TRIALS, (random) => {
      const list = problems(Math.floor(random() * (MAX_PROBLEMS + 1)));
      const text = inputProblemsText(list);
      const named = list.filter((problem) => text.split("; ").includes(problem));
      const label = `seed ${SEED}, ${list.length} problems`;
      assert.deepEqual(named, list.slice(0, INPUT_PROBLEMS_LISTED), label);
      const rest = list.length - INPUT_PROBLEMS_LISTED;
      assert.equal(text.endsWith(`; and ${rest} more input problem(s)`), rest > 0, label);
    });
  });
});

const sheets: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: 1 }, { v: "=A1*2" }]] }];

/** The reply's section about what could not be read, its numbers blanked so lists of any length compare. */
async function unreadSection(asked: Record<string, unknown>): Promise<string> {
  const args: SpreadsheetArgs = { title: "T", sheets, ...asked };
  const message = (await executeSpreadsheet({}, args)).message;
  const start = message.indexOf("What was asked that could not be read");
  assert.ok(start >= 0, `no section for ${JSON.stringify(asked).slice(0, 80)}`);
  const [header = "", ...lines] = message.slice(start).split("\n");
  const past = lines.findIndex((line) => !line.startsWith("- "));
  const bullets = past < 0 ? lines : lines.slice(0, past);
  return [header, ...bullets].join("\n").replaceAll(/\d+/g, "N");
}

const nulls = (count: number): null[] => Array.from({ length: count }, () => null);
const SHORT = INPUT_PROBLEMS_LISTED + 1;
const LONG = SHORT * 100;

/** Each field's malformed request of `count` entries, or of `count` inputs in one entry. */
const MALFORMED: Record<string, (count: number) => Record<string, unknown>> = {
  "explain entries": (count) => ({ explain: nulls(count) }),
  "dependents entries": (count) => ({ dependents: nulls(count) }),
  "precedents entries": (count) => ({ precedents: nulls(count) }),
  "goalSeek entries": (count) => ({ goalSeek: nulls(count) }),
  "sensitivity entries": (count) => ({ sensitivity: nulls(count) }),
  "sensitivity inputs of one entry": (count) => ({ sensitivity: [{ cells: ["S!B1"], inputs: nulls(count) }] }),
  "scenarioSummary entries": (count) => ({ scenarioSummary: nulls(count) }),
  "solve entries": (count) => ({ solve: nulls(count) }),
  "tornado entries": (count) => ({ tornado: nulls(count) }),
  "tornado inputs of one entry": (count) => ({ tornado: [{ cell: "S!B1", inputs: nulls(count) }] }),
  "simulate entries": (count) => ({ simulate: nulls(count) }),
  "simulate inputs of one entry": (count) => ({ simulate: [{ cells: ["S!B1"], inputs: nulls(Math.min(count, SIMULATION_ASKED.inputs)) }] }),
  "profile entries": (count) => ({ profile: nulls(count) }),
  "audit entries": (count) => ({ audit: nulls(count) }),
  "structure entries": (count) => ({ structure: nulls(count) }),
  "insights entries": (count) => ({ insights: nulls(count) }),
};

describe("the reply about malformed requests", () => {
  Object.entries(MALFORMED).forEach(([what, asked]) => {
    it(`is as long for many ${what} as for a few past the cap`, async () => {
      assert.equal(await unreadSection(asked(LONG)), await unreadSection(asked(SHORT)));
    });
  });
});
