// The message a refused run gives, for a test to compare against what it should say.

/** What `run` throws, as its message; "" when it does not throw. */
export const thrownMessage = async (run: () => Promise<unknown>): Promise<string> => {
  try {
    await run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
};
