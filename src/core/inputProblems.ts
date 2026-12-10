// The problems of one request's inputs, kept within a bounded line: an entry may list any number of inputs,
// and a phrase for each malformed one would make the reply as long as the list it was sent. Pure.

import { listedFew } from "./listedFew";

/** The most input problems one entry's line names; the rest are counted. */
export const INPUT_PROBLEMS_LISTED = 5;

/** The first input problems joined by "; ", then a count of any left out; "" when there are none. */
export const inputProblemsText = (problems: readonly string[]): string =>
  listedFew(problems, "; ", INPUT_PROBLEMS_LISTED, (more) => `; and ${more} more input problem(s)`);
