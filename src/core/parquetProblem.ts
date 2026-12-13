// The sentence a Parquet import gives for an error from reading the file: a compression it cannot read is named with
// what to write instead; anything else says the file is not Parquet it can read, with the reader's own words. Pure.

const UNSUPPORTED_CODEC = /unsupported compression codec: (\w+)/;

/** The sentence for an error thrown while reading the Parquet file `file`. */
export function parquetProblem(file: string, error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const codec = UNSUPPORTED_CODEC.exec(message)?.[1];
  if (codec !== undefined)
    return `parquet.file "${file}" is compressed with ${codec}, which this import cannot read: write it uncompressed or with Snappy (pyarrow's default)`;
  return `parquet.file "${file}" could not be read as Parquet (${message})`;
}
