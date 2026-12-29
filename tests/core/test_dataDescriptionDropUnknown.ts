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
const UNKNOWN = /does not know/;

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

/** Where unknown content can sit: the record path, the key, and whether a kept object must keep it even with
 *  dropUnknown (true outside `table@1`, whose reading comes from the rebuilt one alone). */
interface Place {
  path: (string | number)[];
  key: string;
  survives: boolean;
}

const partPlaces = (part: number): Place[] => [
  { path: ["parts", part], key: "future", survives: true },
  { path: ["parts", part, "extensions"], key: "@a/x:k@1", survives: true },
  { path: ["parts", part, "extensions", "table@1"], key: "future", survives: false },
  { path: ["parts", part, "extensions", "table@1", "csv"], key: "future", survives: false },
];

/** Field places are scattered on but compared as a whole: unknown field content may move to another field. */
const FIELD_KEYS = ["future", "tag"];

const fieldPlaces = (part: number): Place[] =>
  [0, 1].flatMap((field) => FIELD_KEYS.map((key) => ({ path: ["parts", part, "extensions", "table@1", "fields", field], key, survives: false })));

const DATASET_PLACES: Place[] = [
  { path: ["members", 0], key: "future", survives: true },
  { path: ["members", 0, "describes"], key: "future", survives: false },
  { path: ["describes"], key: "future", survives: false },
  { path: ["inputs", 0], key: "future", survives: false },
  { path: ["extensions"], key: "@a/x:k@1", survives: true },
  { path: ["extensions", "table@1"], key: "future", survives: false },
];

const placesIn = (part: number): Place[] => [...partPlaces(part), ...fieldPlaces(part), ...DATASET_PLACES];

const fieldValues = (description: DataDescription, part: number, key: string): string[] =>
  fieldPlaces(part)
    .filter((place) => place.key === key)
    .map(({ path }) => recordAt(description, path)?.[key])
    .filter((value) => value !== undefined)
    .map((value) => JSON.stringify(value));

const count = (values: string[], value: string): number => values.filter((item) => item === value).length;
const within = (inner: string[], outer: string[]): boolean => inner.every((value) => count(inner, value) <= count(outer, value));

/** Once any stored field value is lost, the written fields hold no value of any property the stored fields held more
 *  often than they did: what is dropped is not also given another value elsewhere. */
function assertFieldsNotReplaced(stored: DataDescription, accepted: DataDescription, from: number, to: number): void {
  const pairs = FIELD_KEYS.map((key) => [fieldValues(stored, from, key), fieldValues(accepted, to, key)]);
  if (pairs.every(([before = [], after = []]) => within(before, after))) return;
  pairs.forEach(([before = [], after = []]) => {
    if (before.length > 0) assert.ok(within(after, before), `fields of part ${to}: ${JSON.stringify(pairs)}`);
  });
}

/** Sets unknown content, rarely and with one of two values, in each place of `root`. */
function scatterUnknown(root: unknown, random: Random): void {
  [0, 1].forEach((part) =>
    placesIn(part).forEach(({ path, key }) => {
      const target = recordAt(root, path);
      if (target !== undefined && chance(random, 0.1)) target[key] = chance(random, 0.5) ? 1 : 2;
    }),
  );
}

/** Removes, often, the unknown content a kept object must keep: as a writer that does not know it would rebuild. */
function forgetUnknown(root: unknown, random: Random): void {
  [0, 1].forEach((part) =>
    placesIn(part)
      .filter((place) => place.survives || place.path.includes("fields"))
      .forEach(({ path, key }) => {
        const target = recordAt(root, path);
        if (target !== undefined && chance(random, 0.5)) delete target[key];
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
  if (Array.isArray(parts) && chance(random, 0.5)) parts.push({ ...recordAt(copyOf(parts), [0]), id: SECOND_PART });
  const record = recordAt({ stored }, ["stored"]);
  if (record === undefined) return stored;
  if (chance(random, 0.3)) record["extensions"] = { "table@1": copyOf(recordAt(parts, [0, "extensions", "table@1"])) };
  if (chance(random, 0.5)) record["members"] = [{ name: "m.csv", role: "r", describes: copyOf(fixture.member) }];
  if (chance(random, 0.3))
    record["inputs"] = [{ ref: { id: SECOND_PART, path: "artifacts/data/o.csv" }, describes: copyOf(fixture.member), interpretation: "i" }];
  scatterUnknown(stored, random);
  return stored;
}

/** A rebuilt reading from `stored`: some parts kept, the member kept or dropped, unknown content scattered anew. */
function rebuiltOf(stored: DataDescription, random: Random): Rebuilt {
  const draft = copyOf({ ...stored, parts: (stored.parts ?? []).filter(() => chance(random, 0.8)).map(({ requires, ...part }) => part) });
  forgetUnknown(draft, random);
  scatterUnknown(draft, random);
  const parsed = isDataDescription(draft) ? draft : stored;
  const members = (parsed.members ?? []).filter(() => chance(random, 0.7)).map(({ describes, ...member }) => member);
  const extensions = parsed.extensions === undefined ? {} : { extensions: parsed.extensions };
  return { format: parsed.format, ...(parsed.parts ? { parts: parsed.parts } : {}), ...(members.length > 0 ? { members } : {}), ...extensions };
}

function derivedFromOf(stored: DataDescription, rebuilt: Rebuilt, fixture: Fixture, random: Random): DerivedFrom {
  const read = ({ sha256, bytes }: Snapshot): Snapshot => ({ sha256, bytes });
  const snapshot = (kept: Snapshot): Snapshot => read(chance(random, 0.5) ? kept : fixture.other);
  const members = (rebuilt.members ?? []).map((member) => ({ name: member.name, describes: snapshot(fixture.member) }));
  const discarded = (stored.members ?? []).filter((member) => !members.some((item) => item.name === member.name));
  return { describes: snapshot(stored.describes), members, discarded: discarded.map(({ name, describes }) => ({ name, describes: read(describes) })) };
}

type Outcome = "same" | "dropped" | "invalid";

/** Each stored part's places with the accepted part of the same id, then the dataset's places. */
function pairedPlaces(stored: DataDescription, accepted: DataDescription): [Place, Place][] {
  const ids = (description: DataDescription): string[] => (description.parts ?? []).map((part) => part.id);
  const partPairs = ids(stored).flatMap((id, from) => {
    const to = ids(accepted).indexOf(id);
    const targets = partPlaces(to);
    return to < 0 ? [] : partPlaces(from).map((place, at): [Place, Place] => [place, targets[at] ?? place]);
  });
  return [...partPairs, ...DATASET_PLACES.map((place): [Place, Place] => [place, place])];
}

/** Unknown content is never written with another value, and outside `table@1` a kept object keeps it. */
function assertKeptAsStored(stored: DataDescription, accepted: DataDescription): void {
  const ids = (description: DataDescription): string[] => (description.parts ?? []).map((part) => part.id);
  ids(stored).forEach((id, from) => {
    const to = ids(accepted).indexOf(id);
    if (to >= 0) assertFieldsNotReplaced(stored, accepted, from, to);
  });
  pairedPlaces(stored, accepted).forEach(([from, to]) => {
    const before = recordAt(stored, from.path)?.[from.key];
    const container = recordAt(accepted, to.path);
    const after = container?.[to.key];
    const label = `${to.path.join(".")}.${to.key}`;
    if (before !== undefined && after !== undefined) assert.deepEqual(after, before, label);
    if (before !== undefined && container !== undefined && from.survives) assert.deepEqual(after, before, label);
  });
}

/** How `dropUnknown` changed the result, checking the property along the way: what it lets through is no longer refused
 *  for unknown content at all, and anything else is exactly as without it. */
function outcomeOf(withoutDrop: AcceptResult, withDrop: AcceptResult): Outcome {
  if ("refused" in withDrop) assert.doesNotMatch(withDrop.refused, NEEDS_DROP);
  if ("refused" in withDrop && "refused" in withoutDrop && NEEDS_DROP.test(withoutDrop.refused)) assert.doesNotMatch(withDrop.refused, UNKNOWN);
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
  const withDrop = run(true);
  if ("accepted" in withDrop) assertKeptAsStored(stored, withDrop.accepted);
  return outcomeOf(run(false), withDrop);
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
