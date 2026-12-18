// The reply to "help": the guidance on the topics asked for, and what the functions asked for do.

import { describeFunction, type FunctionDescription } from "agentcalc/internal/functionList";
import { cut } from "./explainText";
import { guidanceTopicNames, topicGuidance } from "./guidanceTopics";

/** How many topics and functions one reply gives; the rest are counted. */
export const HELP_NAMES = 8;

const HELP_SHAPE = '["time-series", "XLOOKUP"]';

function argumentCount({ minArgs, maxArgs }: FunctionDescription): string {
  if (maxArgs === null) return `${minArgs} or more arguments`;
  return minArgs === maxArgs ? `${minArgs} argument(s)` : `${minArgs} to ${maxArgs} arguments`;
}

function functionHelp(name: string): string | undefined {
  const found = describeFunction(name);
  return found && `${found.name} (${found.category}, ${argumentCount(found)}): ${found.description}.`;
}

/** The guidance on one name, a topic's before a function's. */
function helpOn(name: string): string {
  const guidance = topicGuidance(name);
  if (guidance !== undefined) return `[${name.toLowerCase()}] ${guidance}`;
  return functionHelp(name) ?? `No topic or function is named "${cut(name)}".`;
}

const isName = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

/** The reply's text for a call's `help`, or "" when none was asked for. */
export function helpText(raw: unknown): string {
  if (raw === undefined || raw === null) return "";
  const asked: unknown[] = Array.isArray(raw) ? raw : [raw];
  const names = [...new Set(asked.filter(isName).map((name) => name.trim().toUpperCase()))];
  if (names.length === 0) return `help takes a list of topics or function names, e.g. ${HELP_SHAPE}. Topics: ${guidanceTopicNames()}.`;
  const answers = names.slice(0, HELP_NAMES).map(helpOn);
  const more = names.length - HELP_NAMES;
  const unknown = answers.some((answer) => answer.startsWith("No topic")) ? [`Topics: ${guidanceTopicNames()}.`] : [];
  return [...answers, ...unknown, ...(more > 0 ? [`${more} more not answered: at most ${HELP_NAMES} a reply.`] : [])].join("\n\n");
}
