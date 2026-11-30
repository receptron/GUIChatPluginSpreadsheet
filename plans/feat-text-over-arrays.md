# feat: text functions over ranges and arrays

- CONCAT joins every cell of a range or table argument (TEXTJOIN's reader, `textsOf`, now
  exported), a blank one as "", and answers the first error among them. It was #VALUE! for any range.
- CONCATENATE, CLEAN, UNICHAR, UNICODE, FIXED, DOLLAR, NUMBERVALUE and T join the elementwise list
  (#293): given a range or an array, they answer element by element.

Verification: a differential against main over these functions with value arguments only: identical.
`tests/engine/test_textOverArrays.ts`, with a generated check that CONCAT over a range is TEXTJOIN with
no delimiter.
