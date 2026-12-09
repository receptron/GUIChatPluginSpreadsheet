// A CSV file's bytes as text: in the encoding asked for, or the one its bytes show (a byte-order mark,
// valid UTF-8, else valid Shift_JIS as Japanese Excel writes it). Uses the platform's TextDecoder. Pure.

import { cutText } from "./cutText";

/** How the bytes were read: the decoder's encoding name and why it was chosen. */
type CsvEncodingSource = "given" | "byte-order mark" | "utf-8" | "not utf-8" | "undecodable";

export interface DecodedCsv {
  text: string;
  /** The WHATWG name of the encoding read (`utf-8`, `shift_jis`, `utf-16le`, …). */
  encoding: string;
  source: CsvEncodingSource;
}

// Python's names that the WHATWG encoding labels lack.
const PYTHON_NAMES: Readonly<Record<string, string>> = { cp932: "shift_jis", "utf-8-sig": "utf-8", "utf8-sig": "utf-8" };

const BYTE_ORDER_MARKS: readonly { bytes: readonly number[]; encoding: string }[] = [
  { bytes: [0xef, 0xbb, 0xbf], encoding: "utf-8" },
  { bytes: [0xff, 0xfe], encoding: "utf-16le" },
  { bytes: [0xfe, 0xff], encoding: "utf-16be" },
];

const DETECTED_FALLBACK = "shift_jis";

// The byte-order mark is kept in the text, for the CSV reader to drop as it drops one in text given in the call.
const KEEP_BOM = { ignoreBOM: true } as const;

/** The TextDecoder label an encoding name stands for: lower case, `_` read as `-`, Python's names mapped. */
const labelOf = (name: string): string => {
  const label = name.trim().toLowerCase().replaceAll("_", "-");
  return PYTHON_NAMES[label] ?? label;
};

/** A decoder for `name`, or null when the platform knows no such encoding. */
function decoderFor(name: string, fatal: boolean): TextDecoder | null {
  try {
    return new TextDecoder(labelOf(name), { fatal, ...KEEP_BOM });
  } catch {
    return null;
  }
}

/** Whether `name` is an encoding the platform can decode. */
export const isCsvEncoding = (name: string): boolean => decoderFor(name, false) !== null;

/** The bytes decoded by `decoder`, or null when they are not valid in its encoding (a fatal decoder). */
function decodedWith(decoder: TextDecoder, bytes: Uint8Array): string | null {
  try {
    return decoder.decode(bytes);
  } catch {
    return null;
  }
}

const startsWithMark = (bytes: Uint8Array, mark: readonly number[]): boolean => mark.every((byte, index) => bytes[index] === byte);

/** The text of `bytes` in the encoding their own content shows. */
function detected(bytes: Uint8Array): DecodedCsv {
  const marked = BYTE_ORDER_MARKS.find(({ bytes: mark }) => startsWithMark(bytes, mark));
  if (marked) return { text: new TextDecoder(marked.encoding, KEEP_BOM).decode(bytes), encoding: marked.encoding, source: "byte-order mark" };
  const utf8 = decodedWith(new TextDecoder("utf-8", { fatal: true, ...KEEP_BOM }), bytes);
  if (utf8 !== null) return { text: utf8, encoding: "utf-8", source: "utf-8" };
  const fallback = decodedWith(new TextDecoder(DETECTED_FALLBACK, { fatal: true, ...KEEP_BOM }), bytes);
  if (fallback !== null) return { text: fallback, encoding: DETECTED_FALLBACK, source: "not utf-8" };
  return { text: new TextDecoder("utf-8", KEEP_BOM).decode(bytes), encoding: "utf-8", source: "undecodable" };
}

/** The text of a CSV file's bytes: in `encoding` when given (bad bytes replaced by U+FFFD), else as detected.
 *  A byte-order mark is kept, for the CSV reader to drop. Throws when `encoding` names no encoding the platform knows. */
export function decodeCsvBytes(bytes: Uint8Array, encoding: string | null): DecodedCsv {
  if (encoding === null) return detected(bytes);
  const decoder = decoderFor(encoding, false);
  if (decoder === null) throw new Error(`csv.encoding "${cutText(encoding)}" is not an encoding this platform can read`);
  return { text: decoder.decode(bytes), encoding: decoder.encoding, source: "given" };
}
