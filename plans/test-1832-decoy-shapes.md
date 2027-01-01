# Marker-parser decoy: a real part id, and an ordinary last line (#1832)

Test-only, the last two non-blocking ideas on #1832 from the review of #1888.

- The decoy stop marker asks for a part with a well-formed UUID, as a real marker does.
- A reply whose complete marker line is followed by an ordinary last line yields no request, which tells reading the
  final line apart from searching backward for the last marker. A backward-searching parser fails it.
