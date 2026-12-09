# Clipboard HTML: style blocks cut at a quoted `>`, and quadratic scans (#1323)

Part of #680.

## Defect

`src/vue/htmlTable.ts` reads a pasted clipboard fragment (user-supplied):

- `styleText` finds style blocks with `/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi`. A `>` inside a quoted attribute ends
  the tag early (`<style media="a>b">.x{}</style>` gives `b">.x{}`). It reads blocks inside comments and attribute
  values. And an unclosed `<style>` is searched from each opener to the end, which is quadratic.
- `TOKEN`, the tokenizer `htmlTable` uses, is quadratic too: a tag, declaration or processing-instruction attempt
  that fails scans to the end, then the next `<` starts again (`<a `, `<!a`, `<?a`, `<a x="` repeated).

## Fix

- `src/vue/htmlTokens.ts` (pure): a tokenizer that gives exactly the tokens `TOKEN` gave, in linear time. Each
  alternative is computed from one precomputed table (where a tag's attributes end from each place, filled
  right to left) and forward scans that never revisit text.
- `htmlTable` reads its tokens from it. `styleText` takes each opening `style` tag from the same tokens (so a
  quoted `>`, a comment, a declaration or an attribute value cannot open one). It ends the block at the next
  `</style>` as a browser does (style text is raw), found in one pass over the text.

The XML scanner (`plainXmlMarkup` + `elementsOf`) is not used. Clipboard HTML is not XML: Excel writes its style
sheet inside `<!--table … -->` within `<style>`, which `plainXmlMarkup` would remove, and HTML names are
case-insensitive and values may be unquoted.

## Verification

- The tokenizer against the old `TOKEN` regex, kept in the test as the reference, over generated strings from the
  characters that steer it: every token list equal.
- `styleText`, old beside new, over generated fragments written raw (quoted `>`, single quotes, upper case,
  `</style >`, style tags inside comments and attribute values, `<style-x>`) and plain. New equals old on every
  plain fragment. New reads raw as plain, and equals the CSS the generator wrote. Every old-vs-new difference is a
  raw feature. The generator and both properties stay as tests.
- Adversarial inputs with elapsed time asserted, for `htmlTable` and `styleText`.
