// The pieces a lenient reader of a sheet's optional list builds on: an entry read, or the reason it cannot
// be, for the reply to name. Pure.

export type Read<T> = { value: T } | { problem: string };

export const fail = (problem: string): { problem: string } => ({ problem });

export const isOneOf = <T extends string>(choices: readonly T[], raw: unknown): raw is T => choices.some((choice) => choice === raw);
