// The problems a refused edit call names, kept within a bounded reply: a call of many malformed edits,
// or one naming a sheet with a very long text, would otherwise come back as long as it went in. Pure.

import { cutText } from "./cutText";
import { listedFewShown } from "./listedFew";

/** The most problems a refusal names; the rest are counted. */
export const EDIT_PROBLEMS_LISTED = 10;
/** The most characters one named problem keeps. */
export const EDIT_PROBLEM_CHARS = 300;

/** The first problems, each cut to a bounded length, joined by `separator`, and a count of any left out. */
export const editProblemsText = (problems: readonly string[], separator: string): string =>
  listedFewShown(
    problems,
    (problem) => cutText(problem, EDIT_PROBLEM_CHARS),
    separator,
    EDIT_PROBLEMS_LISTED,
    (more) => `${separator}and ${more} more problem(s)`,
  );
