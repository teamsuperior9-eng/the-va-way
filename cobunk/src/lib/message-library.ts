// Every built-in message a workflow can start from: CoBunk's starter messages and the Launch Pack's
// emails, texts and scripts (in Brandi Jones's own words).

import { LP_SNIPPETS } from "./launch-pack";
import { SNIPPETS, type Snippet } from "./starter-library";

export const ALL_SNIPPETS: Snippet[] = [...SNIPPETS, ...LP_SNIPPETS];

export const snippetOf = (key: string | undefined): Snippet | undefined => (key ? ALL_SNIPPETS.find((x) => x.key === key) : undefined);
