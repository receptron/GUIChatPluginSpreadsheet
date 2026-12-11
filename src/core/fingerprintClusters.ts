// Texts that are likely one value spelled several ways, grouped as OpenRefine's fingerprint
// clustering groups them: by a shared, non-empty fingerprint key. Pure.

import { fingerprintKey } from "./fingerprintKey";
import { textsSharingKey } from "./spellingVariants";

/** Each group of two or more distinct texts sharing a non-empty key, its texts in the order they first appear. */
export const fingerprintClusters = (texts: readonly string[]): string[][] =>
  textsSharingKey(
    texts.filter((text) => fingerprintKey(text) !== ""),
    fingerprintKey,
  );
