# Test gaps from the reviews of #1879 and #1880 (#1832)

Test-only. The reviews of the list read bound (#1879) and of paging across readings (#1880) left these as
non-blocking; each is now pinned, and each was checked by breaking the code it guards and seeing the test fail.

- Listing: a description in the last, clipped read window with another just past the bound; the empty-page fallback
  when every read path is over the page budget (`next` is the last read path, paging goes on).
- Many parts: the timing bound is replaced by a count of copied items per part, made through an `Array` subclass, so
  copying the later ids per part (the quadratic form) fails deterministically.
- Generated paging: a reading shown whole and then again is no longer hidden by de-duplication, and every reading must
  be shown to its last line, so a page skipping the rest of one fails; readings with no field
  are generated, with a fixed sweep of budgets over many of them; restricted views are generated and some are compacted;
  `needed` is checked as the length of the page given at it, with one less refused.
- Tool tests: the confirmed name is shown once; the exclusion round-trip callback is shorter; the marker parser reads
  only the final line, with a title that looks like a marker shown.
