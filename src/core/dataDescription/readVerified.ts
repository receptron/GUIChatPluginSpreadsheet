// `readVerified` (§6): read a dataset's description and files once, and say whether the stored reading still
// applies to these exact bytes. Analysis uses the returned description and bytes, which were checked together.

import type { FileOps } from "gui-chat-protocol";
import { sha256Hex } from "../contentVersion.js";
import { isRecord } from "./checks.js";
import { fileVerdict, inputVerdict, invalidResult, verifyResult, type InputVerdict, type LocalFile, type VerifyResult } from "./freshness.js";
import { descriptionProblem, isDataDescription } from "./guards.js";
import { observer, type Observe } from "./observe.js";
import { artifactKey, descriptionKey, memberKey, workspacePath } from "./paths.js";
import { DataMovedError, DESCRIPTION_MAX_BYTES, DESCRIPTION_SCHEMA, type DataDescription, type DataRef, type Input, type Snapshot } from "./types.js";

export interface VerifiedData {
  ref: DataRef;
  /** Null when the stored description is invalid. */
  description: DataDescription | null;
  /** Why the description is invalid, when it is. */
  problem: string | null;
  /** The SHA-256 of the description bytes as read: what a later conditional write expects. */
  token: string;
  /** The bytes that were verified, by workspace path. */
  bytes: Map<string, Uint8Array>;
  result: VerifyResult;
}

type Loaded = { kind: "moved" } | { kind: "invalid"; problem: string; token: string } | { kind: "valid"; description: DataDescription; token: string };

const UTF8 = new TextDecoder("utf-8", { fatal: true });

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(UTF8.decode(bytes));
  } catch {
    return undefined;
  }
}

/** A file with the reserved suffix is a description only if it parses and names the schema; one with another id is not this dataset's. */
function classifyDescription(parsed: unknown, ref: DataRef, token: string): Loaded {
  if (!isRecord(parsed) || parsed["schema"] !== DESCRIPTION_SCHEMA || parsed["id"] !== ref.id) return { kind: "moved" };
  if (isDataDescription(parsed)) return { kind: "valid", description: parsed, token };
  return { kind: "invalid", problem: descriptionProblem(parsed) ?? "not a description", token };
}

async function loadDescription(files: FileOps, ref: DataRef): Promise<Loaded> {
  const key = descriptionKey(ref.path);
  try {
    if (!(await files.exists(key))) return { kind: "moved" };
    if ((await files.stat(key)).size > DESCRIPTION_MAX_BYTES)
      return { kind: "invalid", problem: `the description is larger than ${DESCRIPTION_MAX_BYTES} bytes`, token: "" };
    const bytes = await files.readBytes(key);
    return classifyDescription(parseJson(bytes), ref, await sha256Hex(bytes));
  } catch {
    return { kind: "moved" };
  }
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

async function checkInput(files: FileOps, observe: Observe, input: Input): Promise<{ path: string; verdict: InputVerdict }> {
  const loaded = await loadDescription(files, input.ref);
  if (loaded.kind !== "valid") return { path: input.ref.path, verdict: "unverified" };
  const local = await checkFiles(observe, input.ref.path, loaded.description);
  return { path: input.ref.path, verdict: inputVerdict(local, loaded.description, input) };
}

/** Throws `DataMovedError` when no description with `ref.id` is at `ref.path`. */
export async function readVerified(files: FileOps, ref: DataRef): Promise<VerifiedData> {
  const loaded = await loadDescription(files, ref);
  if (loaded.kind === "moved") throw new DataMovedError(ref.id, ref.path);
  if (loaded.kind === "invalid") return { ref, description: null, problem: loaded.problem, token: loaded.token, bytes: new Map(), result: invalidResult() };
  const observe = observer(files);
  const bytes = new Map<string, Uint8Array>();
  const local = await checkFiles(observe, ref.path, loaded.description, bytes);
  const inputs = await Promise.all((loaded.description.inputs ?? []).map((input) => checkInput(files, observe, input)));
  return { ref, description: loaded.description, problem: null, token: loaded.token, bytes, result: verifyResult(ref.path, local, inputs) };
}
