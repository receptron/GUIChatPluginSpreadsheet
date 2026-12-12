// A rule an import builds is kept only when the sheet's own reader reads it whole, so the reply never says a
// rule was kept that the sheet then leaves out. Pure.

/** What the sheet's own reader made of a list of rules: how many it kept, and a line for each part it left out. */
export interface RulesRead {
  kept: number;
  problems: readonly string[];
}

const RULE_NUMBER = /^rule \d+: /;

/** Why the reader does not read `rules` whole, or null when it keeps each one with nothing left out. */
export function readerRefusal(rules: readonly Record<string, unknown>[], read: (rules: readonly Record<string, unknown>[]) => RulesRead): string | null {
  const { kept, problems } = read(rules);
  const [problem] = problems;
  if (problem !== undefined) return problem.replace(RULE_NUMBER, "");
  return kept === rules.length ? null : "a rule here does not read it";
}
