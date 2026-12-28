// Guards for a parsed data description (§2, §4, §7). They validate without stripping: what passes is used as
// parsed, so unknown properties survive. Each check returns the first problem it finds, or null. Pure.

import { checkList, firstProblem, isRecord, isText, optional, optionalText, type Problem } from "./checks.js";
import { isCanonicalRelPath, isDataRefPath } from "./paths.js";
import { checkTable1, TABLE1_ID } from "./table1.js";
import { DESCRIPTION_SCHEMA, DESCRIPTION_SUFFIX, SUMMARY_MAX_CHARS, type DataDescription, type DataRef } from "./types.js";

// A random (version 4) UUID, hex digits in either case.
const RANDOM_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256_HEX = /^[0-9a-f]{64}$/;
const PROTOCOL_EXTENSION_ID = /^[a-z][a-z0-9-]*@[1-9][0-9]*$/;
const PACKAGE_EXTENSION_ID = /^@[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*:[a-z][a-z0-9-]*@[1-9][0-9]*$/;
const NOTE_SOURCES = new Set(["user", "inferred"]);
// RFC 9110 §8.3.1 and §5.6, exactly: media-type = type "/" subtype parameters;
// parameters = *( OWS ";" OWS [ token "=" ( token / quoted-string ) ] ); OWS is spaces and tabs only;
// a quoted string holds qdtext (tab, space, VCHAR but " and \, obs-text) or a backslash before tab, space, VCHAR or obs-text.
const TOKEN = "[!#$%&'*+.^_`|~0-9a-z-]+";
const OWS = "[ \\t]*";
const QUOTED_STRING = '"(?:[\\t !#-\\[\\]-~\\x80-\\xff]|\\\\[\\t -~\\x80-\\xff])*"';
const PARAMETERS = `(?:${OWS};${OWS}(?:${TOKEN}=(?:${TOKEN}|${QUOTED_STRING}))?)*`;
const MEDIA_TYPE = new RegExp(`^${TOKEN}/${TOKEN}${PARAMETERS}$`, "i");

export const isRandomUuid = (value: unknown): value is string => typeof value === "string" && RANDOM_UUID.test(value);

/** UUIDs compare without regard to the case of their hex digits. */
export const sameUuid = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

export const isExtensionId = (value: unknown): value is string =>
  typeof value === "string" && (PROTOCOL_EXTENSION_ID.test(value) || PACKAGE_EXTENSION_ID.test(value));

/** The family of an extension id: everything before its major version. */
const extensionFamily = (id: string): string => id.slice(0, id.lastIndexOf("@"));

function checkSnapshot(value: unknown, at: string): Problem {
  if (!isRecord(value)) return `${at} must be an object`;
  if (typeof value["sha256"] !== "string" || !SHA256_HEX.test(value["sha256"])) return `${at}.sha256 must be 64 lowercase hex digits`;
  return Number.isSafeInteger(value["bytes"]) && Number(value["bytes"]) >= 0 ? null : `${at}.bytes must be a non-negative integer`;
}

function checkDataRef(value: unknown, at: string): Problem {
  if (!isRecord(value)) return `${at} must be an object`;
  if (!isRandomUuid(value["id"])) return `${at}.id must be a random UUID`;
  return isDataRefPath(value["path"]) ? null : `${at}.path must be a canonical path under artifacts/`;
}

export const isDataRef = (value: unknown): value is DataRef => checkDataRef(value, "ref") === null;

const checkRequires = (value: unknown, at: string): Problem =>
  optional(value, () => checkList(value, at, (item, itemAt) => (isExtensionId(item) ? null : `${itemAt} is not an extension id`)));

/** Extension or annotation maps: keys are extension ids. */
function checkExtensionMap(value: unknown, at: string): Problem {
  if (!isRecord(value)) return `${at} must be an object`;
  const badId = Object.keys(value).find((id) => !isExtensionId(id));
  return badId === undefined ? null : `${at} has "${badId}", which is not an extension id`;
}

/** The first value seen twice, or undefined. */
function repeated(values: string[]): string | undefined {
  const seen = new Set<string>();
  return values.find((value) => (seen.has(value) ? true : (seen.add(value), false)));
}

const idsOf = (map: unknown): string[] => (isRecord(map) ? Object.keys(map) : []);
const textsOf = (list: unknown): string[] => (Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : []);

/** One major version per family at a location: its extensions, annotations and `requires` together. */
function checkOneVersion(location: Record<string, unknown>, at: string): Problem {
  const ids = [...new Set([...idsOf(location["extensions"]), ...idsOf(location["annotations"]), ...textsOf(location["requires"])])];
  const twice = repeated(ids.filter(isExtensionId).map(extensionFamily));
  return twice === undefined ? null : `${at} holds two major versions of ${twice}`;
}

function checkMember(value: unknown, at: string): Problem {
  if (!isRecord(value)) return `${at} must be an object`;
  if (!isCanonicalRelPath(value["name"])) return `${at}.name must be a canonical relative path`;
  if (value["name"].endsWith(DESCRIPTION_SUFFIX)) return `${at}.name ends in the reserved ${DESCRIPTION_SUFFIX}`;
  return firstProblem(
    () => (isText(value["role"]) ? null : `${at}.role must be a non-empty string`),
    () => checkSnapshot(value["describes"], `${at}.describes`),
  );
}

/** The shipped extensions a part carries are checked against their schema; others are kept as they are. */
function checkKnownExtensions(extensions: unknown, at: string, format: string): Problem {
  const table = isRecord(extensions) ? extensions[TABLE1_ID] : undefined;
  return optional(table, () => checkTable1(table, `${at}["${TABLE1_ID}"]`, format));
}

function checkPart(value: unknown, at: string, format: string): Problem {
  if (!isRecord(value)) return `${at} must be an object`;
  if (!isRandomUuid(value["id"])) return `${at}.id must be a random UUID`;
  if (!isText(value["kind"])) return `${at}.kind must be a non-empty string`;
  return firstProblem(
    () => checkRequires(value["requires"], `${at}.requires`),
    () => checkExtensionMap(value["extensions"], `${at}.extensions`),
    () => optional(value["annotations"], () => checkExtensionMap(value["annotations"], `${at}.annotations`)),
    () => checkOneVersion(value, at),
    () => checkKnownExtensions(value["extensions"], `${at}.extensions`, format),
  );
}

function checkInput(value: unknown, at: string): Problem {
  if (!isRecord(value)) return `${at} must be an object`;
  return firstProblem(
    () => checkDataRef(value["ref"], `${at}.ref`),
    () => checkSnapshot(value["describes"], `${at}.describes`),
    () => (isText(value["interpretation"]) ? null : `${at}.interpretation must be a non-empty string`),
  );
}

function checkNote(value: unknown, at: string): Problem {
  if (!isRecord(value)) return `${at} must be an object`;
  if (typeof value["text"] !== "string") return `${at}.text must be a string`;
  if (typeof value["source"] !== "string" || !NOTE_SOURCES.has(value["source"])) return `${at}.source must be "user" or "inferred"`;
  return firstProblem(
    () => (typeof value["at"] === "string" ? null : `${at}.at must be a string`),
    () => optional(value["part"], () => (isRandomUuid(value["part"]) ? null : `${at}.part must be a part id`)),
  );
}

/** No two items of `list` share `key` (compared by `normalize`). */
function checkUnique(list: unknown, key: string, at: string, normalize: (value: string) => string = (value) => value): Problem {
  if (!Array.isArray(list)) return null;
  const twice = repeated(
    list
      .map((item) => (isRecord(item) ? item[key] : undefined))
      .filter((value): value is string => typeof value === "string")
      .map(normalize),
  );
  return twice === undefined ? null : `${at} lists ${key} ${twice} twice`;
}

function checkAccess(value: unknown): Problem {
  if (!isRecord(value)) return "access must be an object";
  return optional(value["modelMayReadValues"], () => (typeof value["modelMayReadValues"] === "boolean" ? null : "access.modelMayReadValues must be a boolean"));
}

function checkIdentity(value: Record<string, unknown>): Problem {
  if (value["schema"] !== DESCRIPTION_SCHEMA) return `schema must be "${DESCRIPTION_SCHEMA}"`;
  if (!isRandomUuid(value["id"])) return "id must be a random UUID";
  if (typeof value["format"] !== "string" || !MEDIA_TYPE.test(value["format"])) return "format must be a media type such as text/csv";
  return isText(value["interpretation"]) ? null : "interpretation must be a non-empty string";
}

function checkText(value: Record<string, unknown>): Problem {
  return firstProblem(
    () => optionalText(value["title"], "title"),
    () => optionalText(value["summary"], "summary"),
    () =>
      typeof value["summary"] === "string" && value["summary"].length > SUMMARY_MAX_CHARS ? `summary is longer than ${SUMMARY_MAX_CHARS} characters` : null,
    () => optional(value["notes"], () => checkList(value["notes"], "notes", checkNote)),
    () => optional(value["access"], () => checkAccess(value["access"])),
  );
}

function checkStructure(value: Record<string, unknown>, format: string): Problem {
  return firstProblem(
    () => checkSnapshot(value["describes"], "describes"),
    () => checkRequires(value["requires"], "requires"),
    () => optional(value["members"], () => checkList(value["members"], "members", checkMember)),
    () => checkUnique(value["members"], "name", "members"),
    () => optional(value["parts"], () => checkList(value["parts"], "parts", (part, at) => checkPart(part, at, format))),
    () => checkUnique(value["parts"], "id", "parts", (id) => id.toLowerCase()),
    () => optional(value["inputs"], () => checkList(value["inputs"], "inputs", checkInput)),
    () => optional(value["extensions"], () => checkExtensionMap(value["extensions"], "extensions")),
    () => optional(value["annotations"], () => checkExtensionMap(value["annotations"], "annotations")),
    () => checkOneVersion(value, "the dataset"),
    () => checkKnownExtensions(value["extensions"], "extensions", format),
  );
}

/** The first problem with `value` as a data description, or null when it is one. */
export function descriptionProblem(value: unknown): Problem {
  if (!isRecord(value)) return "a description must be a JSON object";
  return firstProblem(
    () => checkIdentity(value),
    () => checkStructure(value, String(value["format"])),
    () => checkText(value),
  );
}

export const isDataDescription = (value: unknown): value is DataDescription => descriptionProblem(value) === null;
