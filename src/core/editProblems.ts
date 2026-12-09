// The problems a refused edit call names, kept within a bounded reply: a call of many malformed edits,
// or one naming a sheet with a very long text, would otherwise come back as long as it went in. Pure.

/** The most problems a refusal names; the rest are counted. */
export const EDIT_PROBLEMS_LISTED = 10;
/** The most characters one named problem keeps. */
export const EDIT_PROBLEM_CHARS = 300;

const shortened = (problem: string): string => (problem.length > EDIT_PROBLEM_CHARS ? `${problem.slice(0, EDIT_PROBLEM_CHARS)}…` : problem);

/** The first problems, each cut to a bounded length, joined by `separator`, and a count of any left out. */
export function editProblemsText(problems: readonly string[], separator: string): string {
  const listed = problems.slice(0, EDIT_PROBLEMS_LISTED).map(shortened).join(separator);
  const more = problems.length - EDIT_PROBLEMS_LISTED;
  return more > 0 ? `${listed}${separator}and ${more} more problem(s)` : listed;
}
