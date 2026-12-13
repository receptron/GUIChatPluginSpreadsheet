// The engine's functions as the formula field's completion and hints read them: the documented names,
// and one function's description and examples from the registry.

import { registeredFunctionsByCategory } from "../core/functionList";
import { functionRegistry } from "agentcalc/internal/functions/index";
import type { FunctionHelp } from "./argumentHint";

/** Every function a formula may call, as agentcalc's docs/functions.md and the model guidance list them. */
export const documentedFunctionNames = (): string[] => Object.values(registeredFunctionsByCategory()).flat();

/** What the registry says of the function `name`, or null for a name it lacks or keeps internal. */
export function functionHelpFor(name: string): FunctionHelp | null {
  const definition = functionRegistry.get(name);
  if (definition === undefined || definition.internal === true) return null;
  return { name: definition.name, description: definition.description, examples: definition.examples };
}
