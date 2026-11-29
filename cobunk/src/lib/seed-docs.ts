// Sample source documents for Documents. None: the library holds the original documents, and a
// Sample company adds its own copies from there.

import type { DocSource } from "./esign-types";

/** The sample documents, labelled "Sample" in Documents while in sample mode. */
export const SAMPLE_SOURCE_IDS: string[] = [];

export function docSourcesSeed(_orgId: string): DocSource[] {
  return [];
}
