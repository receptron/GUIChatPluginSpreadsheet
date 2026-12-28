// The data description of receptron/gui-chat-protocol#57 (Revision 25, §4): what a dataset's files are and how
// its values are read, stored beside the primary file. Trialled here before it moves into the protocol.

export const DESCRIPTION_SCHEMA = "gui-chat-protocol/data-description@1";
export const DESCRIPTION_SUFFIX = ".gcmeta.json";
const BYTES_PER_MIB = 1024 * 1024;
const VERIFY_MAX_MIB = 64;
/** Files larger than this are not hashed on every read: they count as unverified, never as fresh. */
export const VERIFY_MAX_BYTES = VERIFY_MAX_MIB * BYTES_PER_MIB;
/** A description is small by construction; anything larger is not read as one. */
export const DESCRIPTION_MAX_BYTES = BYTES_PER_MIB;
export const SUMMARY_MAX_CHARS = 2000;

export interface Snapshot {
  sha256: string;
  bytes: number;
}

export interface DataRef {
  id: string;
  /** Workspace-relative path of the primary file, e.g. `artifacts/data/sales.csv`. */
  path: string;
}

export interface Member {
  /** Path relative to the primary file's folder. */
  name: string;
  role: string;
  describes: Snapshot;
}

export interface DataPart {
  id: string;
  kind: string;
  requires?: string[];
  extensions: Record<string, unknown>;
  annotations?: Record<string, unknown>;
}

export interface Input {
  ref: DataRef;
  describes: Snapshot;
  interpretation: string;
}

export interface Note {
  text: string;
  source: "user" | "inferred";
  at: string;
  part?: string;
}

export interface Access {
  modelMayReadValues?: boolean;
}

export interface DataDescription {
  schema: typeof DESCRIPTION_SCHEMA;
  id: string;
  format: string;
  interpretation: string;
  requires?: string[];
  describes: Snapshot;
  members?: Member[];
  title?: string;
  summary?: string;
  parts?: DataPart[];
  inputs?: Input[];
  notes?: Note[];
  access?: Access;
  extensions?: Record<string, unknown>;
  annotations?: Record<string, unknown>;
}

export class DataMovedError extends Error {
  constructor(
    readonly id: string,
    readonly path: string,
  ) {
    super(`No description with id ${id} at ${path}: the dataset was moved or its description is gone`);
    this.name = "DataMovedError";
  }
}
