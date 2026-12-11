// A clock for solver tests that ticks once per read, so SOLVE_LIMITS.timeMs is a fixed amount of solver work
// (that many reads) rather than wall time, which a loaded machine stretches past the limit.

const MS_PER_READ = 1;

/** A clock and the reads made of it. */
export interface WorkClock {
  now: () => number;
  reads: () => number;
}

export function workClock(): WorkClock {
  const state = { reads: 0 };
  return {
    now: () => {
      state.reads += 1;
      return state.reads * MS_PER_READ;
    },
    reads: () => state.reads,
  };
}
