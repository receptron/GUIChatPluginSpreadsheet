// The parts of a formula worth showing the values of, when explaining a cell: what Excel's Evaluate
// Formula would step through first. Decided from the text alone; nothing is calculated here.

import { arrayOperands, type CallNames } from "agentcalc/internal/arrayExpression";
import { maskStringLiterals, parseFunctionArgs } from "agentcalc/internal/expressionText";
import { isCallableName } from "agentcalc/internal/registry";
import { unionPieces } from "agentcalc/internal/referenceAreas";
import { isSheetSpanReference } from "agentcalc/internal/threeDReferences";
import { withSheetNamedOnceAtEnds } from "agentcalc/internal/sheetRangeEnds";

/** Every call counts here, whether or not it answers a table. */
const ANY_CALL: CallNames = { isCall: isCallableName, answersTable: () => true };

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?%?$/i;
const STRING = /^"(?:[^"]|"")*"$/;
const LOGICAL_OR_ERROR = /^(?:TRUE|FALSE|#[A-Z0-9/]+[!?]?|#N\/A)$/i;
// A bare name is a function handed to another (`GROUPBY(…,SUM)`) or a name bound elsewhere: alone it is #NAME?.
const BARE_NAME = /^[\p{L}_][\p{L}\p{N}_.]*$/u;
// A name LET or LAMBDA binds means nothing outside them, so nothing inside them is evaluated alone.
const BINDS_NAMES = /(?<![\p{L}\p{N}_.])(?:LET|LAMBDA)\s*\(/iu;

/** Whether an argument is only a reference: a cell or range, in brackets or not, a union, or one across sheets.
 *  Its cells are listed as what the formula reads; alone it is #VALUE! where it is a union or across sheets. */
const isReferenceOnly = (argument: string): boolean => unionPieces(argument) !== null || isSheetSpanReference(argument);

/** Whether an argument is worth a value of its own: not a literal, a reference, a bare name or an array constant. */
function isCalculation(argument: string): boolean {
  if (argument === "" || argument.startsWith("{")) return false;
  return ![NUMBER, STRING, LOGICAL_OR_ERROR, BARE_NAME].some((pattern) => pattern.test(argument)) && !isReferenceOnly(argument);
}

/** The calls written outside every other call's arguments, in the order written. */
const topLevelCalls = (body: string): string[] =>
  arrayOperands(body, ANY_CALL)
    .filter((operand) => operand.kind === "call")
    .map((operand) => operand.text);

/** A lone call's arguments, or none when its text does not close where the formula ends. */
function argumentsOf(call: string): string[] {
  const open = call.indexOf("(");
  return open === -1 || !call.endsWith(")") ? [] : parseFunctionArgs(call.slice(open + 1, -1));
}

/**
 * The parts of `formula` (written with its `=`) to show the values of: the calls at its top level
 * (`=SUM(A:A)/COUNT(A:A)`), or, for a formula that is one call, that call's arguments that are
 * calculations (`=IFERROR(VLOOKUP(…),0)` shows the VLOOKUP). Never the whole formula, whose value
 * is the cell's, and nothing at all in a formula that binds names with LET or LAMBDA.
 */
export function formulaParts(formula: string): string[] {
  const body = withSheetNamedOnceAtEnds(formula.replace(/^=/, "").trim());
  if (body === "" || BINDS_NAMES.test(maskStringLiterals(body))) return [];
  const calls = topLevelCalls(body);
  const parts = calls.length === 1 && calls[0] === body ? argumentsOf(body).filter(isCalculation) : calls;
  return parts.filter((part) => part !== body);
}
