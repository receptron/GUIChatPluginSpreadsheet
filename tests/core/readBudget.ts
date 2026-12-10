// Inputs that count how often a walk reads them, with a limit: past it the read throws, so work that grows
// faster than its input fails a test at once, without running on and without a clock.

export interface ReadBudget {
  /** `target` behind a proxy that counts each read of a named property (an array's elements and length included). */
  counted: <T extends object>(target: T) => T;
  /** The reads counted so far, over every object `counted` gave. */
  reads: () => number;
}

export function readBudget(limit: number): ReadBudget {
  const told = { reads: 0 };
  const tell = (key: string | symbol): void => {
    if (typeof key !== "string") return;
    told.reads += 1;
    if (told.reads > limit) throw new Error(`more than ${limit} reads`);
  };
  const counted = <T extends object>(target: T): T =>
    new Proxy(target, {
      get: (object, key, receiver): unknown => {
        tell(key);
        return Reflect.get(object, key, receiver);
      },
    });
  return { counted, reads: () => told.reads };
}
