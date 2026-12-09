// SheetJS's own BIFF formula reader, taken from the installed package for tests that must find what it finds. Its
// module keeps these functions to itself, so they are exported from a copy loaded as a data URL. Two of them are
// instrumented: the reference-list reader reports a list it would read past the bytes (or, with a count past
// them, without end) instead of reading it, and the CHOOSE reader notes a jump table past the bytes.

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

type Blob = number[] & { l: number };
type Token = [string, unknown];

export interface SheetJsInternals {
  /** The tokens SheetJS reads from the formula of `length` bytes at `start` of `bytes`, by name, and whether a
   *  CHOOSE jump table among them ran past the bytes. */
  tokens: (bytes: Uint8Array, start: number, length: number) => { names: string[]; chooseOverrun: boolean };
  /** The kind (first byte, and second for extended and attribute tokens) of each token name SheetJS knows. */
  kindsOfName: ReadonlyMap<string, readonly number[]>;
  /** Whether SheetJS, reading the formula's extra data after its tokens, would read a reference list past the bytes. */
  extraLoops: (bytes: Uint8Array, start: number, length: number) => boolean;
}

interface Exported {
  parse_Rgce: (blob: Blob, length: number, opts: { biff: number }) => Token[];
  parse_RgbExtra: (blob: Blob, length: number, rgce: Token[], opts: { biff: number }) => unknown[];
  prep_blob: (blob: Blob, at: number) => void;
  PtgTypes: Record<number, { n?: string }>;
  Ptg18: Record<number, { n?: string }>;
  Ptg19: Record<number, { n?: string }>;
  chooseOverruns: () => number;
}

const isExported = (value: unknown): value is Exported => typeof value === "object" && value !== null && "parse_Rgce" in value;

const BIFF8 = { biff: 8 };
const LOOPS = "reference list read past the bytes";

const INSTRUMENTS: readonly [string, string][] = [
  [
    "function parse_PtgExtraMem(blob, cce, opts) {\n\tvar count = blob.read_shift((opts.biff == 12) ? 4 : 2);",
    `function parse_PtgExtraMem(blob, cce, opts) {\n\tvar count = blob.read_shift((opts.biff == 12) ? 4 : 2);\n\tif(Number.isNaN(count) || (count > 0 && blob.l + 8 * count > blob.length)) throw new Error(${JSON.stringify(LOOPS)});`,
  ],
  [
    "\tvar offset = blob.read_shift(opts && opts.biff == 2 ? 1 : 2);\n",
    "\tvar offset = blob.read_shift(opts && opts.biff == 2 ? 1 : 2);\n\tif(!Number.isNaN(offset) && blob.l + 2 * (offset + 1) > blob.length) ++chooseOverrunCount;\n",
  ],
];

function instrumented(source: string): string {
  const patched = INSTRUMENTS.reduce((text, [from, to]) => {
    if (!text.includes(from)) throw new Error(`SheetJS source changed: ${from}`);
    return text.replace(from, to);
  }, source);
  return `var chooseOverrunCount = 0;\n${patched}\nconst chooseOverruns = () => chooseOverrunCount;\nexport { parse_Rgce, parse_RgbExtra, prep_blob, PtgTypes, Ptg18, Ptg19, chooseOverruns };\n`;
}

function blobOf(bytes: Uint8Array, prep: Exported["prep_blob"], at: number): Blob {
  const blob = Object.assign([...bytes], { l: 0 });
  prep(blob, at);
  return blob;
}

function kindsOf(exported: Exported): Map<string, number[]> {
  const byName = new Map<string, number[]>();
  const add = (name: string | undefined, kind: number): void => {
    if (name !== undefined) byName.set(name, [...(byName.get(name) ?? []), kind]);
  };
  Object.entries(exported.PtgTypes).forEach(([kind, entry]) => add(entry.n, Number(kind)));
  Object.entries(exported.Ptg18).forEach(([sub, entry]) => add(entry.n, (0x18 << 8) | Number(sub)));
  Object.entries(exported.Ptg19).forEach(([sub, entry]) => add(entry.n, (0x19 << 8) | Number(sub)));
  return byName;
}

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export async function sheetJsInternals(): Promise<SheetJsInternals> {
  const path = join(dirname(createRequire(import.meta.url).resolve("xlsx")), "xlsx.mjs");
  const source = instrumented(readFileSync(path, "utf8"));
  const loaded: unknown = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
  if (!isExported(loaded)) throw new Error("SheetJS internals not found");
  const read = (bytes: Uint8Array, start: number, length: number): { blob: Blob; tokens: Token[]; chooseOverrun: boolean } => {
    const before = loaded.chooseOverruns();
    const blob = blobOf(bytes, loaded.prep_blob, start);
    const tokens = loaded.parse_Rgce(blob, length, BIFF8);
    return { blob, tokens, chooseOverrun: loaded.chooseOverruns() > before };
  };
  const extraLoops = (bytes: Uint8Array, start: number, length: number): boolean => {
    const { blob, tokens } = read(bytes, start, length);
    try {
      loaded.parse_RgbExtra(blob, 0, tokens, BIFF8);
      return false;
    } catch (error) {
      return errorText(error) === LOOPS;
    }
  };
  return {
    tokens: (bytes, start, length) => {
      const { tokens, chooseOverrun } = read(bytes, start, length);
      return { names: tokens.map(([name]) => name), chooseOverrun };
    },
    kindsOfName: kindsOf(loaded),
    extraLoops,
  };
}
