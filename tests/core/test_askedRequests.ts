// What an agent asked about in explain, dependents and goalSeek, as presentSpreadsheet reads it.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ASKED_PROBLEMS_LISTED,
  askedCells,
  askedGoalSeeks,
  askedProblemsNote,
  askedSensitivities,
  askedSolves,
  describeValue,
} from "../../src/core/askedRequests.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { QUOTE_CHARACTER_LIMIT } from "../../src/core/cutText.js";
import type { SpreadsheetArgs, SpreadsheetSheet } from "../../src/core/types.js";
import { pick, seededRandom } from "../engine/seededRandom.js";

const NOT_VALUES = "not a list of finite numbers, texts not starting with = and true/false";

const NOTHING = { requests: [], problems: [] };
const GOAL_SEEK_SHAPE = '{ "cell": "Model!C1", "value": 100, "changing": "Inputs!B1" }';

describe("describeValue", () => {
  it("names each kind of value", () => {
    assert.equal(describeValue(undefined), "missing");
    assert.equal(describeValue(null), "null");
    assert.equal(describeValue("B1"), 'the text "B1"');
    assert.equal(describeValue(5), "the number 5");
    assert.equal(describeValue(Number.NaN), "the number NaN");
    assert.equal(describeValue(true), "true");
    assert.equal(describeValue([1]), "a list");
    assert.equal(describeValue({ a: 1 }), "an object");
  });

  it("quotes long text only in part", () => {
    assert.equal(
      describeValue("x".repeat(QUOTE_CHARACTER_LIMIT * 2)),
      `the text "${"x".repeat(QUOTE_CHARACTER_LIMIT)}… [${QUOTE_CHARACTER_LIMIT} more characters]"`,
    );
  });
});

const dependentsProblem = (what: string): string => `dependents must be a list of cells such as ["Summary!B4"], not ${what}.`;

describe("askedCells", () => {
  it("asks for nothing when the field is absent or null", () => {
    assert.deepEqual(askedCells("explain", undefined), NOTHING);
    assert.deepEqual(askedCells("explain", null), NOTHING);
    assert.deepEqual(askedCells("explain", []), NOTHING);
  });

  it("reads a list of texts, a malformed cell name included (its own line says what is wrong with it)", () => {
    assert.deepEqual(askedCells("explain", ["A1", "S!B2", "", "A0"]), { requests: ["A1", "S!B2", "", "A0"], problems: [] });
  });

  it("says what was wrong with a field that is not a list", () => {
    assert.deepEqual(askedCells("dependents", "A1"), { requests: [], problems: [dependentsProblem('the text "A1"')] });
    assert.deepEqual(askedCells("dependents", { cell: "A1" }), { requests: [], problems: [dependentsProblem("an object")] });
    assert.deepEqual(askedCells("dependents", 3), { requests: [], problems: [dependentsProblem("the number 3")] });
    assert.deepEqual(askedCells("dependents", false), { requests: [], problems: [dependentsProblem("false")] });
  });

  it("keeps the texts of a list and names each entry that is not one, by its place", () => {
    assert.deepEqual(askedCells("explain", ["A1", 5, null, ["B1"], "C1"]), {
      requests: ["A1", "C1"],
      problems: [
        'explain entry 2 is the number 5, not a cell such as "Summary!B4".',
        'explain entry 3 is null, not a cell such as "Summary!B4".',
        'explain entry 4 is a list, not a cell such as "Summary!B4".',
      ],
    });
  });
});

describe("a list with holes", () => {
  it("names each hole as a missing entry, and runs the entries present", () => {
    const cells: unknown[] = ["A1"];
    cells[2] = "B1";
    assert.deepEqual(askedCells("explain", cells), { requests: ["A1", "B1"], problems: ['explain entry 2 is missing, not a cell such as "Summary!B4".'] });
    const seeks: unknown[] = [];
    seeks[1] = { cell: "B1", value: 2, changing: "A1" };
    assert.deepEqual(askedGoalSeeks(seeks), {
      requests: [{ cell: "B1", value: 2, changing: "A1" }],
      problems: [`goalSeek entry 1 is missing, not an object such as ${GOAL_SEEK_SHAPE}.`],
    });
  });
});

const goalSeekProblem = (what: string): string => `goalSeek must be a list such as [${GOAL_SEEK_SHAPE}], not ${what}.`;

describe("askedGoalSeeks", () => {
  it("asks for nothing when the field is absent or null", () => {
    assert.deepEqual(askedGoalSeeks(undefined), NOTHING);
    assert.deepEqual(askedGoalSeeks(null), NOTHING);
  });

  it("reads well-formed entries, extra keys kept", () => {
    const request = { cell: "B1", value: 3, changing: "A1", extra: true };
    assert.deepEqual(askedGoalSeeks([request, { cell: "B1", value: -0.5, changing: "A1" }]), {
      requests: [request, { cell: "B1", value: -0.5, changing: "A1" }],
      problems: [],
    });
  });

  it("says what was wrong with a field that is not a list", () => {
    assert.deepEqual(askedGoalSeeks({ cell: "B1", value: 3, changing: "A1" }), { requests: [], problems: [goalSeekProblem("an object")] });
    assert.deepEqual(askedGoalSeeks("B1"), { requests: [], problems: [goalSeekProblem('the text "B1"')] });
  });

  it("names each entry that is not an object", () => {
    assert.deepEqual(askedGoalSeeks([null, "B1", [1]]).problems, [
      `goalSeek entry 1 is null, not an object such as ${GOAL_SEEK_SHAPE}.`,
      `goalSeek entry 2 is the text "B1", not an object such as ${GOAL_SEEK_SHAPE}.`,
      `goalSeek entry 3 is a list, not an object such as ${GOAL_SEEK_SHAPE}.`,
    ]);
  });

  it("names every field of an entry that is wrong, and runs none of it", () => {
    const asked = askedGoalSeeks([
      { cell: "B1", value: "100", changing: "A1" },
      { cell: "B1", value: Number.POSITIVE_INFINITY, changing: "A1" },
      { value: 1 },
      { cell: 3, value: Number.NaN, changing: null },
    ]);
    assert.deepEqual(asked.requests, []);
    assert.deepEqual(asked.problems, [
      'goalSeek entry 1: "value" is the text "100", not a finite number.',
      'goalSeek entry 2: "value" is the number Infinity, not a finite number.',
      'goalSeek entry 3: "cell" is missing, not a cell name; "changing" is missing, not a cell name.',
      'goalSeek entry 4: "cell" is the number 3, not a cell name; "value" is the number NaN, not a finite number; "changing" is null, not a cell name.',
    ]);
  });

  it("runs the well-formed entries beside malformed ones", () => {
    const asked = askedGoalSeeks([{ cell: "B1" }, { cell: "B1", value: 2, changing: "A1" }]);
    assert.deepEqual(asked.requests, [{ cell: "B1", value: 2, changing: "A1" }]);
    assert.equal(asked.problems.length, 1);
  });
});

describe("askedProblemsNote", () => {
  it("is empty when everything was read", () => {
    assert.equal(askedProblemsNote([]), "");
  });

  it("lists at most ASKED_PROBLEMS_LISTED lines and counts the rest", () => {
    const lines = Array.from({ length: ASKED_PROBLEMS_LISTED + 2 }, (_, index) => `line ${index + 1}`);
    const note = askedProblemsNote(lines);
    assert.ok(note.startsWith("\nWhat was asked that could not be read, so it is not answered below:\n- line 1\n"));
    assert.ok(note.includes(`- line ${ASKED_PROBLEMS_LISTED}\n- and 2 more.`));
    assert.ok(!note.includes(`line ${ASKED_PROBLEMS_LISTED + 1}`));
  });

  it("lists exactly ASKED_PROBLEMS_LISTED lines without a count", () => {
    const note = askedProblemsNote(Array.from({ length: ASKED_PROBLEMS_LISTED }, () => "x"));
    assert.ok(!note.includes("more."));
  });
});

describe("the reply", () => {
  const sheets: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: 1 }, { v: "=A1*2" }]] }];
  const reply = async (asked: Record<string, unknown>): Promise<string> => {
    const args: SpreadsheetArgs = { title: "T", sheets, ...asked };
    return (await executeSpreadsheet({}, args)).message;
  };

  it("says what could not be read, ahead of the answers", async () => {
    const message = await reply({ explain: "A1", goalSeek: { cell: "B1", value: 3, changing: "A1" }, dependents: ["A1"] });
    assert.ok(message.includes('- explain must be a list of cells such as ["Summary!B4"], not the text "A1".'));
    assert.ok(message.includes(`- goalSeek must be a list such as [${GOAL_SEEK_SHAPE}], not an object.`));
    assert.ok(message.indexOf("could not be read") < message.indexOf("The cells that read the cells asked about"));
  });

  it("answers a place outside the sheet as not a cell", async () => {
    const message = await reply({ explain: ["A0", "XFE1"], dependents: ["A1048577"] });
    assert.ok(message.includes(`- "A0" is not a cell: Excel's rows run 1 to 1048576 and its columns A to XFD.`));
    assert.ok(message.includes(`- "XFE1" is not a cell`));
    assert.ok(message.includes(`- "A1048577" is not a cell`));
    assert.ok(!message.includes("is blank"));
  });

  it("says nothing extra for well-formed requests", async () => {
    const message = await reply({ explain: ["B1"], goalSeek: [{ cell: "B1", value: 4, changing: "A1" }] });
    assert.ok(!message.includes("could not be read"));
    assert.ok(message.includes("S!B1 = 2, from =A1*2."));
    assert.ok(message.includes("Goal seek: S!B1 = 4 when S!A1 = 2"));
  });
});

const SENSITIVITY_SHAPE = '{ "cells": ["Model!C1"], "inputs": [{ "cell": "Inputs!B1", "values": [0.04, 0.05] }] }';

describe("askedSensitivities", () => {
  const request = { cells: ["B1"], inputs: [{ cell: "A1", values: [1, 2] }] };

  it("asks for nothing when the field is absent or null, and reads well-formed entries without their extra keys", () => {
    assert.deepEqual(askedSensitivities(undefined), NOTHING);
    assert.deepEqual(askedSensitivities(null), NOTHING);
    assert.deepEqual(askedSensitivities([{ ...request, extra: 1, inputs: [{ cell: "A1", values: [1, 2], note: "x" }] }]), {
      requests: [request],
      problems: [],
    });
  });

  it("says what was wrong with a field that is not a list, or an entry that is not an object", () => {
    assert.deepEqual(askedSensitivities(request).problems, [`sensitivity must be a list such as [${SENSITIVITY_SHAPE}], not an object.`]);
    assert.deepEqual(askedSensitivities([null, request]), {
      requests: [request],
      problems: [`sensitivity entry 1 is null, not an object such as ${SENSITIVITY_SHAPE}.`],
    });
  });

  it("names every field of an entry that is wrong, and runs none of it", () => {
    const values: unknown[] = [1];
    values[2] = 3;
    const asked = askedSensitivities([
      { cells: "B1", inputs: { cell: "A1" } },
      { cells: ["B1", 2], inputs: [null, { cell: 4, values: [1, "2", Number.NaN] }] },
      { cells: ["B1"], inputs: [{ cell: "A1", values }] },
    ]);
    assert.deepEqual(asked.requests, []);
    assert.deepEqual(asked.problems, [
      'sensitivity entry 1: "cells" is the text "B1", not a list of cell names; "inputs" is an object, not a list.',
      `sensitivity entry 2: "cells" is a list, not a list of cell names; input 1 is null, not an object such as { "cell": "Inputs!B1", "values": [0.04] }; input 2's "cell" is the number 4, not a cell name; input 2's "values" is a list, ${NOT_VALUES}.`,
      `sensitivity entry 3: input 1's "values" is a list, ${NOT_VALUES}.`,
    ]);
  });
});

const SOLVE_SHAPE = '{ "objective": "Model!D1", "goal": "max", "changing": ["Inputs!B1:B3"], "constraints": ["Model!E1 <= 100"] }';

describe("askedSolves", () => {
  const request = { objective: "D1", goal: "max", changing: ["A1:A3"] };

  it("asks for nothing when the field is absent or null, and reads well-formed entries with only the fields a solve uses", () => {
    assert.deepEqual(askedSolves(undefined), NOTHING);
    assert.deepEqual(askedSolves(null), NOTHING);
    const full = { ...request, goal: "value", value: 5, constraints: ["D1 <= 3"], nonNegative: false, sensitivity: true };
    assert.deepEqual(askedSolves([{ ...full, extra: 1 }, request]), { requests: [full, request], problems: [] });
  });

  it("says what was wrong with a field that is not a list, or an entry that is not an object", () => {
    assert.deepEqual(askedSolves(request).problems, [`solve must be a list such as [${SOLVE_SHAPE}], not an object.`]);
    assert.deepEqual(askedSolves(["D1", request]), {
      requests: [request],
      problems: [`solve entry 1 is the text "D1", not an object such as ${SOLVE_SHAPE}.`],
    });
  });

  it("names every field of an entry that is wrong, and runs none of it", () => {
    const changing: unknown[] = ["A1"];
    changing[2] = "A3";
    const asked = askedSolves([
      { objective: 4, goal: "maximise", value: "5", changing: "A1", constraints: "D1 <= 3", nonNegative: "yes", sensitivity: 1 },
      { ...request, changing, constraints: [1] },
    ]);
    assert.deepEqual(asked.requests, []);
    assert.deepEqual(asked.problems, [
      'solve entry 1: "objective" is the number 4, not a cell name; "goal" is the text "maximise", not "max", "min" or "value"; "value" is the text "5", not a finite number; "changing" is the text "A1", not a list of cells or ranges; "constraints" is the text "D1 <= 3", not a list of texts; "nonNegative" is the text "yes", not true or false; "sensitivity" is the number 1, not true or false.',
      'solve entry 2: "changing" is a list, not a list of cells or ranges; "constraints" is a list, not a list of texts.',
    ]);
  });
});

const ENTRIES: readonly unknown[] = [0, -1.5, 1e300, Number.NaN, Number.POSITIVE_INFINITY, "East", "", "=A1", " =A1", "007", true, false, null, [1], { v: 1 }];
const LISTS = 300;
const MAX_VALUES = 5;
const SEED = Number(process.env["ASKED_SEED"] ?? Date.now() % 1_000_000) || 1;
const isValue = (entry: unknown): boolean =>
  (typeof entry === "number" && Number.isFinite(entry)) || typeof entry === "boolean" || (typeof entry === "string" && !entry.startsWith("="));

describe(`a data table's values over generated lists (seed ${SEED}; rerun with ASKED_SEED)`, () => {
  it("are run as given exactly when every one is a finite number, a text not starting with =, or a logical", () => {
    const random = seededRandom(SEED);
    Array.from({ length: LISTS }).forEach((_, round) => {
      const values = Array.from({ length: Math.floor(random() * (MAX_VALUES + 1)) }, () => pick(random, ENTRIES));
      const asked = askedSensitivities([{ cells: ["B1"], inputs: [{ cell: "A1", values }] }]);
      const label = `seed ${SEED}, list ${round}: ${JSON.stringify(values)}`;
      if (values.every(isValue)) assert.deepEqual(asked, { requests: [{ cells: ["B1"], inputs: [{ cell: "A1", values }] }], problems: [] }, label);
      else assert.deepEqual(asked, { requests: [], problems: [`sensitivity entry 1: input 1's "values" is a list, ${NOT_VALUES}.`] }, label);
    });
  });
});
