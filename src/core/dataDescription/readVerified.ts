// `readVerified` (§6): read a dataset's description and files once, and say whether the stored reading still
// applies to these exact bytes. Analysis uses the returned description and bytes, which were checked together.

import type { FileOps } from "gui-chat-protocol";
import { isRecord } from "./checks.js";
import { fileVerdict, inputVerdict, unusableResult, verifyResult, type InputVerdict, type LocalFile, type VerifyResult } from "./freshness.js";
import { descriptionProblem, isDataDescription, isDataRef, isRandomUuid, sameUuid, uuidKey } from "./guards.js";
import { observer, type Observation, type Observe } from "./observe.js";
import { artifactKey, descriptionKey, memberKey, workspacePath } from "./paths.js";
import { cellsVerdict, type CellsVerdict, type CheckCells } from "./cellsCheck.js";
import { DataMovedError, DESCRIPTION_SCHEMA, type DataDescription, type DataRef, type Input, type Snapshot } from "./types.js";

export interface VerifiedData {
  ref: DataRef;
  /** Null when the stored description is invalid, or too large to read (`unverified`). */
  description: DataDescription | null;
  /** Why the description is invalid, when it is. */
  problem: string | null;
  /** The SHA-256 of the description bytes as read: what a later conditional write expects. Null when they could not be read. */
  token: string | null;
  /** The bytes that were verified, by workspace path. */
  bytes: Map<string, Uint8Array>;
  result: VerifyResult;
}

type Loaded =
  | { kind: "moved" }
  | { kind: "oversized" }
  | { kind: "invalid"; problem: string; token: string | null }
  | { kind: "valid"; description: DataDescription; token: string };

const SCHEMA_FAMILY = DESCRIPTION_SCHEMA.slice(0, DESCRIPTION_SCHEMA.lastIndexOf("@") + 1);
const UTF8 = new TextDecoder("utf-8", { fatal: true });
const OVERSIZED_PROBLEM = "the description is too large to verify";

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(UTF8.decode(bytes));
  } catch {
    return undefined;
  }
}

const invalid = (problem: string, token: string | null): Loaded => ({ kind: "invalid", problem, token });

/** An object naming no description schema is a user file that happens to end in the suffix: not this dataset's
 *  description. One naming the schema is a description; with another valid id it belongs to another dataset. */
function classifyDescription(parsed: unknown, ref: DataRef, token: string): Loaded {
  if (parsed === undefined) return invalid("the description is not UTF-8 JSON", token);
  if (!isRecord(parsed) || typeof parsed["schema"] !== "string" || !parsed["schema"].startsWith(SCHEMA_FAMILY)) return { kind: "moved" };
  if (parsed["schema"] !== DESCRIPTION_SCHEMA) return invalid(`unsupported schema ${parsed["schema"]}`, token);
  if (!isRandomUuid(parsed["id"])) return invalid("id must be a random UUID", token);
  if (!sameUuid(parsed["id"], ref.id)) return { kind: "moved" };
  if (!isDataDescription(parsed)) return invalid(descriptionProblem(parsed) ?? "not a description", token);
  if ((parsed.members ?? []).some((member) => memberKey(ref.path, member.name) === artifactKey(ref.path))) {
    return invalid("a member names the primary file itself", token);
  }
  return { kind: "valid", description: parsed, token };
}

async function loadDescription(observe: Observe, ref: DataRef): Promise<Loaded> {
  const observation = await observe(descriptionKey(ref.path));
  if (observation.kind === "absent") return { kind: "moved" };
  if (observation.kind === "oversized") return { kind: "oversized" };
  if (observation.kind === "unreadable") return invalid("the description could not be read", null);
  return classifyDescription(parseJson(observation.bytes), ref, observation.snapshot.sha256);
}

/** What is at `path`'s description file when its id is not known yet: nothing (or a user file that only shares the
 *  suffix), a description that cannot be used, or a valid one. Reads the description only, never the data. */
export async function findDescription(
  files: FileOps,
  path: string,
): Promise<{ kind: "none" } | { kind: "unusable" } | { kind: "valid"; description: DataDescription }> {
  const observation = await observer(files)(descriptionKey(path));
  if (observation.kind === "absent") return { kind: "none" };
  if (observation.kind !== "read") return { kind: "unusable" };
  const parsed = parseJson(observation.bytes);
  if (parsed === undefined) return { kind: "unusable" };
  if (!isRecord(parsed) || typeof parsed["schema"] !== "string" || !parsed["schema"].startsWith(SCHEMA_FAMILY)) return { kind: "none" };
  if (!isRandomUuid(parsed["id"])) return { kind: "unusable" };
  const loaded = classifyDescription(parsed, { id: parsed["id"], path }, observation.snapshot.sha256);
  return loaded.kind === "valid" ? { kind: "valid", description: loaded.description } : { kind: "unusable" };
}

/** The primary file first, then each member, with the key each is read from. */
function datasetFiles(path: string, description: DataDescription): { key: string; expected: Snapshot }[] {
  const members = (description.members ?? []).map((member) => ({ key: memberKey(path, member.name), expected: member.describes }));
  return [{ key: artifactKey(path), expected: description.describes }, ...members];
}

async function checkFiles(observe: Observe, path: string, description: DataDescription, bytes?: Map<string, Uint8Array>): Promise<LocalFile[]> {
  const entries = datasetFiles(path, description);
  const observations = await Promise.all(entries.map((entry) => observe(entry.key)));
  return entries.map((entry, index) => {
    const observation = observations[index];
    if (bytes !== undefined && observation.kind === "read") bytes.set(workspacePath(entry.key), observation.bytes);
    return { path: workspacePath(entry.key), verdict: fileVerdict(observation, entry.expected) };
  });
}

/** What matching bytes show about the cells the reading names: a change found anyway is reported as one, and without
 *  matching bytes nothing is asked. */
async function primaryCells(
  check: CheckCells | undefined,
  description: DataDescription,
  path: string,
  files: LocalFile[],
  bytes: Map<string, Uint8Array>,
): Promise<CellsVerdict> {
  const primary = bytes.get(path);
  return files[0]?.verdict === "match" && primary !== undefined ? cellsVerdict(check, description, primary) : { kind: "present" };
}

// Matching bytes alone do not show that the cells a reading names exist (§7), so only a check saying they are present
// lets the primary match; one that cannot tell leaves it unverifiable.
const checkedPrimary = (files: LocalFile[], cells: CellsVerdict): LocalFile[] =>
  files.map((file, index) => (index === 0 && cells.kind !== "present" ? { ...file, verdict: "unverifiable" } : file));

/** What one input's own description and bytes show, whatever an input records of it. */
type InputState = { kind: "unusable" } | { kind: "loaded"; description: DataDescription; local: LocalFile[]; cells: CellsVerdict };

async function inputState(observe: Observe, ref: DataRef, check: CheckCells | undefined): Promise<InputState> {
  const loaded = await loadDescription(observe, ref);
  if (loaded.kind !== "valid") return { kind: "unusable" };
  const bytes = new Map<string, Uint8Array>();
  const local = await checkFiles(observe, ref.path, loaded.description, bytes);
  return { kind: "loaded", description: loaded.description, local, cells: await primaryCells(check, loaded.description, ref.path, local, bytes) };
}

// Keyed as the description and its bytes are found: an id in any letter case, and the key the observer reads.
const refKey = (ref: DataRef): string => JSON.stringify([uuidKey(ref.id), artifactKey(ref.path)]);

/** Each distinct input's state, one at a time, so inputs naming one workbook many times check it once and checks
 *  never run side by side. */
async function inputStates(observe: Observe, inputs: readonly Input[], check: CheckCells | undefined): Promise<Map<string, InputState>> {
  const states = new Map<string, InputState>();
  const refs = new Map(inputs.map((input) => [refKey(input.ref), input.ref]));
  await [...refs].reduce(async (previous, [key, ref]) => {
    await previous;
    states.set(key, await inputState(observe, ref, check));
  }, Promise.resolve());
  return states;
}

/** An input's verdict. Cells its matching bytes lack make its description invalid, so it is unverified and recovery
 *  stops (§6), whether or not its reading also changed. */
function inputResult(input: Input, state: InputState | undefined): { path: string; verdict: InputVerdict } {
  if (state?.kind !== "loaded" || state.cells.kind === "absent") return { path: input.ref.path, verdict: "unverified" };
  const verdict = inputVerdict(state.local, state.description, input);
  return { path: input.ref.path, verdict: verdict === "fresh" && state.cells.kind !== "present" ? "unverified" : verdict };
}

/** With no usable snapshot to compare against, a file is only present, missing, or not verifiable. */
function presenceVerdict(observation: Observation): LocalFile["verdict"] {
  if (observation.kind === "absent") return "missing";
  return observation.kind === "read" ? "match" : "unverifiable";
}

const localFile = (key: string, verdict: LocalFile["verdict"]): LocalFile => ({ path: workspacePath(key), verdict });

/** A description that cannot be used: nothing is certified, but what is seen of the primary is still reported. */
async function unusableData(observe: Observe, ref: DataRef, loaded: Extract<Loaded, { kind: "invalid" | "oversized" }>): Promise<VerifiedData> {
  const primaryKey = artifactKey(ref.path);
  const primaryObservation = await observe(primaryKey);
  const primary = localFile(primaryKey, presenceVerdict(primaryObservation));
  if (loaded.kind === "oversized") {
    const result = unusableResult("unverified", primary, localFile(descriptionKey(ref.path), "unverifiable"));
    return { ref, description: null, problem: OVERSIZED_PROBLEM, token: null, bytes: new Map(), result };
  }
  return { ref, description: null, problem: loaded.problem, token: loaded.token, bytes: new Map(), result: unusableResult("invalid", primary) };
}

/** A description whose reading its matching bytes contradict: invalid, with what was found of its files and inputs kept. */
const invalidReading = (ref: DataRef, problem: string, token: string, found: VerifyResult): VerifiedData => ({
  ref,
  description: null,
  problem,
  token,
  bytes: new Map(),
  result: { ...found, state: "invalid" },
});

/** The description at `ref` alone, without reading the data files: for writers that change nothing about the reading.
 *  Throws `TypeError` for a malformed ref and `DataMovedError` as `readVerified` does. */
export async function readDescription(
  files: FileOps,
  given: DataRef,
): Promise<{ ref: DataRef; description: DataDescription | null; problem: string | null; token: string | null }> {
  const ref = ownRef(given);
  const loaded = await loadDescription(observer(files), ref);
  if (loaded.kind === "moved") throw new DataMovedError(ref.id, ref.path);
  if (loaded.kind === "valid") return { ref, description: loaded.description, problem: null, token: loaded.token };
  if (loaded.kind === "oversized") return { ref, description: null, problem: OVERSIZED_PROBLEM, token: null };
  return { ref, description: null, problem: loaded.problem, token: loaded.token };
}

/** A private copy: a caller changing its object during the call cannot point verification at another file. */
function ownRef(given: DataRef): DataRef {
  const ref: unknown = isRecord(given) ? { id: given.id, path: given.path } : given;
  if (!isDataRef(ref)) throw new TypeError(`Not a data reference: ${JSON.stringify(given)}`);
  return ref;
}

/** Throws `TypeError` for a malformed ref and `DataMovedError` when no description with `ref.id` is at `ref.path`.
 *  `checkCells`, from the plugin that knows the reading, says whether the cells it names exist in matching bytes: absent
 *  makes the description invalid, and without a check, or when it cannot tell, the primary is unverifiable.
 *  Expects `files.readBytes` to return a buffer that no concurrent read reuses, as `fs.readFile` does. */
export async function readVerified(files: FileOps, given: DataRef, checkCells?: CheckCells): Promise<VerifiedData> {
  const ref = ownRef(given);
  const observe = observer(files);
  const loaded = await loadDescription(observe, ref);
  if (loaded.kind === "moved") throw new DataMovedError(ref.id, ref.path);
  if (loaded.kind !== "valid") return unusableData(observe, ref, loaded);
  const bytes = new Map<string, Uint8Array>();
  const local = await checkFiles(observe, ref.path, loaded.description, bytes);
  const cells = await primaryCells(checkCells, loaded.description, ref.path, local, bytes);
  const recorded = loaded.description.inputs ?? [];
  const states = await inputStates(observe, recorded, checkCells);
  const inputs = recorded.map((input) => inputResult(input, states.get(refKey(input.ref))));
  if (cells.kind === "absent") return invalidReading(ref, `its reading ${cells.problem}`, loaded.token, verifyResult(ref.path, local, inputs));
  const result = verifyResult(ref.path, checkedPrimary(local, cells), inputs);
  return { ref, description: loaded.description, problem: null, token: loaded.token, bytes, result };
}
