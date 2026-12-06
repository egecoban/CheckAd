import data from "@/data/claim-categories.json";

/**
 * Risky-claim categories (data/claim-categories.json), shared by story and Reels. AI Agent tags each claim
 * with one id; the matching CLM_* rule in data/rules.json decides the status. `description` is the
 * English wording shown to AI Agent in the prompt.
 */
export type ClaimCategory = {
  id: string;
  description: string;
};

export const CLAIM_CATEGORIES = data as ClaimCategory[];
export const CLAIM_CATEGORY_IDS = CLAIM_CATEGORIES.map((c) => c.id);

/** Prompt lines listing the categories: `- "id": description`. */
export function claimCategoryPromptList(indent = ""): string {
  return CLAIM_CATEGORIES.map((c) => `${indent}- "${c.id}": ${c.description}`).join("\n");
}
