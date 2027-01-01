# Remaining test gaps from the reviews of #1883 and #1884 (#1832)

Test-only. Each is pinned and was checked by breaking what it guards and seeing the test fail.

- Long import names: a mixed ASCII and multibyte name at exactly the byte limit and one byte over; the refusal makes no
  host call at all in the library (the tool reads the upload first, so its test checks that nothing is written); an
  import landing on its last numbered attempt writes the data and a description name exactly at the limit, on a host
  that refuses longer names.
- Generated paging: a restricted case's compacted page must carry the restriction notice.
- Tool tests: a complete stop-marker line earlier in the reply does not mislead the final-line parser.
