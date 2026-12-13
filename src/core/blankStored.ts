import { storedValue } from "agentcalc/internal/bareCells";

export const isBlankStored = (cell: unknown): boolean => {
  const value = storedValue(cell);
  return value === undefined || value === null || value === "";
};
