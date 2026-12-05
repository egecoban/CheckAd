import data from "@/data/claim-categories.json";
import type { RuleStatus } from "./types";

/** Reels claim categories (data/claim-categories.json): Gemini picks one, the rules map it to a risk. */
export type ClaimCategory = {
  id: string;
  label: string;
  risk: Extract<RuleStatus, "fail" | "warn" | "pass">;
};

export const CLAIM_CATEGORIES = data as ClaimCategory[];
export const CLAIM_CATEGORY_IDS = CLAIM_CATEGORIES.map((c) => c.id);

const FALLBACK = CLAIM_CATEGORIES.find((c) => c.id === "other") ?? CLAIM_CATEGORIES.at(-1)!;

/** The category with this id; unknown ids count as "other". */
export function claimCategory(id: string): ClaimCategory {
  return CLAIM_CATEGORIES.find((c) => c.id === id) ?? FALLBACK;
}
