// The freshness rules (§6), separated from file access: what each observation means against a recorded snapshot,
// how a direct input is classified, and which state wins when outcomes are mixed. Pure.

import { sameSnapshot, type Observation } from "./observe.js";
import type { DataDescription, Input, Snapshot } from "./types.js";

export type FreshnessState = "fresh" | "stale" | "unverified" | "missing" | "invalid";
export type FileVerdict = "match" | "changed" | "missing" | "unverifiable";
export type InputVerdict = "fresh" | "changed" | "unverified";

export interface VerifyResult {
  state: FreshnessState;
  primaryMissing: boolean;
  /** The dataset's own files that differ or are gone. */
  changedLocal: string[];
  /** The dataset's own files that are present but could not be verified (too large, or unreadable). */
  unverifiedLocal: string[];
  /** Direct inputs whose files were all present and read, found stale or with a new reading. */
  changedInputs: string[];
  /** Every other non-fresh direct input. */
  unverifiedInputs: string[];
}

export interface LocalFile {
  path: string;
  verdict: FileVerdict;
}

const WORST_FIRST: FreshnessState[] = ["invalid", "missing", "stale", "unverified", "fresh"];

export const worstState = (states: FreshnessState[]): FreshnessState => WORST_FIRST.find((state) => states.includes(state)) ?? "fresh";

export function fileVerdict(observation: Observation, expected: Snapshot): FileVerdict {
  if (observation.kind === "absent") return "missing";
  if (observation.kind !== "read") return "unverifiable";
  return sameSnapshot(observation.snapshot, expected) ? "match" : "changed";
}

const pathsWith = (files: LocalFile[], verdicts: FileVerdict[]): string[] => files.filter((file) => verdicts.includes(file.verdict)).map((file) => file.path);

function localState(files: LocalFile[]): FreshnessState {
  const verdicts = files.map((file) => file.verdict);
  if (verdicts.includes("missing")) return "missing";
  if (verdicts.includes("changed")) return "stale";
  return verdicts.includes("unverifiable") ? "unverified" : "fresh";
}

/** One rule: an input is "changed" only if every one of its files was present and read; otherwise "unverified". */
export function inputVerdict(files: LocalFile[], current: DataDescription, recorded: Input): InputVerdict {
  if (files.some((file) => file.verdict === "missing" || file.verdict === "unverifiable")) return "unverified";
  if (files.some((file) => file.verdict === "changed")) return "changed";
  const sameReading = sameSnapshot(current.describes, recorded.describes) && current.interpretation === recorded.interpretation;
  return sameReading ? "fresh" : "changed";
}

/** The result for a dataset whose own description is valid. `primaryPath` is the first of `files`. */
export function verifyResult(primaryPath: string, files: LocalFile[], inputs: { path: string; verdict: InputVerdict }[]): VerifyResult {
  const changedInputs = inputs.filter((input) => input.verdict === "changed").map((input) => input.path);
  const unverifiedInputs = inputs.filter((input) => input.verdict === "unverified").map((input) => input.path);
  const inputState: FreshnessState[] = [changedInputs.length > 0 ? "stale" : "fresh", unverifiedInputs.length > 0 ? "unverified" : "fresh"];
  return {
    state: worstState([localState(files), ...inputState]),
    primaryMissing: files.some((file) => file.path === primaryPath && file.verdict === "missing"),
    changedLocal: pathsWith(files, ["changed", "missing"]),
    unverifiedLocal: pathsWith(files, ["unverifiable"]),
    changedInputs,
    unverifiedInputs,
  };
}

/** A description that cannot be used certifies nothing; what is known about its own files is still reported.
 *  `state` is `invalid` for a broken description and `unverified` for one too large to read. */
export const unusableResult = (state: "invalid" | "unverified", primary: LocalFile, description?: LocalFile): VerifyResult => ({
  state: worstState([state, localState([primary])]),
  primaryMissing: primary.verdict === "missing",
  changedLocal: primary.verdict === "missing" ? [primary.path] : [],
  unverifiedLocal: [description, primary].filter((file): file is LocalFile => file?.verdict === "unverifiable").map((file) => file.path),
  changedInputs: [],
  unverifiedInputs: [],
});
