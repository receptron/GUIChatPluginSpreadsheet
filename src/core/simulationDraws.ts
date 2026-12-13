// The draws of a Monte Carlo simulation, as numpy's legacy `np.random.RandomState(seed)` makes them, so a run
// equals numpy's: one stream, each input's draws taken in turn from it.

import { drawsOf, randomState, type Distribution } from "agentcalc/internal/functions/numpy-legacy-draws-math";

/** Each input's draws, in the order given, all of one input before the next: trial i is draw i of each. */
export const simulationDraws = (seed: number, inputs: Distribution[], count: number): number[][] => {
  const stream = randomState(seed);
  return inputs.map((input) => drawsOf(stream, input, count));
};
