// A Parquet schema element with the converted type its logical type stands for, where hyparquet decodes a type only
// from the converted one: a DATE, DECIMAL or JSON written with the logical type alone (as writers other than pyarrow
// may) would otherwise come through as day counts, unscaled integers or bytes. An ENUM, which hyparquet leaves as
// bytes once text decoding is off, is read as the text it is. Every other element is returned as it is. Pure.

import type { ConvertedType, SchemaElement } from "hyparquet";

const CONVERTED_OF_LOGICAL: Readonly<Partial<Record<string, ConvertedType>>> = { DATE: "DATE", JSON: "JSON", ENUM: "UTF8" };

/** The element as hyparquet decodes what its logical type says. */
export function withConvertedType(element: SchemaElement): SchemaElement {
  if (element.converted_type === "ENUM") return { ...element, converted_type: "UTF8" };
  const logical = element.logical_type;
  if (element.converted_type !== undefined || logical === undefined) return element;
  if (logical.type === "DECIMAL") return { ...element, converted_type: "DECIMAL", scale: logical.scale, precision: logical.precision };
  const converted = CONVERTED_OF_LOGICAL[logical.type];
  return converted === undefined ? element : { ...element, converted_type: converted };
}
