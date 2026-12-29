// What dropUnknown may change in applyAccept, over generated descriptions. Pure: no host, no clock.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyAccept, type AcceptResult, type DerivedFrom, type Rebuilt } from "../../src/core/dataDescription/acceptEdit.js";
import { isRecord } from "../../src/core/dataDescription/checks.js";
import { isDataDescription } from "../../src/core/dataDescription/guards.js";
import type { DataDescription, Snapshot } from "../../src/core/dataDescription/types.js";
import { csvDescription, snapshotOf } from "./dataDescriptions.js";

const SEEDS = [1, 2, 3, 4];
const CASES_PER_SEED = 1500;
const SECOND_PART = "9f1e2d3c-4b5a-4987-8a6b-5c4d3e2f1a0b";
const LCG_MULTIPLIER = 1103515245;
const LCG_INCREMENT = 12345;
const LCG_MODULUS = 2147483648;
const NEEDS_DROP = /needs dropUnknown/;

type Random = () => number;

const randomFrom = (seed: number): Random => {
  const state = { value: seed };
  return () => {
    state.value = (state.value * LCG_MULTIPLIER + LCG_INCREMENT) % LCG_MODULUS;
    return state.value / LCG_MODULUS;
  };
};

const chance = (random: Random, probability: number): boolean => random() < probability;
const copyOf = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

/** The record at `path` under `root`, following object keys and array indices, or undefined. */
function recordAt(root: unknown, path: (string | number)[]): Record<string, unknown> | undefined {
  const found = path.reduce<unknown>((value, key) => {
    if (typeof key === "number") return Array.isArray(value) ? value[key] : undefined;
    return isRecord(value) ? value[key] : undefined;
  }, root);
  return isRecord(found) ? found : undefined;
}

/** Where unknown content can sit, as the record path and the key it is set under. */
const placesIn = (part: number): [(string | number)[], string][] => [
  [["parts", part], "future"],
  [["parts", part, "extensions"], "@a/x:k@1"],
  [["parts", part, "extensions", "table@1"], "future"],
  [["parts", part, "extensions", "table@1", "csv"], "future"],
  [["parts", part, "extensions", "table@1", "fields", 0], "future"],
  [["members", 0], "future"],
  [["members", 0, "describes"], "future"],
  [["describes"], "future"],
  [["inputs", 0], "future"],
];

/** Sets unknown content, rarely and with one of two values, in each place of `root`. */
function scatterUnknown(root: unknown, random: Random): void {
  [0, 1].forEach((part) =>
    placesIn(part).forEach(([path, key]) => {
      const target = recordAt(root, path);
      if (target !== undefined && chance(random, 0.1)) target[key] = chance(random, 0.5) ? 1 : 2;
    }),
  );
}

interface Fixture {
  base: DataDescription;
  member: Snapshot;
  other: Snapshot;
}

/** A stored description with optional second part, member and input. */
function storedOf(fixture: Fixture, random: Random): unknown {
  const stored = copyOf(fixture.base);
  const parts = recordAt({ stored }, ["stored"])?.["parts"];
  if (Array.isArray(parts) && chance(random, 0.5)) parts.push({ ...recordAt(parts, [0]), id: SECOND_PART });
  const record = recordAt({ stored }, ["stored"]);
  if (record === undefined) return stored;
  if (chance(random, 0.5)) record["members"] = [{ name: "m.csv", role: "r", describes: copyOf(fixture.member) }];
  if (chance(random, 0.3))
    record["inputs"] = [{ ref: { id: SECOND_PART, path: "artifacts/data/o.csv" }, describes: copyOf(fixture.member), interpretation: "i" }];
  scatterUnknown(stored, random);
  return stored;
}

/** A rebuilt reading from `stored`: some parts kept, the member kept or dropped, unknown content scattered anew. */
function rebuiltOf(stored: DataDescription, random: Random): Rebuilt {
  const draft = copyOf({ ...stored, parts: (stored.parts ?? []).filter(() => chance(random, 0.8)).map(({ requires, ...part }) => part) });
  scatterUnknown(draft, random);
  const parsed = isDataDescription(draft) ? draft : stored;
  const members = (parsed.members ?? []).filter(() => chance(random, 0.7)).map(({ describes, ...member }) => member);
  return { format: parsed.format, ...(parsed.parts ? { parts: parsed.parts } : {}), ...(members.length > 0 ? { members } : {}) };
}

function derivedFromOf(stored: DataDescription, rebuilt: Rebuilt, fixture: Fixture, random: Random): DerivedFrom {
  const snapshot = (kept: Snapshot): Snapshot => (chance(random, 0.5) ? kept : fixture.other);
  const members = (rebuilt.members ?? []).map((member) => ({ name: member.name, describes: snapshot(fixture.member) }));
  const discarded = (stored.members ?? []).filter((member) => !members.some((item) => item.name === member.name));
  return { describes: snapshot(stored.describes), members, discarded: discarded.map(({ name, describes }) => ({ name, describes })) };
}

type Outcome = "same" | "dropped" | "invalid";

/** How `dropUnknown` changed the result, checking the property along the way. */
function outcomeOf(withoutDrop: AcceptResult, withDrop: AcceptResult): Outcome {
  if ("refused" in withDrop) assert.doesNotMatch(withDrop.refused, NEEDS_DROP);
  if (!("refused" in withoutDrop) || !NEEDS_DROP.test(withoutDrop.refused)) {
    assert.deepEqual(withDrop, withoutDrop);
    return "same";
  }
  return "dropped";
}

function caseOutcome(fixture: Fixture, random: Random): Outcome {
  const stored = storedOf(fixture, random);
  if (!isDataDescription(stored)) return "invalid";
  const rebuilt = rebuiltOf(stored, random);
  const derivedFrom = derivedFromOf(stored, rebuilt, fixture, random);
  const context = { inputsChanged: chance(random, 0.3), detachInputs: chance(random, 0.5) };
  const run = (dropUnknown: boolean): AcceptResult => applyAccept(stored, rebuilt, derivedFrom, { ...context, dropUnknown }, () => "next");
  return outcomeOf(run(false), run(true));
}

async function fixtureOf(): Promise<Fixture> {
  return {
    base: await csvDescription("0b6f2b8e-7c1a-4d55-9f0e-2a3b4c5d6e7f", "a,b\n1,2\n"),
    member: await snapshotOf("x\n"),
    other: await snapshotOf("y\n"),
  };
}

describe("applyAccept: dropUnknown lets through only a loss that needed it", () => {
  it("changes nothing else, and never leaves a refusal that asks for dropUnknown", async () => {
    const fixture = await fixtureOf();
    SEEDS.forEach((seed) => {
      const random = randomFrom(seed);
      const counts = Array.from({ length: CASES_PER_SEED }, () => caseOutcome(fixture, random)).reduce<Record<Outcome, number>>(
        (tally, outcome) => ({ ...tally, [outcome]: tally[outcome] + 1 }),
        { same: 0, dropped: 0, invalid: 0 },
      );
      assert.ok(counts.same > 0 && counts.dropped > 0, `seed ${seed} reached both outcomes: ${JSON.stringify(counts)}`);
    });
  });
});
