# feat: HAS, HASANY and HASALL (#1414)

## Ground truth

Microsoft's function pages (Excel for Microsoft 365):
https://support.microsoft.com/excel/functions/has-function,
https://support.microsoft.com/excel/functions/hasany-function,
https://support.microsoft.com/excel/functions/hasall-function.

- HAS(array, value): TRUE where value is in array. An array value answers TRUE/FALSE in value's shape,
  each element tested on its own.
- HASANY(array, values) / HASALL(array, values): one TRUE/FALSE; HASALL asks presence, not counts.
- Strict about type (1 is not "1", 1 is not TRUE), text case-insensitive.
- An empty array is #CALC!; an error in value(s) is the answer.
- Every level of a nested array is searched. This engine has no nested arrays, so a range or array is
  searched as one collection, as HASANY(B2:B4, "shipped") is on the page.

## Rule

A pure file (has-math.ts) holds the search: the array's elements become a key set (text by the
collation key XMATCH uses, so ß is ss as with `=`; numbers and logical values as they are), and
HAS / HASANY / HASALL ask it. The handlers (has.ts) read array and values as XMATCH reads a lookup
array, HAS's value as XMATCH's lookup value, and HAS is lifted element by element over its value.

## Decisions where the pages say nothing

- Blank cells are not elements: a blank in array matches nothing, a range of blanks only is the empty
  array (#CALC!), and blanks in HASANY's/HASALL's values are not asked for. A blank HAS value is FALSE.
  An empty text from a formula is a text and matches "".
- An error inside array is never matched and is not the answer (XMATCH skips them too).
- values with no element (only blanks) is #CALC!, as an empty array is.
- Where the page shows a row value {2,5} answering one cell holding a nested array, this engine spills
  the row instead, the only shape it has.

## Also

- Excel saves these as `_xlfn.` names (added after Excel 2007), so the download writes them so.
- SYSTEM_PROMPT is frozen: the sentence goes to #1274.

## Verification

Each example on the three pages as a formula test, the type and case rules both ways, the decisions
above, and a property against a direct scan (isSameLookupValue over every element) on generated
arrays and values, seed printed.
