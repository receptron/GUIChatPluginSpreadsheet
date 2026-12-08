// The pieces a lenient reader of a sheet's optional list builds on: an entry read, or the reason it cannot
// be, shown as written so the reply can name it. Pure.

export type Read<T> = { value: T } | { problem: string };

export const fail = (problem: string): { problem: string } => ({ problem });

/** A value as written in the tool call, for the reply to quote. */
export const shown = (raw: unknown): string => JSON.stringify(raw) ?? String(raw);

export const isOneOf = <T extends string>(choices: readonly T[], raw: unknown): raw is T => choices.some((choice) => choice === raw);
