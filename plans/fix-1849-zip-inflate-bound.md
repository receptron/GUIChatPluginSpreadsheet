# fix: bound what opening a workbook unpacks (#1849)

## Problem

The opener refuses a package whose central directory declares more than the unpacked limit, but SheetJS does not unpack by the directory. It sizes each part's output from the part's **local** header and, when that says 0, grows its buffer for as long as the deflate stream runs. A small file whose directory declares little can therefore unpack to gigabytes before anything fails; with the data descriptor's signature present SheetJS only warns about the size mismatch and opens it.

A header check cannot close this: LibreOffice and Google Sheets write every deflated part with local size 0 and the sizes after the data (the data-descriptor flag), so refusing that shape refuses genuine workbooks.

## Approach

`src/core/zipInflate.ts` — `zipInflateProblem(bytes)`, run before SheetJS reads a zip package:

- The package must name its directory the way SheetJS finds it: no second end-of-directory record in the file's last bytes (SheetJS searches back from four bytes before the end), and the end record's this-disk and total part counts must agree (SheetJS reads the first).
- For each directory entry, the local header must exist, agree with the directory on the compression method, declare either 0 or the directory's unpacked size, and neither header may carry a zip64 record (SheetJS takes sizes from one).
- Each deflated part's compressed bytes (exactly the directory's compressed size, from where SheetJS starts reading) are unpacked with `DecompressionStream("deflate-raw")`, stopping as soon as the output passes the directory's size. The part must unpack to exactly that size, as one whole stream: a stream that ends early or late inside those bytes is refused, so SheetJS reads the same stream that was measured.
- Parts are checked one at a time; at most the declared total (already within the unpacked limit) is read from the decompressor, plus one chunk of the part that passes its size.
- Where `DecompressionStream` is missing or does not take `deflate-raw`, a package with a deflated part is refused (fails closed); one whose parts are all stored needs no decompressor. Each part's bytes are copied only when it is checked.

`zipSize.ts` now exposes the directory entries (`zipDirectory`); `zipUnpackedBytes` sums them as before.

Callers: the opener (`xlsxImport.ts`, for .xlsx and .ods) and the data-description sheet check (`table1Cells.ts`, before it lists a package's parts). The Excel download (`src/vue/xlsxPackage.ts`) reads back a package this plugin just wrote, so it is left as is.

## Out of scope

- A `<sheet>` element inside the workbook's `extLst` listed as a sheet: #1857.
- CPU spent by SheetJS unpacking parts within the declared sizes is unchanged.

## Verification

- `tests/core/test_zipInflate.ts`: every workbook fixture passes, including those written with sizes after the data; each refusal; `tests/core/zipPackages.ts` writes packages byte by byte so headers can disagree.
- `tests/core/test_xlsxImport.ts` and `tests/core/test_table1Cells.ts`: a real workbook with a part unpacking past its declared size is refused, and SheetJS never unpacks it.
