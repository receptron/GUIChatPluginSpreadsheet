// `readVerified` (§6): read a dataset's description and files once, and say whether the stored reading still
// applies to these exact bytes. Analysis uses the returned description and bytes, which were checked together.

import type { FileOps } from "gui-chat-protocol";
import { isRecord } from "./checks.js";
import { fileVerdict, inputVerdict, invalidResult, verifyResult, type InputVerdict, type LocalFile, type VerifyResult } from "./freshness.js";
import { descriptionProblem, isDataDescription, isDataRef, isRandomUuid, sameUuid } from "./guards.js";
import { observer, type Observe } from "./observe.js";
import { artifactKey, descriptionKey, memberKey, workspacePath } from "./paths.js";
import { DataMovedError, DESCRIPTION_SCHEMA, type DataDescription, type DataRef, type Input, type Snapshot } from "./types.js";

export interface VerifiedData {
  ref: DataRef;
  /** Null when the stored description is invalid. */
  description: DataDescription | null;
  /** Why the description is invalid, when it is. */
  problem: string | null;
  /** The SHA-256 of the description bytes as read: what a later conditional write expects. Null when they could not be read. */
  token: string | null;
  /** The bytes that were verified, by workspace path. */
  bytes: Map<string, Uint8Array>;
  result: VerifyResult;
}

type Loaded = { kind: "moved" } | { kind: "invalid"; problem: string; token: string | null } | { kind: "valid"; description: DataDescription; token: string };

const SCHEMA_FAMILY = DESCRIPTION_SCHEMA.slice(0, DESCRIPTION_SCHEMA.lastIndexOf("@") + 1);
const UTF8 = new TextDecoder("utf-8", { fatal: true });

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
  if (isDataDescription(parsed)) return { kind: "valid", description: parsed, token };
  return invalid(descriptionProblem(parsed) ?? "not a description", token);
}

async function loadDescription(observe: Observe, ref: DataRef): Promise<Loaded> {
  const observation = await observe(descriptionKey(ref.path));
  if (observation.kind === "absent") return { kind: "moved" };
  if (observation.kind === "unverifiable") return invalid("the description could not be read", null);
  return classifyDescription(parseJson(observation.bytes), ref, observation.snapshot.sha256);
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

async function checkInput(observe: Observe, input: Input): Promise<{ path: string; verdict: InputVerdict }> {
  const loaded = await loadDescription(observe, input.ref);
  if (loaded.kind !== "valid") return { path: input.ref.path, verdict: "unverified" };
  const local = await checkFiles(observe, input.ref.path, loaded.description);
  return { path: input.ref.path, verdict: inputVerdict(local, loaded.description, input) };
}

async function invalidData(observe: Observe, ref: DataRef, loaded: { problem: string; token: string | null }): Promise<VerifiedData> {
  const primaryMissing = (await observe(artifactKey(ref.path))).kind === "absent";
  return { ref, description: null, problem: loaded.problem, token: loaded.token, bytes: new Map(), result: invalidResult(ref.path, primaryMissing) };
}

/** Throws `TypeError` for a malformed ref and `DataMovedError` when no description with `ref.id` is at `ref.path`. */
export async function readVerified(files: FileOps, ref: DataRef): Promise<VerifiedData> {
  if (!isDataRef(ref)) throw new TypeError(`Not a data reference: ${JSON.stringify(ref)}`);
  const observe = observer(files);
  const loaded = await loadDescription(observe, ref);
  if (loaded.kind === "moved") throw new DataMovedError(ref.id, ref.path);
  if (loaded.kind === "invalid") return invalidData(observe, ref, loaded);
  const bytes = new Map<string, Uint8Array>();
  const local = await checkFiles(observe, ref.path, loaded.description, bytes);
  const inputs = await Promise.all((loaded.description.inputs ?? []).map((input) => checkInput(observe, input)));
  return { ref, description: loaded.description, problem: null, token: loaded.token, bytes, result: verifyResult(ref.path, local, inputs) };
}
