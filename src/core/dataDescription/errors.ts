// The errors of the description writers (Revision 25, §3 and §5). Nothing is merged or retried automatically.

import type { VerifyResult } from "./freshness.js";
import type { DataRef } from "./types.js";

/** Thrown by a host's `writeIf` when the stored bytes' hash differs, or the file exists when "absent" was expected. */
export class WriteConflictError extends Error {
  constructor(readonly rel: string) {
    super(`Conditional write to ${rel} lost: the stored file is not the one expected`);
    this.name = "WriteConflictError";
  }
}

export class DescriptionsReadOnlyError extends Error {
  constructor() {
    super("This host has no writeIf: descriptions can be read but not written");
    this.name = "DescriptionsReadOnlyError";
  }
}

/** The description was not the one the change was decided on. */
export class DescriptionConflictError extends Error {
  constructor(readonly ref: DataRef) {
    super(`The description of ${ref.path} changed since it was read`);
    this.name = "DescriptionConflictError";
  }
}

/** The primary file was created but its description was not; the primary is kept, since it cannot be deleted safely. */
export class IncompleteImportError extends Error {
  constructor(
    readonly path: string,
    options?: ErrorOptions,
  ) {
    super(`Imported ${path} but could not create its description`, options);
    this.name = "IncompleteImportError";
  }
}

export class InvalidDescriptionError extends Error {
  constructor(
    readonly ref: DataRef,
    readonly problem: string,
  ) {
    super(`The description of ${ref.path} cannot be edited: ${problem}`);
    this.name = "InvalidDescriptionError";
  }
}

/** The dataset is not in a state the write may act on: an answer needs it `fresh`, and recovery stops on what could not be verified. */
export class DataChangedError extends Error {
  constructor(
    readonly ref: DataRef,
    readonly result: VerifyResult,
  ) {
    super(`${ref.path} is ${result.state}: its reading cannot be written until it is fresh, or recovered`);
    this.name = "DataChangedError";
  }
}

/** Files a reading is to be derived from or accepted against could not be read: absent, too large to verify, or unreadable. */
export class FilesUnavailableError extends Error {
  constructor(
    readonly ref: DataRef,
    readonly paths: string[],
  ) {
    super(`Could not read ${paths.join(", ")} of ${ref.path}`);
    this.name = "FilesUnavailableError";
  }
}

/** The files are not the ones the rebuilt reading was derived from: they changed after they were read. */
export class FilesChangedError extends Error {
  constructor(
    readonly ref: DataRef,
    readonly paths: string[],
  ) {
    super(`${paths.join(", ")} of ${ref.path} changed since the reading was derived from them`);
    this.name = "FilesChangedError";
  }
}

/** `accept` needs a user decision first: detaching inputs, dropping unknown content, or an extension it cannot handle. */
export class AcceptRefusedError extends Error {
  constructor(
    readonly ref: DataRef,
    readonly reason: string,
  ) {
    super(`Cannot accept the reading of ${ref.path}: ${reason}`);
    this.name = "AcceptRefusedError";
  }
}

/** `describeForModel` could not fit even the freshness status into the budget it was given. */
export class BudgetTooSmallError extends Error {
  constructor(
    readonly maxChars: number,
    readonly needed: number,
  ) {
    super(`The freshness status needs ${needed} characters; the budget is ${maxChars}`);
    this.name = "BudgetTooSmallError";
  }
}
