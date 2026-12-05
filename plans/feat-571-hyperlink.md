# HYPERLINK (#571, part of #548)

`HYPERLINK(link_location, [friendly_name])` answers the value other formulas read. That is the friendly name as it is, or the link location as text when there is no friendly name. A blank cell as the link is "".

- `src/engine/functions/hyperlink-math.ts` (pure): `hyperlinkValue(linkText, friendlyName)`.
- `src/engine/functions/hyperlink.ts`: the handler. It reads the link first, so the link's error is the answer even when a friendly name is given.
- `src/engine/registry.ts`: HYPERLINK is added to `ELEMENTWISE_FUNCTIONS`, as Excel answers it element by element (`=INDEX(HYPERLINK({…,…}),2)`).

## Ground truth

formulon's oracle (Excel 365 for Mac, en-US): `text` and `edge_args_batch1`. All 9 recorded cases are cited in `tests/engine/test_hyperlink.ts`.

## Left out

- Making the cell clickable in the grid, or showing it as a link. That is a UI change, not the value.
- Two orders Excel did not record are taken as left to right: an error in the link with a friendly name given, and an error in the friendly name.
